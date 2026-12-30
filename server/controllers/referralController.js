const User = require('../models/User');
const Income = require('../models/Income');
const {
    getRequiredDirectsForLevel,
    getMaxUnlockedLevel,
    isLevelUnlocked,
    countUserDirects,
    getLevelStatusList
} = require('../utils/levelEligibility');

// Helper to recursively construct level map based on network hierarchy
const buildLevelMap = async (currentUser, currentLevel, levelMap, maxLevel = 10) => {
    if (currentLevel > maxLevel) return;

    // Find direct referrals of this user
    const query = {
        $or: [
            { referredBy: currentUser.referralCode },
            { referredBy: currentUser._id }
        ]
    };
    if (currentUser.userId && currentUser.userId !== currentUser.referralCode) {
        query.$or.push({ referredBy: currentUser.userId });
    }
    const referrals = await User.find(query).select('referralCode _id userId');

    for (const ref of referrals) {
        levelMap[ref.referralCode] = currentLevel;
        await buildLevelMap(ref, currentLevel + 1, levelMap, maxLevel);
    }
};

// @desc    Get level eligibility status for current user
// @route   GET /api/referral/eligibility
// @access  Private
const getLevelEligibility = async (req, res) => {
    try {
        const isAdmin = req.user.role === 'admin';
        const overrideLevel = Number(req.user.unlockedLevelOverride) || 0;
        const directCount = await countUserDirects(req.user);
        const maxUnlockedLevel = isAdmin ? 10 : getMaxUnlockedLevel(directCount, overrideLevel);
        const levelStatuses = getLevelStatusList(directCount, isAdmin, overrideLevel);

        res.json({
            directCount,
            maxUnlockedLevel,
            unlockedLevelOverride: overrideLevel,
            levels: levelStatuses
        });
    } catch (error) {
        console.error('Eligibility API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Get team details by level with direct qualification check
// @route   GET /api/referral/team/:level
// @access  Private
const getTeamByLevel = async (req, res) => {
    try {
        const levelParam = req.params.level;
        const { search } = req.query;

        const isAdmin = req.user.role === 'admin';
        const overrideLevel = Number(req.user.unlockedLevelOverride) || 0;
        const directCount = await countUserDirects(req.user);
        const maxUnlockedLevel = isAdmin ? 10 : getMaxUnlockedLevel(directCount, overrideLevel);
        const levelStatuses = getLevelStatusList(directCount, isAdmin, overrideLevel);

        // Check if a specific level was requested and if it is locked
        if (levelParam !== 'all') {
            const targetLevel = parseInt(levelParam, 10) || 1;
            const requiredDirects = getRequiredDirectsForLevel(targetLevel);
            const isLocked = !isLevelUnlocked(targetLevel, directCount, isAdmin, overrideLevel);

            if (isLocked) {
                return res.json({
                    team: [],
                    isLocked: true,
                    level: targetLevel,
                    requiredDirects,
                    directCount,
                    maxUnlockedLevel,
                    levelStatuses
                });
            }
        }

        let levelMap = {}; // To store referralCode -> level
        
        await buildLevelMap(req.user, 1, levelMap, 10);

        let allLevelCodes = Object.keys(levelMap);
        if (levelParam !== 'all') {
            const targetLevel = parseInt(levelParam, 10) || 1;
            allLevelCodes = allLevelCodes.filter(code => levelMap[code] === targetLevel);
        } else if (!isAdmin) {
            // For 'all' levels, only show team members up to user's unlocked level
            allLevelCodes = allLevelCodes.filter(code => (levelMap[code] || 0) <= maxUnlockedLevel);
        }

        if (allLevelCodes.length === 0) {
            return res.json({
                team: [],
                isLocked: false,
                level: levelParam,
                directCount,
                maxUnlockedLevel,
                levelStatuses
            });
        }

        let query = { referralCode: { $in: allLevelCodes } };

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { mobile: { $regex: search, $options: 'i' } }
            ];
        }

        const users = await User.find(query)
            .select('name email userId mobile isActive referralCode referredBy teamCount createdAt packageId packageQuantity')
            .populate('packageId', 'packageName price')
            .sort({ createdAt: -1 })
            .lean();
        
        // Add level info and calculate income earned from each member
        const team = await Promise.all(users.map(async (u) => {
            const incomes = await Income.find({ 
                userId: req.user._id, 
                fromUser: u._id 
            });
            const totalFromMember = incomes.reduce((acc, curr) => acc + curr.amount, 0);

            return {
                ...u,
                level: levelMap[u.referralCode],
                incomeFromMember: totalFromMember
            };
        }));

        res.json({
            team,
            isLocked: false,
            level: levelParam,
            directCount,
            maxUnlockedLevel,
            levelStatuses
        });
    } catch (error) {
        console.error('Team API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// Shared helper to build 10-level team list & nested network tree for a given userId
const buildUserTeamTreeData = async (targetUserId) => {
    const targetUser = await User.findById(targetUserId)
        .select('name email userId mobile role isActive referralCode referredBy teamCount createdAt packageId packageQuantity unlockedLevelOverride totalIncome')
        .populate('packageId', 'packageName price')
        .lean();

    if (!targetUser) {
        return null;
    }

        const directCount = await countUserDirects(targetUser);
        const overrideLevel = Number(targetUser.unlockedLevelOverride) || 0;
        const maxUnlockedLevel = targetUser.role === 'admin' ? 10 : getMaxUnlockedLevel(directCount, overrideLevel);
        const levelStatuses = getLevelStatusList(directCount, targetUser.role === 'admin', overrideLevel);

        // Fetch all users once in memory for fast tree construction (eliminates N+1 queries)
        const allUsers = await User.find({})
            .select('name email userId mobile role isActive referralCode referredBy teamCount createdAt packageId packageQuantity totalIncome')
            .populate('packageId', 'packageName price')
            .sort({ createdAt: -1 })
            .lean();

        // Fetch incomes earned by targetUser grouped by fromUser
        const targetIncomes = await Income.find({ userId: targetUser._id })
            .select('fromUser amount incomeType showToUser')
            .lean();
        const incomeFromMap = {};
        for (const inc of targetIncomes) {
            if (!inc.fromUser) continue;
            const fid = inc.fromUser.toString();
            incomeFromMap[fid] = (incomeFromMap[fid] || 0) + (Number(inc.amount) || 0);
        }

        // Index children by sponsor key (supports referralCode, userId, _id)
        const childrenBySponsor = {};
        for (const u of allUsers) {
            if (!u.referredBy) continue;
            const key = u.referredBy.toString().toUpperCase();
            if (!childrenBySponsor[key]) childrenBySponsor[key] = [];
            childrenBySponsor[key].push(u);
        }

        const getChildrenFor = (node) => {
            const seen = new Set();
            const out = [];
            const keys = [
                node.referralCode?.toString().toUpperCase(),
                node.userId?.toString().toUpperCase(),
                node._id?.toString().toUpperCase()
            ].filter(Boolean);

            for (const k of keys) {
                for (const c of (childrenBySponsor[k] || [])) {
                    const cid = c._id.toString();
                    if (!seen.has(cid) && cid !== node._id.toString()) {
                        seen.add(cid);
                        out.push(c);
                    }
                }
            }
            return out;
        };

        const team = [];
        const visited = new Set([targetUser._id.toString()]);

        const buildTree = (node, level) => {
            if (level > 10) return [];
            const rawChildren = getChildrenFor(node);
            const childNodes = [];

            for (const child of rawChildren) {
                const cid = child._id.toString();
                if (visited.has(cid)) continue;
                visited.add(cid);

                const incomeFromMember = Number((incomeFromMap[cid] || 0).toFixed(4));
                const formatted = {
                    _id: child._id,
                    name: child.name,
                    email: child.email,
                    mobile: child.mobile,
                    userId: child.userId,
                    referralCode: child.referralCode,
                    referredBy: child.referredBy,
                    role: child.role,
                    isActive: child.isActive,
                    packageId: child.packageId,
                    packageQuantity: child.packageQuantity || 1,
                    teamCount: child.teamCount || 0,
                    totalIncome: child.totalIncome || 0,
                    createdAt: child.createdAt,
                    level,
                    incomeFromMember,
                    children: []
                };

                team.push({
                    ...formatted,
                    childrenCount: 0 // updated below
                });

                formatted.children = buildTree(child, level + 1);
                const teamEntry = team.find(t => t._id.toString() === cid);
                if (teamEntry) teamEntry.childrenCount = formatted.children.length;

                childNodes.push(formatted);
            }
            return childNodes;
        };

        const treeRoot = {
            _id: targetUser._id,
            name: targetUser.name,
            userId: targetUser.userId,
            referralCode: targetUser.referralCode,
            role: targetUser.role,
            isActive: targetUser.isActive,
            packageId: targetUser.packageId,
            packageQuantity: targetUser.packageQuantity || 1,
            teamCount: targetUser.teamCount || 0,
            level: 0,
            children: buildTree(targetUser, 1)
        };

    return {
        directCount,
        maxUnlockedLevel,
        unlockedLevelOverride: overrideLevel,
        levelStatuses,
        totalTeamMembers: team.length,
        team,
        tree: treeRoot
    };
};

// @desc    Get full 10-level team list & nested network tree for any user (Admin only)
// @route   GET /api/referral/admin/user/:id
// @access  Private/Admin
const getAdminUserTeam = async (req, res) => {
    try {
        const data = await buildUserTeamTreeData(req.params.id);
        if (!data) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(data);
    } catch (error) {
        console.error('Admin User Team API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Get logged-in user's full 10-level team & nested network tree
// @route   GET /api/referral/my-tree
// @access  Private
const getMyTeamTree = async (req, res) => {
    try {
        const data = await buildUserTeamTreeData(req.user._id);
        if (!data) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(data);
    } catch (error) {
        console.error('My Team Tree API Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

module.exports = { getTeamByLevel, getLevelEligibility, getAdminUserTeam, getMyTeamTree };
