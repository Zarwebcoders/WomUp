const mongoose = require('mongoose');

const distributorRequestSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true
    },
    mobile: {
        type: String,
        required: true
    },
    note: {
        type: String,
        default: ''
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending',
        index: true
    },
    rejectReason: {
        type: String,
        default: ''
    },
    distributorUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    distributorCode: {
        type: String
    },
    distributorEmail: {
        type: String
    },
    distributorPassword: {
        type: String
    },
    approvedAt: {
        type: Date
    },
    createdAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    updatedAt: {
        type: Date
    }
});

distributorRequestSchema.index({ userId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('DistributorRequest', distributorRequestSchema);
