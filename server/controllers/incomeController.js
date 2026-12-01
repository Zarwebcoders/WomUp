const mongoose = require('mongoose');
const User = require('../models/User');
const Income = require('../models/Income');
const Package = require('../models/Package');
const cache = require('../utils/dashboardCache');

// Helper: map incomeType to User balance field
const getBalanceFieldForType = (incomeType) => {
    if (incomeType === 'referral') return 'referralIncome';
    if (incomeType === 'level') return 'levelIncome';
    if (incomeType === 'roi') return 'roiIncome';
    return null;
};

// @desc    Get income logs by type
// @route   GET /api/income/:type
// @access  Private
const getIncomeLogs = async (req, res) => {
    try {
        const { type } = req.params; // referral, level, roi
        const { search } = req.query;

        let query = {
            userId: req.user._id,
            incomeType: type,
            showToUser: { $ne: false }
        };

        if (search) {
            const matchingUsers = await User.find({
                $or: [
                    { name: { $regex: search, $options: 'i' } },
                    { email: { $regex: search, $options: 'i' } }
                ]
            }).select('_id').lean();
            const userIds = matchingUsers.map(u => u._id);

            query.$or = [
                { fromUser: { $in: userIds } }
            ];

            if (!isNaN(search)) {
                query.$or.push({ amount: Number(search) });
            }
        }

        const logs = await Income.find(query)
            .sort({ createdAt: -1 })
            .populate({
                path: 'fromUser',
                select: 'name referralCode userId packageId packageQuantity',
                populate: {
                    path: 'packageId',
                    select: 'packageName price referralAmounts levelPercentages'
                }
            })
            .lean();

        const referrals = await User.find({})
            .select('referralCode referredBy isActive')
            .lean();

        const referralsBySponsor = {};
        for (const ref of referrals) {
            if (ref.referredBy) {
                const sponsorKey = ref.referredBy.toString();
                if (!referralsBySponsor[sponsorKey]) {
                    referralsBySponsor[sponsorKey] = [];
                }
                referralsBySponsor[sponsorKey].push(ref);
            }
        }

        const levelMap = {};
        const buildLevelMapInMemory = (currentUser, currentLevel) => {
            if (currentLevel > 10) return;

            const children = [
                ...(referralsBySponsor[currentUser.referralCode] || []),
                ...(referralsBySponsor[currentUser._id.toString()] || [])
            ];

            for (const ref of children) {
                if (ref.isActive) {
                    levelMap[ref.referralCode] = currentLevel;
                    buildLevelMapInMemory(ref, currentLevel + 1);
                } else {
                    levelMap[ref.referralCode] = currentLevel;
                    buildLevelMapInMemory(ref, currentLevel);
                }
            }
        };

        buildLevelMapInMemory(req.user, 1);

        const processedLogs = logs.map(log => {
            if (log.fromUser && log.fromUser.referralCode) {
                const dynamicLevel = levelMap[log.fromUser.referralCode];
                if (dynamicLevel !== undefined && !log.level) {
                    log.level = dynamicLevel;
                }
            }
            return log;
        });

        res.json(processedLogs);
    } catch (error) {
        console.error('Income API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Get ALL income logs (admin only) with full filters
// @route   GET /api/income/admin/all
// @access  Private/Admin
const getAllIncomeLogs = async (req, res) => {
    try {
        const {
            type,
            search,
            startDate,
            endDate,
            status,     // 'on' | 'off'
            level,      // '1'..'10'
            roiMonth,   // '3'..'8'
            minAmount,
            maxAmount,
            sort        // 'newest' | 'oldest' | 'amount_desc' | 'amount_asc' | 'level_asc'
        } = req.query;

        let query = {};

        // Filter by income type
        if (type && type !== 'all') {
            query.incomeType = type;
        }

        // Filter by visibility status (on / off)
        if (status === 'on') {
            query.showToUser = { $ne: false };
        } else if (status === 'off') {
            query.showToUser = false;
        }

        // Filter by level
        if (level && level !== 'all' && !isNaN(level)) {
            query.level = Number(level);
        }

        // Filter by ROI month
        if (roiMonth && roiMonth !== 'all' && !isNaN(roiMonth)) {
            query.roiMonth = Number(roiMonth);
        }

        // Filter by amount range
        if ((minAmount !== undefined && minAmount !== '') || (maxAmount !== undefined && maxAmount !== '')) {
            query.amount = {};
            if (minAmount !== undefined && minAmount !== '' && !isNaN(minAmount)) {
                query.amount.$gte = Number(minAmount);
            }
            if (maxAmount !== undefined && maxAmount !== '' && !isNaN(maxAmount)) {
                query.amount.$lte = Number(maxAmount);
            }
        }

        // Filter by date range
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                query.createdAt.$lte = end;
            }
        }

        // Search matching users (recipient or fromUser) or exact amount
        if (search && search.trim()) {
            const s = search.trim();
            const matchingUsers = await User.find({
                $or: [
                    { name: { $regex: s, $options: 'i' } },
                    { email: { $regex: s, $options: 'i' } },
                    { userId: { $regex: s, $options: 'i' } },
                    { referralCode: { $regex: s, $options: 'i' } },
                ]
            }).select('_id').lean();
            const userIds = matchingUsers.map(u => u._id);

            const orConditions = [
                { userId: { $in: userIds } },
                { fromUser: { $in: userIds } }
            ];
            if (!isNaN(s)) {
                orConditions.push({ amount: Number(s) });
            }
            query.$or = orConditions;
        }

        // Sort order
        let sortObj = { createdAt: -1 };
        if (sort === 'oldest') sortObj = { createdAt: 1 };
        else if (sort === 'amount_desc') sortObj = { amount: -1, createdAt: -1 };
        else if (sort === 'amount_asc') sortObj = { amount: 1, createdAt: -1 };
        else if (sort === 'level_asc') sortObj = { level: 1, createdAt: -1 };

        const logs = await Income.find(query)
            .sort(sortObj)
            .limit(5000)
            .populate({ path: 'userId', select: 'name userId referralCode email' })
            .populate({ path: 'fromUser', select: 'name userId referralCode' })
            .lean();

        // Only return records where the recipient user still exists
        const filteredLogs = logs.filter(log => log.userId !== null);

        res.json(filteredLogs);
    } catch (error) {
        console.error('Admin Income API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Toggle income visibility and adjust user balances (atomic & idempotent)
// @route   PATCH /api/income/admin/toggle-visibility/:id
// @access  Private/Admin
const toggleIncomeVisibility = async (req, res) => {
    try {
        const existing = await Income.findById(req.params.id);
        if (!existing) return res.status(404).json({ message: 'Income not found' });

        const targetShow = typeof req.body?.showToUser === 'boolean'
            ? req.body.showToUser
            : !existing.showToUser;

        if (Boolean(existing.showToUser) === targetShow) {
            return res.json({ message: 'Visibility unchanged', income: existing });
        }

        // Atomic flip so concurrent clicks cannot double-credit or double-deduct
        const updatedIncome = await Income.findOneAndUpdate(
            { _id: existing._id, showToUser: existing.showToUser },
            { $set: { showToUser: targetShow } },
            { new: true }
        );

        if (!updatedIncome) {
            const latest = await Income.findById(req.params.id);
            return res.json({ message: 'Visibility already updated', income: latest });
        }

        const delta = targetShow ? updatedIncome.amount : -updatedIncome.amount;
        const incObj = { totalIncome: delta };
        const field = getBalanceFieldForType(updatedIncome.incomeType);
        if (field) incObj[field] = delta;

        await User.updateOne({ _id: updatedIncome.userId }, { $inc: incObj });
        cache.invalidateUser(updatedIncome.userId.toString());

        res.json({ message: 'Visibility toggled successfully', income: updatedIncome });
    } catch (error) {
        console.error('Toggle Visibility Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Bulk turn ON or OFF multiple income records and update user balances
// @route   PATCH /api/income/admin/bulk-visibility
// @access  Private/Admin
const bulkToggleIncomeVisibility = async (req, res) => {
    try {
        const { ids, showToUser } = req.body;
        if (!Array.isArray(ids) || ids.length === 0 || typeof showToUser !== 'boolean') {
            return res.status(400).json({ message: 'ids array and boolean showToUser are required' });
        }

        const validIds = ids.filter(id => mongoose.isValidObjectId(id));
        if (validIds.length === 0) {
            return res.status(400).json({ message: 'No valid income IDs provided' });
        }

        // Only update records that actually need a state transition
        const stateFilter = showToUser
            ? { _id: { $in: validIds }, showToUser: false }
            : { _id: { $in: validIds }, showToUser: { $ne: false } };

        const toUpdate = await Income.find(stateFilter).lean();
        if (toUpdate.length === 0) {
            return res.json({ message: 'No records needed updating', updatedCount: 0 });
        }

        const transitionedIds = toUpdate.map(i => i._id);
        await Income.updateMany(
            { _id: { $in: transitionedIds } },
            { $set: { showToUser } }
        );

        // Aggregate balance deltas per user
        const deltasByUser = {};
        for (const inc of toUpdate) {
            const uid = inc.userId.toString();
            if (!deltasByUser[uid]) {
                deltasByUser[uid] = { totalIncome: 0, referralIncome: 0, levelIncome: 0, roiIncome: 0 };
            }
            const sign = showToUser ? 1 : -1;
            const amt = Number(inc.amount) || 0;
            deltasByUser[uid].totalIncome += sign * amt;
            const field = getBalanceFieldForType(inc.incomeType);
            if (field) deltasByUser[uid][field] += sign * amt;
        }

        for (const [uid, d] of Object.entries(deltasByUser)) {
            const incObj = {};
            if (d.totalIncome !== 0) incObj.totalIncome = Number(d.totalIncome.toFixed(4));
            if (d.referralIncome !== 0) incObj.referralIncome = Number(d.referralIncome.toFixed(4));
            if (d.levelIncome !== 0) incObj.levelIncome = Number(d.levelIncome.toFixed(4));
            if (d.roiIncome !== 0) incObj.roiIncome = Number(d.roiIncome.toFixed(4));
            if (Object.keys(incObj).length > 0) {
                await User.updateOne({ _id: uid }, { $inc: incObj });
                cache.invalidateUser(uid);
            }
        }

        res.json({
            message: `${toUpdate.length} income record(s) turned ${showToUser ? 'ON (Approved)' : 'OFF (Hidden)'}`,
            updatedCount: toUpdate.length,
            showToUser
        });
    } catch (error) {
        console.error('Bulk Visibility Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Reveal hidden non-level incomes (legacy helper; level incomes stay controlled by Admin)
// @route   GET /api/income/cron/reveal
// @access  Public (Vercel Cron)
const revealHiddenIncomes = async (req, res) => {
    try {
        const isVercelCron = req.headers['x-vercel-cron'] === '1';
        const isAdmin = req.user && req.user.role === 'admin';

        if (!isVercelCron && !isAdmin && process.env.NODE_ENV === 'production') {
            return res.status(401).json({ message: 'Unauthorized access' });
        }

        // Never auto-reveal level incomes — Admin explicitly turns them ON/OFF
        const hiddenIncomes = await Income.find({ showToUser: false, incomeType: { $ne: 'level' } });
        if (hiddenIncomes.length === 0) {
            return res.json({ message: 'No hidden incomes to reveal', count: 0 });
        }

        for (const income of hiddenIncomes) {
            const user = await User.findById(income.userId);
            if (user) {
                income.showToUser = true;
                user.totalIncome += income.amount;
                if (income.incomeType === 'referral') user.referralIncome += income.amount;
                if (income.incomeType === 'roi') user.roiIncome += income.amount;

                await income.save();
                await user.save();
                cache.invalidateUser(user._id.toString());
            }
        }
        res.json({ message: 'Incomes revealed successfully', count: hiddenIncomes.length });
    } catch (error) {
        console.error('Reveal Incomes Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

module.exports = {
    getIncomeLogs,
    getAllIncomeLogs,
    toggleIncomeVisibility,
    bulkToggleIncomeVisibility,
    revealHiddenIncomes
};
