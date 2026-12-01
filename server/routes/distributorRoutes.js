const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const {
    applyForDistributor,
    getMyDistributorRequest,
    getAllDistributorRequests,
    updateDistributorRequestStatus
} = require('../controllers/distributorController');

// User routes
router.post('/apply', protect, applyForDistributor);
router.get('/my-status', protect, getMyDistributorRequest);

// Admin routes
router.get('/admin', protect, admin, getAllDistributorRequests);
router.put('/admin/:id', protect, admin, updateDistributorRequestStatus);

module.exports = router;
