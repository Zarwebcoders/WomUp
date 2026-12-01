import React, { useState, useEffect } from 'react';
import axios from 'axios';
import API_URL from '../config/api';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import {
    UserPlus, Clock, CheckCircle2, XCircle, Copy, Check, Key, ArrowRight, ShieldCheck, AlertCircle
} from 'lucide-react';
import { Link } from 'react-router-dom';

const BecomeDistributor = () => {
    const { user } = useAuth();
    const [request, setRequest] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    const [email, setEmail] = useState('');
    const [mobile, setMobile] = useState('');
    const [note, setNote] = useState('');
    const [message, setMessage] = useState(null);
    const [copiedField, setCopiedField] = useState('');

    const fetchStatus = async () => {
        setLoading(true);
        try {
            const config = { headers: { Authorization: `Bearer ${user.token}` } };
            const [statusRes, profRes] = await Promise.all([
                axios.get(`${API_URL}/api/distributor-requests/my-status`, config),
                axios.get(`${API_URL}/api/auth/profile`, config)
            ]);
            setRequest(statusRes.data?.request || null);
            setProfile(profRes.data);
            setEmail(profRes.data?.email || user?.email || '');
            setMobile(profRes.data?.mobile || '');
        } catch (err) {
            console.error('Failed to fetch distributor status:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (user?.token) fetchStatus();
    }, [user?.token]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setMessage(null);
        setSubmitting(true);
        try {
            const config = { headers: { Authorization: `Bearer ${user.token}` } };
            const { data } = await axios.post(`${API_URL}/api/distributor-requests/apply`, {
                email,
                mobile,
                note
            }, config);
            setRequest(data.request);
            setMessage({ type: 'success', text: data.message });
            setNote('');
        } catch (err) {
            setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to submit request' });
        } finally {
            setSubmitting(false);
        }
    };

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopiedField(key);
        setTimeout(() => setCopiedField(''), 2000);
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[350px]">
                <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary"></div>
            </div>
        );
    }

    if (user?.role === 'distributer') {
        return (
            <div className="glass-card p-8 max-w-2xl mx-auto text-center space-y-4">
                <CheckCircle2 size={48} className="text-success mx-auto" />
                <h2 className="text-2xl font-bold text-white font-cormorant">You are already a Distributor</h2>
                <p className="text-sm text-gray-400">Your Distributor ID is <span className="text-primary-light font-mono font-bold">{user.referralCode}</span>.</p>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-3xl mx-auto space-y-6 pb-10"
        >
            <div className="glass-card p-6 md:p-8 bg-gradient-to-br from-card to-primary/10 border-primary/20">
                <div className="flex items-center gap-4">
                    <div className="p-3.5 rounded-2xl bg-primary/20 text-primary-light border border-primary/30">
                        <UserPlus size={28} />
                    </div>
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold font-cormorant text-white">Become a WOMUP Distributor</h1>
                        <p className="text-xs md:text-sm text-gray-400 mt-1">
                            Apply for Distributor access to refer members, build your 10-level network, and earn Referral &amp; Level incomes.
                        </p>
                    </div>
                </div>
            </div>

            {message && (
                <div className={`p-4 rounded-xl border text-sm flex items-center gap-2 ${
                    message.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-400'
                }`}>
                    <AlertCircle size={18} />
                    <span>{message.text}</span>
                </div>
            )}

            {/* Approved State: Display Distributor Login Credentials */}
            {request?.status === 'approved' && (
                <div className="glass-card p-6 md:p-8 border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-card space-y-6">
                    <div className="flex items-center gap-3">
                        <div className="p-3 rounded-full bg-emerald-500/20 text-emerald-400">
                            <CheckCircle2 size={28} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-white">Distributor Account Approved!</h2>
                            <p className="text-xs text-gray-400">
                                Approved on {new Date(request.approvedAt || request.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </p>
                        </div>
                    </div>

                    <div className="bg-black/40 border border-white/10 rounded-2xl p-5 space-y-4">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary-light">
                            <Key size={14} />
                            <span>Your Distributor Login Credentials</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between">
                                <div>
                                    <p className="text-[10px] uppercase text-gray-400 font-bold">Distributor ID</p>
                                    <p className="text-lg font-mono font-bold text-white mt-0.5">{request.distributorCode}</p>
                                </div>
                                <button
                                    onClick={() => copyText(request.distributorCode, 'id')}
                                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-primary-light"
                                    title="Copy Distributor ID"
                                >
                                    {copiedField === 'id' ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
                                </button>
                            </div>

                            <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between">
                                <div>
                                    <p className="text-[10px] uppercase text-gray-400 font-bold">Password</p>
                                    <p className="text-lg font-mono font-bold text-yellow-400 mt-0.5">{request.distributorPassword}</p>
                                </div>
                                <button
                                    onClick={() => copyText(request.distributorPassword, 'pwd')}
                                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-primary-light"
                                    title="Copy Password"
                                >
                                    {copiedField === 'pwd' ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
                                </button>
                            </div>
                        </div>

                        <p className="text-xs text-gray-400">
                            Use the Distributor ID &amp; Password above to log in to the Distributor Portal (your existing Customer/Investor account <span className="font-mono text-white">{profile?.userId}</span> remains active).
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-3">
                        <Link
                            to="/distributer/login"
                            className="inline-flex items-center gap-2 px-6 py-3 bg-primary-gradient text-white font-bold rounded-xl text-sm shadow-lg shadow-primary/20 hover:opacity-95 transition-all"
                        >
                            <span>Go to Distributor Login</span>
                            <ArrowRight size={16} />
                        </Link>
                    </div>
                </div>
            )}

            {/* Pending State */}
            {request?.status === 'pending' && (
                <div className="glass-card p-6 md:p-8 border-yellow-500/30 bg-yellow-500/5 space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="p-3 rounded-full bg-yellow-500/20 text-yellow-400">
                            <Clock size={26} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-white">Request Pending Admin Approval</h2>
                            <p className="text-xs text-gray-400">
                                Submitted on {new Date(request.createdAt).toLocaleString('en-IN')}
                            </p>
                        </div>
                    </div>
                    <p className="text-sm text-gray-300">
                        Your request to become a WOMUP Distributor has been sent to Admin. Once approved, your **Distributor Login ID (`DSBxxxx`) and Password** will appear right here on this page.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white/5 p-4 rounded-xl border border-white/10">
                        <div><span className="text-gray-400">Name:</span> <span className="text-white font-bold">{request.name}</span></div>
                        <div><span className="text-gray-400">Mobile:</span> <span className="text-white font-bold">{request.mobile}</span></div>
                        <div><span className="text-gray-400">Email:</span> <span className="text-white font-bold">{request.email}</span></div>
                        <div><span className="text-gray-400">User ID:</span> <span className="text-primary-light font-mono font-bold">{profile?.userId}</span></div>
                    </div>
                </div>
            )}

            {/* Rejected Banner + Re-apply Form */}
            {request?.status === 'rejected' && (
                <div className="glass-card p-5 border-red-500/30 bg-red-500/10 flex items-start gap-3">
                    <XCircle size={22} className="text-red-400 shrink-0 mt-0.5" />
                    <div>
                        <h3 className="text-sm font-bold text-white">Previous Request Rejected</h3>
                        {request.rejectReason && (
                            <p className="text-xs text-red-300 mt-1">Reason: {request.rejectReason}</p>
                        )}
                        <p className="text-xs text-gray-400 mt-1">You can update your details below and submit a new request.</p>
                    </div>
                </div>
            )}

            {/* Application Form (shown if no request or previously rejected) */}
            {(!request || request.status === 'rejected') && (
                <form onSubmit={handleSubmit} className="glass-card p-6 md:p-8 space-y-5">
                    <div className="flex items-center gap-2 text-sm font-bold text-white border-b border-white/10 pb-3">
                        <ShieldCheck size={18} className="text-primary-light" />
                        <span>Distributor Application Form</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-400 mb-1.5">Applicant Name</label>
                            <input
                                type="text"
                                readOnly
                                value={profile?.name || user?.name || ''}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm text-gray-300 outline-none cursor-not-allowed"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-400 mb-1.5">Current User ID</label>
                            <input
                                type="text"
                                readOnly
                                value={profile?.userId || user?.userId || user?.referralCode || ''}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm font-mono text-primary-light outline-none cursor-not-allowed"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-400 mb-1.5">Contact Mobile</label>
                            <input
                                type="text"
                                required
                                value={mobile}
                                onChange={(e) => setMobile(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm text-white outline-none focus:border-primary"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-400 mb-1.5">Email (Optional Alternate)</label>
                            <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm text-white outline-none focus:border-primary"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold uppercase text-gray-400 mb-1.5">Message / Note for Admin (Optional)</label>
                        <textarea
                            rows="3"
                            placeholder="Write any note or reason for becoming a distributor..."
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm text-white outline-none focus:border-primary"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-3.5 bg-primary-gradient hover:opacity-95 text-white font-bold rounded-xl text-sm shadow-lg shadow-primary/20 transition-all disabled:opacity-50"
                    >
                        {submitting ? 'Submitting Request...' : 'Submit Become Distributor Request'}
                    </button>
                </form>
            )}
        </motion.div>
    );
};

export default BecomeDistributor;
