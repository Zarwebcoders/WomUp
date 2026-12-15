const mongoose = require('mongoose');

const cronLockSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    lockedUntil: { type: Date, required: true },
    lockedBy: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('CronLock', cronLockSchema);
