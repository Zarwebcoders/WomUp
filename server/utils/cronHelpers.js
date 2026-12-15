const crypto = require('crypto');
const CronLock = require('../models/CronLock');

const DEFAULT_CRON_SECRET = 'womup_cron_2026_9f4a8c2e';

const getCronSecret = () => process.env.CRON_SECRET || DEFAULT_CRON_SECRET;

/**
 * Authorize cron HTTP requests from Vercel Cron, Admin JWT, or cron-job.org secret.
 * Allows internal non-HTTP invocations (req == null).
 */
const isAuthorizedCronOrAdmin = (req) => {
    if (!req) return true;
    if (req.headers && req.headers['x-vercel-cron'] === '1') return true;
    if (req.user && req.user.role === 'admin') return true;

    const expected = getCronSecret();
    const bearer = req.headers?.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : null;
    const provided = req.query?.secret || req.headers?.['x-cron-secret'] || bearer;

    return Boolean(provided && expected && provided === expected);
};

/**
 * Acquire a distributed MongoDB lock so concurrent serverless instances cannot overlap.
 * Returns a lock token string if acquired, or null if another worker holds the lock.
 */
const acquireCronLock = async (key, ttlMs = 120000) => {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + ttlMs);
    const lockToken = crypto.randomUUID();

    // Try taking over an expired lock first
    const updated = await CronLock.findOneAndUpdate(
        { key, lockedUntil: { $lte: now } },
        { $set: { lockedUntil, lockedBy: lockToken, updatedAt: now } },
        { returnDocument: 'after' }
    );
    if (updated) return lockToken;

    // Otherwise try inserting a fresh lock document; E11000 means active lock exists
    try {
        await CronLock.create({ key, lockedUntil, lockedBy: lockToken, updatedAt: now });
        return lockToken;
    } catch (err) {
        if (err.code === 11000) {
            return null;
        }
        throw err;
    }
};

/**
 * Release the distributed MongoDB lock if still owned by this worker.
 */
const releaseCronLock = async (key, lockToken) => {
    if (!lockToken) return;
    try {
        await CronLock.updateOne(
            { key, lockedBy: lockToken },
            { $set: { lockedUntil: new Date(0), updatedAt: new Date() } }
        );
    } catch (err) {
        console.error(`[CronLock] Release error for ${key}:`, err.message);
    }
};

module.exports = {
    getCronSecret,
    isAuthorizedCronOrAdmin,
    acquireCronLock,
    releaseCronLock
};
