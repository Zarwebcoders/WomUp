const mongoose = require('mongoose');

const incomeSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    incomeType: { type: String, enum: ['referral', 'level', 'roi'], required: true, index: true },
    amount: { type: Number, required: true },
    fromUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    level: { type: Number },
    packageRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'PackageRequest', index: true },
    roiMonth: { type: Number },
    showToUser: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now, index: true }
});

// Compound index for user activity log queries
incomeSchema.index({ userId: 1, createdAt: -1 });

// Partial unique indexes to strictly prevent duplicate payouts under concurrent runs
incomeSchema.index(
    { userId: 1, fromUser: 1, incomeType: 1, level: 1, packageRequestId: 1 },
    {
        unique: true,
        name: 'uniq_referral_per_request_level',
        partialFilterExpression: {
            incomeType: 'referral',
            packageRequestId: { $type: 'objectId' }
        }
    }
);

incomeSchema.index(
    { userId: 1, incomeType: 1, packageRequestId: 1, roiMonth: 1 },
    {
        unique: true,
        name: 'uniq_roi_per_request_month',
        partialFilterExpression: {
            incomeType: 'roi',
            packageRequestId: { $type: 'objectId' },
            roiMonth: { $type: 'number' }
        }
    }
);

incomeSchema.index(
    { userId: 1, fromUser: 1, incomeType: 1, level: 1, packageRequestId: 1, roiMonth: 1 },
    {
        unique: true,
        name: 'uniq_level_per_request_month',
        partialFilterExpression: {
            incomeType: 'level',
            packageRequestId: { $type: 'objectId' },
            roiMonth: { $type: 'number' }
        }
    }
);

module.exports = mongoose.model('Income', incomeSchema);
