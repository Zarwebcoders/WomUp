const Package = require('../models/Package');
const User = require('../models/User');
const Income = require('../models/Income');
const PackageRequest = require('../models/PackageRequest');
const { countUserDirects, isLevelUnlocked, getRequiredDirectsForLevel } = require('../utils/levelEligibility');
const { isAuthorizedCronOrAdmin, acquireCronLock, releaseCronLock } = require('../utils/cronHelpers');

// @desc    Get all packages
// @route   GET /api/packages
// @access  Public
const getPackages = async (req, res) => {
    const packages = await Package.find({});
    res.json(packages);
};

// @desc    Submit a package purchase request
// @route   POST /api/packages/buy
// @access  Private
const buyPackage = async (req, res) => {
    try {
        const { packageId, transactionId, quantity } = req.body;

        if (!transactionId || !req.file) {
            return res.status(400).json({ message: 'Transaction ID and Slip are required' });
        }

        const selectedPkg = await Package.findById(packageId);
        if (!selectedPkg || selectedPkg.price === 55000 || selectedPkg.packageName?.toLowerCase() === 'standard') {
            return res.status(400).json({ message: 'The ₹55,000 package is currently not available for purchase' });
        }

        // Convert image buffer to Base64 string (no filesystem needed)
        const mimeType = req.file.mimetype;
        const base64Image = `data:${mimeType};base64,${req.file.buffer.toString('base64')}`;

        const parsedQuantity = Number(quantity) || 1;

        const request = await PackageRequest.create({
            userId: req.user._id,
            packageId,
            transactionId,
            transactionSlip: base64Image,
            quantity: parsedQuantity
        });

        res.status(201).json({ message: 'Purchase request submitted successfully', request });
    } catch (error) {
        console.error('Purchase Request Error:', error);
        res.status(500).json({ message: error.message || 'Error submitting purchase request' });
    }
};

// @desc    Get all package requests (Admin)
// @route   GET /api/packages/requests
// @access  Admin
const getPackageRequests = async (req, res) => {
    try {
        const { search } = req.query;
        let query = {};

        if (search && search.trim()) {
            const s = search.trim();
            // Search matching users first
            const matchedUsers = await User.find({
                $or: [
                    { name: { $regex: s, $options: 'i' } },
                    { email: { $regex: s, $options: 'i' } },
                    { userId: { $regex: s, $options: 'i' } }
                ]
            }).select('_id').lean();
            const userIds = matchedUsers.map(u => u._id);

            query.$or = [
                { userId: { $in: userIds } },
                { transactionId: { $regex: s, $options: 'i' } }
            ];
        }

        const requests = await PackageRequest.find(query)
            .select('-transactionSlip') // Exclude heavy Base64 image
            .populate('userId', 'name email userId')
            .populate('packageId', 'packageName price')
            .sort({ createdAt: -1 })
            .lean();

        res.json(requests);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get current user's package requests
// @route   GET /api/packages/my-requests
// @access  Private
const getMyPackageRequests = async (req, res) => {
    try {
        const requests = await PackageRequest.find({ userId: req.user._id })
            .select('-transactionSlip') // Exclude heavy Base64 image
            .populate('packageId', 'packageName price')
            .sort({ createdAt: -1 })
            .lean();
        res.json(requests);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get package request transaction slip
// @route   GET /api/packages/requests/:id/slip
// @access  Private (Owner or Admin)
const getPackageRequestSlip = async (req, res) => {
    try {
        const request = await PackageRequest.findById(req.params.id).select('transactionSlip userId');
        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        // Authorization: owner or admin
        if (req.user.role !== 'admin' && request.userId.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to view this slip' });
        }

        res.json({ slip: request.transactionSlip });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Approve/Reject package request (Admin)
// @route   PUT /api/packages/requests/:id
// @access  Admin
const updateRequestStatus = async (req, res) => {
    const { status } = req.body;
    const requestId = req.params.id;

    if (!['approved', 'rejected'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status' });
    }

    // Atomic claim so double-clicking Approve cannot re-process a pending request twice
    const request = await PackageRequest.findOneAndUpdate(
        { _id: requestId, status: 'pending' },
        {
            $set: {
                status,
                updatedAt: new Date(),
                ...(status === 'approved' ? { incomeDistributed: false, incomeDistributingAt: null } : {})
            }
        },
        { returnDocument: 'after' }
    );
    if (!request) {
        const existing = await PackageRequest.findById(requestId).select('_id status').lean();
        if (!existing) {
            return res.status(404).json({ message: 'Request not found' });
        }
        return res.status(400).json({ message: 'Request is already processed' });
    }

    if (status === 'approved') {
        const user = await User.findById(request.userId);

        user.packageId = request.packageId;
        // Sum all approved request quantities so repeat purchases accumulate instead of overwriting
        const approvedRequests = await PackageRequest.find({ userId: user._id, status: 'approved' }).select('quantity');
        const totalQty = approvedRequests.reduce((sum, r) => sum + (Number(r.quantity) || 1), 0);
        user.packageQuantity = Math.max(totalQty, Number(request.quantity) || 1);
        user.packagePurchaseDate = new Date();
        user.isActive = true;
        if (!user.activatedAt) {
            user.activatedAt = new Date();
        }
        await user.save();
    }

    res.json({ message: `Request ${status} successfully. Referral & level income will be calculated and distributed at 12:00 AM midnight.` });
};

// Cutoff date for new referral rates transition: 2026-07-02T18:00:00Z
const REFERRAL_TRANSITION_CUTOFF = new Date('2026-07-02T18:00:00Z');

const OLD_REFERRAL_AMOUNTS = {
    'Standard': [3000, 1000, 1000, 700, 700, 700, 700, 500, 500, 500],
    'Premium': [7000, 2000, 2000, 1500, 1500, 1500, 1500, 1000, 1000, 1000]
};

const NEW_REFERRAL_AMOUNTS = {
    'Standard': [3000, 1200, 1100, 900, 900, 700, 700, 500, 500, 500],
    'Premium': [6000, 2500, 2500, 2000, 2000, 1500, 1500, 1000, 1000, 1000]
};

// Helper function to distribute fixed referral income only (Skips Inactive Users)
const distributeIncomes = async (sponsorIdOrCode, fromUserId, pkg, level, purchaseDate = null, quantity = 1, packageRequestId = null) => {
    if (level > 10) return;

    // Fetch buyer's purchaseDate if not passed to determine old vs new rates
    let dateForRates = purchaseDate;
    if (!dateForRates) {
        const buyer = await User.findById(fromUserId);
        dateForRates = buyer ? buyer.packagePurchaseDate || buyer.activatedAt || new Date() : new Date();
    }

    // If level is 1, check if the buyer (fromUserId) is an inactive distributer
    if (level === 1) {
        const buyer = await User.findById(fromUserId);
        if (buyer && buyer.role === 'distributer' && !buyer.isActive) {
            console.log(`Skipping income distribution: buyer ${buyer.userId} is an inactive distributer.`);
            return;
        }
    }

    // Search by referralCode or by _id (to support old data)
    const query = { $or: [{ referralCode: sponsorIdOrCode }] };
    if (require('mongoose').isValidObjectId(sponsorIdOrCode)) {
        query.$or.push({ _id: sponsorIdOrCode });
    }

    const sponsor = await User.findOne(query);
    if (!sponsor) return;

    let nextLevel = level;

    if (sponsor.isActive || sponsor.role === 'distributer') {
        // Direct condition check:
        // L1 & L2: 1 direct compulsory
        // L3 & L4: 2 direct compulsory
        // L5 & L6: 3 direct compulsory
        // L7 & L8: 4 direct compulsory
        // L9 & L10: 5 direct compulsory
        const directCount = await countUserDirects(sponsor);
        const isQualified = isLevelUnlocked(level, directCount, sponsor.role === 'admin', sponsor.unlockedLevelOverride || 0);

        if (!isQualified) {
            const required = getRequiredDirectsForLevel(level);
            console.log(`[Referral Payout] Sponsor ${sponsor.userId || sponsor.name} does not meet direct requirement for Level ${level} (Requires ${required}, has ${directCount}). Skipping referral income.`);
        } else {
            // Determine the referral amounts array to use based on transition cutoff date
            let referralAmounts = pkg.referralAmounts;
            const isOld = dateForRates < REFERRAL_TRANSITION_CUTOFF;
            if (isOld) {
                referralAmounts = OLD_REFERRAL_AMOUNTS[pkg.packageName] || pkg.referralAmounts;
            } else {
                referralAmounts = NEW_REFERRAL_AMOUNTS[pkg.packageName] || pkg.referralAmounts;
            }

            // Referral Income (Fixed Amount) only
            const refAmount = (referralAmounts[level - 1] || 0) * quantity;
            if (refAmount > 0) {
                // Prevent duplicate income for same sponsor, fromUser, level, and packageRequestId
                const duplicateQuery = packageRequestId
                    ? {
                        userId: sponsor._id,
                        fromUser: fromUserId,
                        level: level,
                        incomeType: 'referral',
                        packageRequestId: packageRequestId
                    }
                    : {
                        userId: sponsor._id,
                        fromUser: fromUserId,
                        level: level,
                        incomeType: 'referral'
                    };
                const alreadyExists = await Income.findOne(duplicateQuery);

                if (alreadyExists) {
                    console.log(`[Referral Payout] Income already exists for sponsor ${sponsor.userId || sponsor.name} from ${fromUserId} at level ${level} (req: ${packageRequestId || 'legacy'}). Skipping duplicate.`);
                } else {
                    try {
                        await Income.create({
                            userId: sponsor._id, // Must be the sponsor's ObjectId!
                            incomeType: 'referral',
                            amount: refAmount,
                            fromUser: fromUserId,
                            level: level,
                            packageRequestId: packageRequestId || undefined,
                            showToUser: true
                        });

                        // Atomic $inc only after Income record succeeds so concurrent saves never lose balances
                        await User.updateOne(
                            { _id: sponsor._id },
                            { $inc: { referralIncome: refAmount, totalIncome: refAmount } }
                        );
                    } catch (createErr) {
                        if (createErr.code === 11000) {
                            console.log(`[Referral Payout] Duplicate prevented by DB index for sponsor ${sponsor.userId || sponsor.name} L${level} (req: ${packageRequestId || 'legacy'}).`);
                        } else {
                            throw createErr;
                        }
                    }
                }
            }
        }
        // Increment MLM level count only for active sponsors or distributors
        nextLevel = level + 1;
    } else {
        console.log(`Skipping inactive sponsor ${sponsor.userId || sponsor.name} at level ${level}`);
    }

    // Move to next level sponsor (always continue to upline if referredBy exists)
    const shouldContinue = sponsor.referredBy;
    if (shouldContinue) {
        await distributeIncomes(sponsor.referredBy, fromUserId, pkg, nextLevel, dateForRates, quantity, packageRequestId);
    }
};

// Calculate next 12:00 AM IST (18:30 UTC) for a given date
const getNextMidnightIST = (date) => {
    const d = new Date(date || Date.now());
    const istMs = d.getTime() + (5.5 * 60 * 60 * 1000);
    const istDate = new Date(istMs);
    const nextMidnightISTMs = Date.UTC(
        istDate.getUTCFullYear(),
        istDate.getUTCMonth(),
        istDate.getUTCDate() + 1,
        0, 0, 0, 0
    );
    return new Date(nextMidnightISTMs - (5.5 * 60 * 60 * 1000));
};

let isRunningDailyDistribution = false;
let lastAutoCheckTime = 0;

// Self-healing automatic checker: automatically runs if it is past midnight for any pending approved request
const autoTriggerDailyDistributionIfNeeded = async () => {
    const now = Date.now();
    if (isRunningDailyDistribution) return;
    // Throttle check to at most once per 2 minutes
    if (now - lastAutoCheckTime < 2 * 60 * 1000) return;
    lastAutoCheckTime = now;
    isRunningDailyDistribution = true;

    try {
        const nowDate = new Date();
        const pending = await PackageRequest.find({
            status: 'approved',
            incomeDistributed: { $ne: true }
        }).select('_id updatedAt createdAt');

        const dueRequests = pending.filter(r => {
            const approvalTime = r.updatedAt || r.createdAt || nowDate;
            const midnightDue = getNextMidnightIST(approvalTime);
            return nowDate >= midnightDue;
        });

        if (dueRequests.length > 0) {
            console.log(`⚡ [Self-Healing Auto-Trigger] Detected ${dueRequests.length} request(s) past midnight pending distribution. Running auto-distribution now...`);
            await distributeDailyReferralIncomes();
        }
    } catch (err) {
        console.error('[Self-Healing Auto-Trigger Error]:', err.message);
    } finally {
        isRunningDailyDistribution = false;
    }
};

// @desc    Distribute pending referral & level incomes for the day (Daily 12:00 AM Midnight Cron)
// @route   GET /api/packages/cron/distribute-daily
// @route   POST /api/packages/distribute-daily
// @access  Internal (Vercel Cron / cron-job.org secret) / Admin
const distributeDailyReferralIncomes = async (req, res) => {
    let lockToken = null;
    try {
        const isAdmin = req?.user && req.user.role === 'admin';
        const isManualAdmin = !!req?.user && isAdmin;

        if (req && process.env.NODE_ENV === 'production' && !isAuthorizedCronOrAdmin(req)) {
            return res.status(401).json({ message: 'Unauthorized access' });
        }

        // Distributed DB lock so concurrent Vercel instances / cron + auto-trigger never overlap
        lockToken = await acquireCronLock('daily-referral-distribution', 120000);
        if (!lockToken) {
            console.log('🔒 [12:00 AM Daily Distribution] Skipped: lock already held by another worker.');
            if (res) {
                return res.json({
                    success: true,
                    skipped: true,
                    message: 'Daily distribution already in progress on another worker'
                });
            }
            return;
        }

        console.log('⏰ [12:00 AM Daily Distribution] Starting daily referral & level income calculation...');

        const nowDate = new Date();
        const staleLockCutoff = new Date(Date.now() - 120000);
        // 1. Find approved package requests where income has not been distributed yet
        const pendingRequests = await PackageRequest.find({
            status: 'approved',
            incomeDistributed: { $ne: true }
        }).populate('userId').populate('packageId');

        // If manual admin run: process all pending. If automatic midnight cron: only process those due for midnight
        const eligibleRequests = isManualAdmin 
            ? pendingRequests 
            : pendingRequests.filter(r => {
                const approvalTime = r.updatedAt || r.createdAt || nowDate;
                const midnightDue = getNextMidnightIST(approvalTime);
                return nowDate >= midnightDue;
            });

        let processedRequests = 0;

        for (const reqDoc of eligibleRequests) {
            // Atomically claim this individual request before distributing
            const claimed = await PackageRequest.findOneAndUpdate(
                {
                    _id: reqDoc._id,
                    status: 'approved',
                    incomeDistributed: { $ne: true },
                    $or: [
                        { incomeDistributingAt: null },
                        { incomeDistributingAt: { $exists: false } },
                        { incomeDistributingAt: { $lt: staleLockCutoff } }
                    ]
                },
                { $set: { incomeDistributingAt: new Date() } },
                { returnDocument: 'after' }
            );
            if (!claimed) {
                continue;
            }

            try {
                const buyer = reqDoc.userId;
                const pkg = reqDoc.packageId;

                if (buyer && pkg && buyer.referredBy) {
                    console.log(`[12:00 AM Distribution] Processing buyer ${buyer.name} (${buyer.userId}) - Pkg: ${pkg.packageName} x${reqDoc.quantity}`);
                    await distributeIncomes(
                        buyer.referredBy,
                        buyer._id,
                        pkg,
                        1,
                        reqDoc.updatedAt || buyer.packagePurchaseDate || reqDoc.createdAt,
                        reqDoc.quantity || 1,
                        reqDoc._id
                    );
                }

                await PackageRequest.updateOne(
                    { _id: reqDoc._id },
                    {
                        $set: {
                            incomeDistributed: true,
                            incomeDistributedAt: new Date(),
                            incomeDistributingAt: null
                        }
                    }
                );
                processedRequests++;
            } catch (reqErr) {
                await PackageRequest.updateOne(
                    { _id: reqDoc._id },
                    { $set: { incomeDistributingAt: null } }
                ).catch(() => {});
                throw reqErr;
            }
        }

        // 2. Safety Net: Check legacy active users with package where no referral income was created
        // Exclude users already paid OR waiting for midnight batch on an approved PackageRequest
        const [usersWithReferralIncomeIds, usersWithPendingReqIds] = await Promise.all([
            Income.distinct('fromUser', { incomeType: 'referral', fromUser: { $ne: null } }),
            PackageRequest.distinct('userId', { status: 'approved', incomeDistributed: { $ne: true } })
        ]);
        const excludedUserIds = [...usersWithReferralIncomeIds, ...usersWithPendingReqIds];

        const activeUsersWithoutIncomes = await User.find({
            _id: { $nin: excludedUserIds },
            isActive: true,
            packageId: { $ne: null },
            referredBy: { $exists: true, $ne: null }
        }).populate('packageId');

        let safetyNetCount = 0;
        for (const u of activeUsersWithoutIncomes) {
            if (!u.packageId) continue;
            console.log(`[12:00 AM Distribution Safety Net] Distributing for active user without income record: ${u.name} (${u.userId})`);
            await distributeIncomes(
                u.referredBy,
                u._id,
                u.packageId,
                1,
                u.packagePurchaseDate || u.activatedAt || u.createdAt,
                u.packageQuantity || 1
            );
            safetyNetCount++;
        }

        console.log(`✅ [12:00 AM Daily Distribution] Finished: ${processedRequests} request(s), ${safetyNetCount} safety user(s).`);

        if (res) {
            return res.json({
                success: true,
                message: 'Daily 12:00 AM referral & level income distribution completed successfully',
                processedRequests,
                safetyNetCount
            });
        }
    } catch (error) {
        console.error('Daily Referral Distribution Error:', error);
        if (res) {
            return res.status(500).json({ success: false, message: 'Server Error', error: error.message });
        }
    } finally {
        await releaseCronLock('daily-referral-distribution', lockToken);
    }
};

// @desc    Get count of package requests pending 12:00 AM midnight distribution
// @route   GET /api/packages/pending-distribution-count
// @access  Admin
const getPendingDistributionCount = async (req, res) => {
    try {
        const count = await PackageRequest.countDocuments({
            status: 'approved',
            incomeDistributed: { $ne: true }
        });
        res.json({ pendingCount: count });
    } catch (error) {
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Get recent pending package requests as notifications (Admin)
// @route   GET /api/packages/notifications
// @access  Admin
const getNotifications = async (req, res) => {
    try {
        // Return last 20 pending requests sorted newest first
        const notifications = await PackageRequest.find({ status: 'pending' })
            .populate('userId', 'name email referralCode mobile')
            .populate('packageId', 'packageName price')
            .sort({ createdAt: -1 })
            .limit(20);

        const count = await PackageRequest.countDocuments({ status: 'pending' });

        res.json({ notifications, count });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getPackages,
    buyPackage,
    getPackageRequests,
    getMyPackageRequests,
    updateRequestStatus,
    getNotifications,
    getPackageRequestSlip,
    distributeDailyReferralIncomes,
    getPendingDistributionCount,
    autoTriggerDailyDistributionIfNeeded
};
