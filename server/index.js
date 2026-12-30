try {
    const dns = require('dns');
    dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch (err) {
    console.warn('dns.setServers skipped:', err.message);
}

const express = require('express');
const compression = require('compression');
const dotenv = require('dotenv');
const cors = require('cors');
const connectDB = require('./config/db');

const path = require('path');
const fs = require('fs');
// Removed node-cron as it causes Vercel serverless functions to hang and return 500 errors

// Ensure upload directories exist (Only locally, skip on Vercel to avoid crashes)
if (process.env.NODE_ENV !== 'production') {
    try {
        const uploadDir = path.join(__dirname, 'uploads/slips');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
    } catch (err) {
        console.log('Upload directory creation skipped or failed:', err.message);
    }
}

// Load env vars
dotenv.config();

// Connect to database
connectDB();

const app = express();

// Enable CORS - Place at the very top
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Enable gzip/Brotli compression for all JSON responses
// Reduces payload size by ~60-80%, cutting network transfer time
app.use(compression());

// Body parser
app.use(express.json());

// Serve Static Files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve Promotional Landing Page static assets
const landingDir = path.join(__dirname, 'public/landing');
app.use(express.static(landingDir));
app.use('/landing', express.static(landingDir));
app.use('/promo', express.static(landingDir));

// Serve static from public root if needed
app.use(express.static(path.join(__dirname, 'public')));

// Root & Landing Routes: serve the promotional landing page
app.get(['/', '/landing', '/promo'], (req, res) => {
    const landingFile = path.join(landingDir, 'index.html');
    if (fs.existsSync(landingFile)) {
        return res.sendFile(landingFile);
    }
    res.send('WOMUP API is running...');
});

// API health endpoint
app.get('/api', (req, res) => {
    res.json({ message: 'WOMUP API is running...', status: 'online' });
});

// Middleware to ensure active MongoDB connection on all API requests (critical for serverless)
app.use('/api', async (req, res, next) => {
    try {
        await connectDB();
        // Self-healing: check and distribute 12:00 AM daily referral incomes and due monthly ROI
        try {
            const { autoTriggerDailyDistributionIfNeeded } = require('./controllers/packageController');
            const { autoTriggerMonthlyROIIfNeeded } = require('./controllers/roiController');
            autoTriggerDailyDistributionIfNeeded().catch(e => console.error('Auto trigger error:', e.message));
            autoTriggerMonthlyROIIfNeeded().catch(e => console.error('ROI auto trigger error:', e.message));
        } catch (_) {}
        next();
    } catch (err) {
        console.error('Database connection failed on request:', err.message);
        return res.status(500).json({
            success: false,
            message: 'Database temporarily unavailable. Please retry in a moment.'
        });
    }
});

// API Routes
app.use('/api/leads', require('./routes/leadRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/packages', require('./routes/packageRoutes'));
app.use('/api/kyc', require('./routes/kycRoutes'));
app.use('/api/distributor-requests', require('./routes/distributorRoutes'));

// Define other routes
const dashboardRoutes = express.Router();
dashboardRoutes.get('/', require('./middleware/authMiddleware').protect, require('./controllers/dashboardController').getDashboardSummary);
app.use('/api/dashboard', dashboardRoutes);

const referralRoutes = express.Router();
referralRoutes.get('/eligibility', require('./middleware/authMiddleware').protect, require('./controllers/referralController').getLevelEligibility);
referralRoutes.get('/my-tree', require('./middleware/authMiddleware').protect, require('./controllers/referralController').getMyTeamTree);
referralRoutes.get('/team/:level', require('./middleware/authMiddleware').protect, require('./controllers/referralController').getTeamByLevel);
referralRoutes.get('/admin/user/:id', require('./middleware/authMiddleware').protect, require('./middleware/authMiddleware').admin, require('./controllers/referralController').getAdminUserTeam);
app.use('/api/referral', referralRoutes);

const incomeRoutes = express.Router();
incomeRoutes.get('/admin/all', require('./middleware/authMiddleware').protect, require('./middleware/authMiddleware').admin, require('./controllers/incomeController').getAllIncomeLogs);
incomeRoutes.patch('/admin/bulk-visibility', require('./middleware/authMiddleware').protect, require('./middleware/authMiddleware').admin, require('./controllers/incomeController').bulkToggleIncomeVisibility);
incomeRoutes.patch('/admin/toggle-visibility/:id', require('./middleware/authMiddleware').protect, require('./middleware/authMiddleware').admin, require('./controllers/incomeController').toggleIncomeVisibility);
incomeRoutes.get('/cron/reveal', require('./controllers/incomeController').revealHiddenIncomes);
incomeRoutes.get('/:type', require('./middleware/authMiddleware').protect, require('./controllers/incomeController').getIncomeLogs);
app.use('/api/income', incomeRoutes);

const roiRoutes = express.Router();
// Allow GET for Vercel Cron, and remove auth for this specific endpoint (will check inside controller)
roiRoutes.get('/distribute', require('./controllers/roiController').distributeMonthlyROI);
roiRoutes.post('/distribute', require('./controllers/roiController').distributeMonthlyROI);
roiRoutes.post('/set-custom-roi', require('./middleware/authMiddleware').protect, require('./middleware/authMiddleware').admin, require('./controllers/roiController').setCustomROI);
app.use('/api/roi', roiRoutes);

// SPA fallback for landing page subpages (e.g., /for-customers, /for-vendors, /contact, etc.)
app.use((req, res, next) => {
    if (req.method !== 'GET') {
        return next();
    }
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        return next();
    }
    const landingFile = path.join(landingDir, 'index.html');
    if (fs.existsSync(landingFile)) {
        return res.sendFile(landingFile);
    }
    next();
});

// Error Handling Middleware
app.use((err, req, res, next) => {
    console.error('SERVER ERROR:', err);
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
    res.status(500).json({
        message: err.message || 'Internal Server Error',
        stack: process.env.NODE_ENV === 'production' ? null : err.stack
    });
});

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

// Enable HTTP Keep-Alive: reuse TCP connections across requests.
// keepAliveTimeout must be > load balancer idle timeout (typically 60s on most hosts).
server.keepAliveTimeout = 65000;  // 65 seconds
server.headersTimeout = 66000;    // must be > keepAliveTimeout

// Schedule daily 12:00 AM IST (18:30 UTC) distribution for non-serverless persistent environments
if (process.env.NODE_ENV !== 'test') {
    let lastRunDate = '';
    setInterval(() => {
        const now = new Date();
        const utcHours = now.getUTCHours();
        const utcMinutes = now.getUTCMinutes();
        const todayStr = now.toISOString().slice(0, 10);

        // 12:00 AM IST = 18:30 UTC
        if (utcHours === 18 && utcMinutes >= 30 && utcMinutes <= 32 && lastRunDate !== todayStr) {
            lastRunDate = todayStr;
            console.log('⏰ [Scheduler] Running Daily 12:00 AM IST Referral, Level & ROI Distribution...');
            const { distributeDailyReferralIncomes } = require('./controllers/packageController');
            const { distributeMonthlyROI } = require('./controllers/roiController');
            distributeDailyReferralIncomes().catch(err => console.error('Daily Distribution Scheduler Error:', err));
            distributeMonthlyROI().catch(err => console.error('Daily ROI Scheduler Error:', err));
        }
    }, 60 * 1000);
}
