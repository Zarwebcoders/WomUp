const mongoose = require('mongoose');
const User = require('../models/User');
const Package = require('../models/Package');
const PackageRequest = require('../models/PackageRequest');
const Income = require('../models/Income');
const { countUserDirects, isLevelUnlocked, getRequiredDirectsForLevel } = require('../utils/levelEligibility');
const { isAuthorizedCronOrAdmin, acquireCronLock, releaseCronLock } = require('../utils/cronHelpers');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const getISTDateParts = (date) => {
    const ist = new Date(new Date(date).getTime() + IST_OFFSET_MS);
    return {
        year: ist.getUTCFullYear(),
        month: ist.getUTCMonth(), // 0-11
        day: ist.getUTCDate(),
        hours: ist.getUTCHours(),
        minutes: ist.getUTCMinutes(),
        seconds: ist.getUTCSeconds()
    };
};

// Count full anniversary months completed from package APPROVED date to now (in IST)
const getCompletedMonthsIST = (approvedDate, nowDate = new Date()) => {
    const app = getISTDateParts(approvedDate);
    const cur = getISTDateParts(nowDate);
    let months = (cur.year - app.year) * 12 + (cur.month - app.month);

    const lastDayOfApprovalMonth = new Date(Date.UTC(app.year, app.month + 1, 0)).getUTCDate();
    const maxDaysInCurMonth = new Date(Date.UTC(cur.year, cur.month + 1, 0)).getUTCDate();
    const targetDay = (app.day === lastDayOfApprovalMonth)
        ? maxDaysInCurMonth
        : Math.min(app.day, maxDaysInCurMonth);

    if (cur.day < targetDay) {
        months -= 1;
    }
    return Math.max(0, months);
};

// Compute exact IST due anniversary timestamp for `monthsCount` after package APPROVED date
const getDueAnniversaryDateIST = (approvedDate, monthsCount) => {
    const app = getISTDateParts(approvedDate);
    const totalMonths = app.month + monthsCount;
    const targetYear = app.year + Math.floor(totalMonths / 12);
    const targetMonth = totalMonths % 12;

    const lastDayOfApprovalMonth = new Date(Date.UTC(app.year, app.month + 1, 0)).getUTCDate();
    const maxDaysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    const targetDay = (app.day === lastDayOfApprovalMonth)
        ? maxDaysInTargetMonth
        : Math.min(app.day, maxDaysInTargetMonth);

    return new Date(Date.UTC(targetYear, targetMonth, targetDay, app.hours, app.minutes, app.seconds) - IST_OFFSET_MS);
};

let isRunningMonthlyROI = false;
let lastRoiAutoCheckTime = 0;

// Self-healing automatic checker: catches up any due monthly ROI & level income automatically
const autoTriggerMonthlyROIIfNeeded = async () => {
    const nowMs = Date.now();
    if (isRunningMonthlyROI) return;
    // Throttle automatic check to at most once every 30 minutes
    if (nowMs - lastRoiAutoCheckTime < 30 * 60 * 1000) return;
    lastRoiAutoCheckTime = nowMs;
    isRunningMonthlyROI = true;

    try {
        await distributeMonthlyROI();
    } catch (err) {
        console.error('[ROI Auto-Trigger Error]:', err.message);
    } finally {
        isRunningMonthlyROI = false;
    }
};

// @desc    Distribute Monthly ROI (counts from package approved date with full catch-up)
// @access  Internal (Vercel Cron / cron-job.org secret) / Admin
const distributeMonthlyROI = async (req, res) => {
    let lockToken = null;
    try {
        // Security check: Only allow Vercel Cron, cron-job.org secret, or Admin when invoked via HTTP
        if (req && process.env.NODE_ENV === 'production' && !isAuthorizedCronOrAdmin(req)) {
            return res.status(401).json({ message: 'Unauthorized access' });
        }

        lockToken = await acquireCronLock('monthly-roi-distribution', 180000);
        if (!lockToken) {
            console.log('🔒 [ROI Distribution] Skipped: lock already held by another worker.');
            if (res) {
                return res.json({
                    message: 'ROI distribution already in progress on another worker',
                    skipped: true,
                    processedCount: 0,
                    totalDistributed: 0
                });
            }
            return { skipped: true, processedCount: 0, totalDistributed: 0 };
        }

        // Auto-delete users who registered but never activated within 30 days
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const deletedUnactivated = await User.deleteMany({
            isActive: false,
            role: 'user',
            createdAt: { $lt: thirtyDaysAgo }
        });
        if (deletedUnactivated.deletedCount > 0) {
            console.log(`🗑️  Auto-deleted ${deletedUnactivated.deletedCount} unactivated user(s) older than 30 days`);
        }

        const [users, allApprovedReqs, existingRoiDocs] = await Promise.all([
            User.find({
                packageId: { $exists: true, $ne: null },
                isActive: true
            }).populate('packageId').lean(),
            PackageRequest.find({ status: 'approved' })
                .select('userId packageId quantity updatedAt createdAt')
                .populate('packageId')
                .lean(),
            Income.find({ incomeType: 'roi' })
                .select('userId packageRequestId roiMonth')
                .lean()
        ]);

        const reqsByUser = new Map();
        for (const r of allApprovedReqs) {
            const k = String(r.userId);
            if (!reqsByUser.has(k)) reqsByUser.set(k, []);
            reqsByUser.get(k).push(r);
        }
        for (const list of reqsByUser.values()) {
            list.sort((a, b) => new Date(a.updatedAt || a.createdAt) - new Date(b.updatedAt || b.createdAt));
        }

        const paidRoiKeys = new Set();
        for (const inc of existingRoiDocs) {
            paidRoiKeys.add(`${inc.userId}|${inc.packageRequestId || 'legacy'}|${inc.roiMonth}`);
        }

        const now = new Date();
        const testMonth = req?.query?.testMonth ? Number(req.query.testMonth) : null;
        let processedCount = 0;
        let totalDistributed = 0;

        for (const user of users) {
            // Count from Package Approved Date (PackageRequest.updatedAt), NOT packagePurchaseDate
            const approvedRequests = reqsByUser.get(String(user._id)) || [];

            // Build list of package lots (fallback to user.activatedAt only if no PackageRequest exists)
            const packageLots = approvedRequests.length > 0
                ? approvedRequests.map(r => ({
                    requestId: r._id,
                    approvedDate: r.updatedAt || user.activatedAt || r.createdAt,
                    pkg: r.packageId || user.packageId,
                    qty: Number(r.quantity) || 1
                }))
                : (user.activatedAt ? [{
                    requestId: null,
                    approvedDate: user.activatedAt,
                    pkg: user.packageId,
                    qty: Number(user.packageQuantity) || 1
                }] : []);

            for (let lotIdx = 0; lotIdx < packageLots.length; lotIdx++) {
                const lot = packageLots[lotIdx];
                if (!lot.approvedDate || !lot.pkg) continue;

                const completedMonths = testMonth || getCompletedMonthsIST(lot.approvedDate, now);
                if (completedMonths < 3) continue;

                const startMonth = testMonth ? testMonth : 3;
                const endMonth = testMonth ? testMonth : completedMonths;

                for (let m = startMonth; m <= endMonth; m++) {
                    // Determine ROI amount
                    let roiAmount = 0;
                    if (m >= 8) {
                        // Admin decided custom ROI applies once per user per month from month 8+
                        roiAmount = lotIdx === 0 ? (Number(user.monthlyRoiAmount) || 0) : 0;
                    } else {
                        const sched = lot.pkg.roiSchedule;
                        const scheduleVal = sched
                            ? (sched instanceof Map ? (sched.get(String(m)) || 0) : (sched[String(m)] || 0))
                            : 0;
                        roiAmount = scheduleVal * lot.qty;
                    }

                    if (roiAmount <= 0) continue;

                    const paidKey = `${user._id}|${lot.requestId || 'legacy'}|${m}`;
                    const alreadyPaid = !testMonth && paidRoiKeys.has(paidKey);

                    if (!alreadyPaid) {
                        const rawDueDate = lot.approvedDate
                            ? getDueAnniversaryDateIST(lot.approvedDate, m)
                            : new Date();
                        const dueDate = (!testMonth && rawDueDate.getTime() <= Date.now())
                            ? rawDueDate
                            : new Date();

                        let inserted = false;
                        try {
                            await Income.create({
                                userId: user._id,
                                incomeType: 'roi',
                                amount: roiAmount,
                                level: 0,
                                packageRequestId: lot.requestId || undefined,
                                roiMonth: m,
                                showToUser: true,
                                createdAt: dueDate
                            });
                            inserted = true;
                        } catch (createErr) {
                            if (createErr.code === 11000) {
                                console.log(`[ROI] Duplicate prevented by DB index for ${user.userId} M${m} (req: ${lot.requestId})`);
                            } else {
                                throw createErr;
                            }
                        }

                        if (inserted) {
                            await User.updateOne(
                                { _id: user._id },
                                { $inc: { roiIncome: roiAmount, totalIncome: roiAmount } }
                            );

                            // Distribute Level Income to upline (10 levels)
                            if (user.referredBy) {
                                await distributeLevelIncomeFromROI(
                                    user.referredBy,
                                    user._id,
                                    roiAmount,
                                    1,
                                    lot.pkg,
                                    lot.requestId,
                                    m,
                                    dueDate
                                );
                            }

                            processedCount++;
                            totalDistributed += roiAmount;
                        }
                    }
                }
            }
        }

        if (res) {
            res.json({
                message: 'ROI distributed successfully',
                processedCount,
                totalDistributed
            });
        }

        return { processedCount, totalDistributed };
    } catch (error) {
        console.error('ROI Error:', error);
        if (res) res.status(500).json({ message: 'Internal Server Error' });
    } finally {
        await releaseCronLock('monthly-roi-distribution', lockToken);
    }
};

// @desc    Admin sets custom ROI for user (8th month onwards)
// @route   POST /api/roi/set-custom-roi
// @access  Admin
const setCustomROI = async (req, res) => {
    try {
        const { userId, amount } = req.body;

        const user = await User.findById(userId).populate('packageId');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Validate minimums
        const minAmount = (user.packageId.price === 111000 ? 10000 : 4000) * (user.packageQuantity || 1);
        if (amount < minAmount) {
            return res.status(400).json({ message: `Minimum ROI for this package is ₹${minAmount}` });
        }

        user.monthlyRoiAmount = amount;
        await user.save();

        res.json({ message: `Monthly ROI for ${user.name} set to ₹${amount}`, user });
    } catch (error) {
        console.error('Set ROI Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// Helper function to distribute level income based on ROI received by downline (Skips Inactive Users)
const distributeLevelIncomeFromROI = async (
    sponsorIdOrCode,
    fromUserId,
    roiAmount,
    level,
    pkg,
    packageRequestId = null,
    roiMonth = null,
    createdAtOverride = null
) => {
    if (level > 10) return;

    if (level === 1) {
        const buyer = await User.findById(fromUserId);
        if (buyer && buyer.role === 'distributer' && !buyer.isActive) {
            console.log(`Skipping ROI level income distribution: buyer ${buyer.userId} is an inactive distributer.`);
            return;
        }
    }

    // Search by referralCode, userId, or _id
    const query = { $or: [{ referralCode: sponsorIdOrCode }, { userId: sponsorIdOrCode }] };
    if (mongoose.isValidObjectId(sponsorIdOrCode)) {
        query.$or.push({ _id: sponsorIdOrCode });
    }

    const sponsor = await User.findOne(query);
    if (!sponsor) return;

    let nextLevel = level;

    if (sponsor.isActive || sponsor.role === 'distributer') {
        const directCount = await countUserDirects(sponsor);
        const isQualified = isLevelUnlocked(level, directCount, sponsor.role === 'admin', sponsor.unlockedLevelOverride || 0);

        if (!isQualified) {
            const required = getRequiredDirectsForLevel(level);
            console.log(`[ROI Level Payout] Sponsor ${sponsor.userId || sponsor.name} does not meet direct requirement for Level ${level} (Requires ${required}, has ${directCount}). Skipping level income.`);
        } else {
            const levelPercentage = pkg.levelPercentages[level - 1] || 0;

            if (levelPercentage > 0) {
                const levelIncomeAmount = Number(((roiAmount * levelPercentage) / 100).toFixed(4));

                // Level income stays OFF (showToUser: false) by default until Admin turns it ON.
                // Balance (sponsor.levelIncome / sponsor.totalIncome) is credited when Admin turns it ON.
                try {
                    await Income.create({
                        userId: sponsor._id,
                        incomeType: 'level',
                        amount: levelIncomeAmount,
                        fromUser: fromUserId,
                        level: level,
                        packageRequestId: packageRequestId || undefined,
                        roiMonth: roiMonth || undefined,
                        showToUser: false,
                        ...(createdAtOverride ? { createdAt: createdAtOverride } : {})
                    });
                } catch (createErr) {
                    if (createErr.code === 11000) {
                        console.log(`[ROI Level Payout] Duplicate prevented by DB index for ${sponsor.userId} L${level} M${roiMonth}`);
                    } else {
                        throw createErr;
                    }
                }
            }
        }
        nextLevel = level + 1;
    } else {
        console.log(`Skipping inactive sponsor for ROI level: ${sponsor.userId || sponsor.name} at level ${level}`);
    }

    if (sponsor.referredBy) {
        await distributeLevelIncomeFromROI(
            sponsor.referredBy,
            fromUserId,
            roiAmount,
            nextLevel,
            pkg,
            packageRequestId,
            roiMonth,
            createdAtOverride
        );
    }
};

module.exports = {
    distributeMonthlyROI,
    setCustomROI,
    autoTriggerMonthlyROIIfNeeded,
    distributeLevelIncomeFromROI,
    getCompletedMonthsIST
};
