const User = require('../models/User');
const mongoose = require('mongoose');

/**
 * Directs condition for opening levels & receiving level income:
 * L1 & L2: 1 direct any user's active package compulsory
 * L3 & L4: 2 direct any user's active package compulsory
 * L5 & L6: 3 direct any user's active package compulsory
 * L7 & L8: 4 direct any user's active package compulsory
 * L9 & L10: 5 direct any user's active package compulsory
 */
const getRequiredDirectsForLevel = (level) => {
    const lvl = parseInt(level, 10);
    if (lvl <= 2) return 1;
    if (lvl <= 4) return 2;
    if (lvl <= 6) return 3;
    if (lvl <= 8) return 4;
    if (lvl <= 10) return 5;
    return 5;
};

const getMaxUnlockedLevel = (directCount, overrideLevel = 0) => {
    const count = Number(directCount) || 0;
    let baseMax = 0;
    if (count >= 5) baseMax = 10;
    else if (count === 4) baseMax = 8;
    else if (count === 3) baseMax = 6;
    else if (count === 2) baseMax = 4;
    else if (count === 1) baseMax = 2;
    return Math.min(10, Math.max(baseMax, Number(overrideLevel) || 0));
};

const isLevelUnlocked = (level, directCount, isAdmin = false, overrideLevel = 0) => {
    if (isAdmin) return true;
    const lvl = parseInt(level, 10);
    if ((Number(overrideLevel) || 0) >= lvl) return true;
    const required = getRequiredDirectsForLevel(lvl);
    return (Number(directCount) || 0) >= required;
};

const countUserDirects = async (user) => {
    if (!user) return 0;
    const query = {
        isActive: true,
        packageId: { $ne: null },
        $or: []
    };
    if (user.referralCode) query.$or.push({ referredBy: user.referralCode });
    if (user.userId && user.userId !== user.referralCode) query.$or.push({ referredBy: user.userId });
    if (user._id) {
        query.$or.push({ referredBy: user._id.toString() });
        if (mongoose.isValidObjectId(user._id)) {
            query.$or.push({ referredBy: user._id });
        }
    }

    if (query.$or.length === 0) return 0;
    const directs = await User.find(query).select('packageQuantity');
    return directs.reduce((sum, d) => sum + (Math.max(1, Number(d.packageQuantity) || 1)), 0);
};

const getLevelStatusList = (directCount, isAdmin = false, overrideLevel = 0) => {
    const list = [];
    for (let lvl = 1; lvl <= 10; lvl++) {
        const required = getRequiredDirectsForLevel(lvl);
        const unlocked = isLevelUnlocked(lvl, directCount, isAdmin, overrideLevel);
        list.push({
            level: lvl,
            requiredDirects: required,
            isUnlocked: unlocked,
            conditionText: `${required} Direct Any User's Active Package Compulsory`
        });
    }
    return list;
};

module.exports = {
    getRequiredDirectsForLevel,
    getMaxUnlockedLevel,
    isLevelUnlocked,
    countUserDirects,
    getLevelStatusList
};

