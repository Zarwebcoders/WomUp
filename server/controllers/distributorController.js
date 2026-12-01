const crypto = require('crypto');
const User = require('../models/User');
const DistributorRequest = require('../models/DistributorRequest');
const sendEmail = require('../utils/sendEmail');

// Recursive helper to update teamCount for uplines up to 10 levels
const incrementUplineTeamCounts = async (sponsorCode, level = 1) => {
    if (!sponsorCode || level > 10) return;
    const query = { $or: [{ referralCode: sponsorCode }, { userId: sponsorCode }] };
    if (require('mongoose').isValidObjectId(sponsorCode)) {
        query.$or.push({ _id: sponsorCode });
    }
    const sponsor = await User.findOne(query);
    if (sponsor) {
        await User.updateOne({ _id: sponsor._id }, { $inc: { teamCount: 1 } });
        if (sponsor.referredBy) {
            await incrementUplineTeamCounts(sponsor.referredBy, level + 1);
        }
    }
};

// @desc    User submits request to become a distributor
// @route   POST /api/distributor-requests/apply
// @access  Private (User)
const applyForDistributor = async (req, res) => {
    try {
        if (req.user.role === 'distributer') {
            return res.status(400).json({ message: 'You already have a Distributor account.' });
        }
        if (req.user.role === 'admin') {
            return res.status(400).json({ message: 'Admin accounts cannot apply as distributor.' });
        }

        const existingPending = await DistributorRequest.findOne({
            userId: req.user._id,
            status: 'pending'
        });
        if (existingPending) {
            return res.status(400).json({ message: 'You already have a pending distributor request.' });
        }

        const existingApproved = await DistributorRequest.findOne({
            userId: req.user._id,
            status: 'approved'
        });
        if (existingApproved) {
            return res.status(400).json({ message: 'Your distributor account is already approved.' });
        }

        const applicant = await User.findById(req.user._id).select('name email mobile');
        const { email, mobile, note } = req.body;

        const requestDoc = await DistributorRequest.create({
            userId: req.user._id,
            name: applicant.name,
            email: (email && email.trim()) ? email.trim() : applicant.email,
            mobile: (mobile && mobile.trim()) ? mobile.trim() : applicant.mobile,
            note: (note || '').trim(),
            status: 'pending'
        });

        res.status(201).json({
            message: 'Become Distributor request submitted successfully! Admin will review and approve your request.',
            request: requestDoc
        });
    } catch (error) {
        console.error('Apply Distributor Error:', error);
        res.status(500).json({ message: error.message || 'Server Error' });
    }
};

// @desc    Get current user's distributor request status & credentials (if approved)
// @route   GET /api/distributor-requests/my-status
// @access  Private
const getMyDistributorRequest = async (req, res) => {
    try {
        const latest = await DistributorRequest.findOne({ userId: req.user._id })
            .sort({ createdAt: -1 })
            .lean();

        res.json({ request: latest || null });
    } catch (error) {
        console.error('Get My Distributor Request Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Get all distributor requests (Admin)
// @route   GET /api/distributor-requests/admin
// @access  Private/Admin
const getAllDistributorRequests = async (req, res) => {
    try {
        const { search, status } = req.query;
        const query = {};
        if (status && status !== 'all') {
            query.status = status;
        }
        if (search && search.trim()) {
            const s = search.trim();
            const matchedUsers = await User.find({
                $or: [
                    { name: { $regex: s, $options: 'i' } },
                    { email: { $regex: s, $options: 'i' } },
                    { userId: { $regex: s, $options: 'i' } },
                    { mobile: { $regex: s, $options: 'i' } }
                ]
            }).select('_id').lean();
            const userIds = matchedUsers.map(u => u._id);

            query.$or = [
                { userId: { $in: userIds } },
                { name: { $regex: s, $options: 'i' } },
                { email: { $regex: s, $options: 'i' } },
                { mobile: { $regex: s, $options: 'i' } },
                { distributorCode: { $regex: s, $options: 'i' } }
            ];
        }

        const requests = await DistributorRequest.find(query)
            .populate({
                path: 'userId',
                select: 'name email mobile userId referralCode referredBy isActive packageId packageQuantity',
                populate: { path: 'packageId', select: 'packageName price' }
            })
            .sort({ createdAt: -1 })
            .lean();

        res.json(requests);
    } catch (error) {
        console.error('Get All Distributor Requests Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Approve or reject a distributor request (Admin)
// @route   PUT /api/distributor-requests/admin/:id
// @access  Private/Admin
const updateDistributorRequestStatus = async (req, res) => {
    try {
        const { status, rejectReason } = req.body;
        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ message: 'Invalid status' });
        }

        const reqDoc = await DistributorRequest.findById(req.params.id);
        if (!reqDoc) {
            return res.status(404).json({ message: 'Distributor request not found' });
        }
        if (reqDoc.status !== 'pending') {
            return res.status(400).json({ message: 'Request has already been processed' });
        }

        if (status === 'rejected') {
            reqDoc.status = 'rejected';
            reqDoc.rejectReason = (rejectReason || '').trim();
            reqDoc.updatedAt = new Date();
            await reqDoc.save();
            return res.json({ message: 'Distributor request rejected', request: reqDoc });
        }

        // Approve: Create linked Distributor User account (DSBxxxx)
        const applicant = await User.findById(reqDoc.userId);
        if (!applicant) {
            return res.status(404).json({ message: 'Applicant user not found' });
        }

        // Generate unique DSBxxxx code
        let dsbCode;
        let isUnique = false;
        while (!isUnique) {
            dsbCode = 'DSB' + Math.floor(1000 + Math.random() * 9000);
            const exists = await User.findOne({ $or: [{ userId: dsbCode }, { referralCode: dsbCode }] }).select('_id');
            if (!exists) isUnique = true;
        }

        // Ensure unique email for the new distributor User document
        let dsbEmail = (reqDoc.email || applicant.email).trim().toLowerCase();
        const emailTaken = await User.findOne({ email: dsbEmail }).select('_id');
        if (emailTaken) {
            const atIdx = dsbEmail.indexOf('@');
            const local = atIdx > 0 ? dsbEmail.slice(0, atIdx) : dsbEmail;
            const domain = atIdx > 0 ? dsbEmail.slice(atIdx + 1) : 'womup.in';
            dsbEmail = `${local}+${dsbCode.toLowerCase()}@${domain}`;
        }

        // Generate clean readable password for distributor login
        const generatedPassword = `DSB@${crypto.randomInt(100000, 999999)}`;

        const distributorUser = new User({
            name: reqDoc.name || applicant.name,
            email: dsbEmail,
            userId: dsbCode,
            mobile: reqDoc.mobile || applicant.mobile,
            password: generatedPassword,
            plainPassword: generatedPassword,
            referralCode: dsbCode,
            referredBy: applicant.referredBy || null,
            role: 'distributer',
            isActive: true,
            activatedAt: new Date()
        });
        await distributorUser.save();

        // Increment teamCount on uplines just like registration
        if (distributorUser.referredBy) {
            await incrementUplineTeamCounts(distributorUser.referredBy, 1);
        }

        reqDoc.status = 'approved';
        reqDoc.distributorUserId = distributorUser._id;
        reqDoc.distributorCode = dsbCode;
        reqDoc.distributorEmail = dsbEmail;
        reqDoc.distributorPassword = generatedPassword;
        reqDoc.approvedAt = new Date();
        reqDoc.updatedAt = new Date();
        await reqDoc.save();

        // Send Welcome Email with Distributor Login Credentials (non-blocking if SMTP fails)
        try {
            const loginUrl = `${process.env.FRONTEND_URL || 'https://womup.in'}/distributer/login`;
            await sendEmail({
                email: applicant.email,
                subject: 'WOMUP Distributor Account Approved - Your Login Credentials',
                message: `Congratulations ${distributorUser.name}!\n\nYour Distributor account is approved.\n\nDistributor ID: ${dsbCode}\nPassword: ${generatedPassword}\nLogin URL: ${loginUrl}`,
                html: `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e0e0e0; border-radius: 10px; padding: 20px;">
                        <h2 style="color: #7A3FF2; text-align: center;">Distributor Account Approved!</h2>
                        <p>Hello <strong>${distributorUser.name}</strong>,</p>
                        <p>Your request to become a WOMUP Distributor has been approved. Here are your Distributor login credentials:</p>
                        <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #7A3FF2;">
                            <p style="margin: 5px 0;"><strong>Distributor ID:</strong> <span style="color: #7A3FF2; font-weight: bold;">${dsbCode}</span></p>
                            <p style="margin: 5px 0;"><strong>Password:</strong> <span style="color: #7A3FF2; font-weight: bold;">${generatedPassword}</span></p>
                        </div>
                        <div style="text-align: center; margin-top: 25px;">
                            <a href="${loginUrl}" style="background-color: #7A3FF2; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">Login as Distributor</a>
                        </div>
                    </div>
                `
            });
        } catch (emailErr) {
            console.warn('Distributor approval email skipped/failed:', emailErr.message);
        }

        res.json({
            message: `Distributor account approved! ID: ${dsbCode}`,
            request: reqDoc
        });
    } catch (error) {
        console.error('Update Distributor Request Error:', error);
        res.status(500).json({ message: error.message || 'Server Error' });
    }
};

module.exports = {
    applyForDistributor,
    getMyDistributorRequest,
    getAllDistributorRequests,
    updateDistributorRequestStatus
};
