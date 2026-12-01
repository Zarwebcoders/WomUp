import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import API_URL from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import {
    UserPlus, Search, Check, X, Clock, CheckCircle2, XCircle, Copy, Package as PackageIcon
} from 'lucide-react';

const AdminDistributorRequests = () => {
    const { user } = useAuth();
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('pending');
    const [processingId, setProcessingId] = useState(null);
    const [bannerMsg, setBannerMsg] = useState(null);
    const [copiedId, setCopiedId] = useState('');

    const [rejectModal, setRejectModal] = useState({ open: false, id: null, name: '', reason: '' });

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchTerm), 400);
        return () => clearTimeout(t);
    }, [searchTerm]);

    const fetchRequests = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (statusFilter !== 'all') params.set('status', statusFilter);
            if (debouncedSearch) params.set('search', debouncedSearch);

            const { data } = await axios.get(`${API_URL}/api/distributor-requests/admin?${params}`, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            setRequests(data);
        } catch (err) {
            console.error('Error loading distributor requests:', err);
        } finally {
            setLoading(false);
        }
    }, [user.token, statusFilter, debouncedSearch]);

    useEffect(() => { fetchRequests(); }, [fetchRequests]);

    const handleApprove = async (reqItem) => {
        if (!window.confirm(`Approve Distributor request for ${reqItem.name} (${reqItem.userId?.userId || ''})? This will generate a new Distributor ID & Password.`)) return;
        setProcessingId(reqItem._id);
        setBannerMsg(null);
        try {
            const { data } = await axios.put(`${API_URL}/api/distributor-requests/admin/${reqItem._id}`, {
                status: 'approved'
            }, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            setBannerMsg({
                type: 'success',
                text: `Approved! Distributor ID: ${data.request.distributorCode} | Password: ${data.request.distributorPassword}`
            });
            fetchRequests();
        } catch (err) {
            setBannerMsg({ type: 'error', text: err.response?.data?.message || 'Approval failed' });
        } finally {
            setProcessingId(null);
        }
    };

    const handleRejectSubmit = async (e) => {
        e.preventDefault();
        setProcessingId(rejectModal.id);
        setBannerMsg(null);
        try {
            await axios.put(`${API_URL}/api/distributor-requests/admin/${rejectModal.id}`, {
                status: 'rejected',
                rejectReason: rejectModal.reason
            }, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            setRejectModal({ open: false, id: null, name: '', reason: '' });
            setBannerMsg({ type: 'success', text: 'Distributor request rejected.' });
            fetchRequests();
        } catch (err) {
            setBannerMsg({ type: 'error', text: err.response?.data?.message || 'Rejection failed' });
        } finally {
            setProcessingId(null);
        }
    };

    const copyCreds = (r) => {
        navigator.clipboard.writeText(`Distributor ID: ${r.distributorCode}\nPassword: ${r.distributorPassword}`);
        setCopiedId(r._id);
        setTimeout(() => setCopiedId(''), 2000);
    };

    return (
        <div className="space-y-6 pb-10">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold font-cormorant text-white flex items-center gap-2">
                        <UserPlus size={24} className="text-primary-light" />
                        <span>Become Distributor Requests</span>
                    </h1>
                    <p className="text-xs text-gray-400 mt-0.5">
                        Approve user requests to generate their Distributor Login ID (`DSBxxxx`) and Password.
                    </p>
                </div>
            </div>

            {bannerMsg && (
                <div className={`p-4 rounded-xl border text-sm font-medium ${
                    bannerMsg.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-400'
                }`}>
                    {bannerMsg.text}
                </div>
            )}

            {/* Filters */}
            <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                        type="text"
                        placeholder="Search by name, WOM ID, DSB ID, email, mobile..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-9 pr-4 text-sm text-white outline-none focus:border-primary"
                    />
                </div>

                <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-1">
                    {['pending', 'approved', 'rejected', 'all'].map(st => (
                        <button
                            key={st}
                            onClick={() => setStatusFilter(st)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all ${
                                statusFilter === st
                                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                                    : 'text-gray-400 hover:text-white'
                            }`}
                        >
                            {st}
                        </button>
                    ))}
                </div>
            </div>

            {/* Table */}
            <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-white/5 border-b border-white/10 text-xs font-bold uppercase text-gray-400">
                                <th className="px-5 py-4">Applicant</th>
                                <th className="px-5 py-4">Contact</th>
                                <th className="px-5 py-4">Current Package</th>
                                <th className="px-5 py-4">Note / Date</th>
                                <th className="px-5 py-4">Distributor Credentials</th>
                                <th className="px-5 py-4 text-center">Status</th>
                                <th className="px-5 py-4 text-center">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-sm">
                            {loading ? (
                                <tr><td colSpan="7" className="px-6 py-16 text-center text-gray-500">Loading requests...</td></tr>
                            ) : requests.length > 0 ? requests.map(r => (
                                <tr key={r._id} className="hover:bg-white/[0.02]">
                                    <td className="px-5 py-4">
                                        <div className="flex flex-col">
                                            <span className="text-white font-semibold">{r.name}</span>
                                            <span className="text-primary-light font-mono text-xs font-bold">
                                                {r.userId?.userId || r.userId?.referralCode || '—'}
                                            </span>
                                            {r.userId?.referredBy && (
                                                <span className="text-[10px] text-gray-500">Sponsor: {r.userId.referredBy}</span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-5 py-4 text-xs">
                                        <p className="text-gray-300">{r.email}</p>
                                        <p className="text-gray-500">{r.mobile}</p>
                                    </td>
                                    <td className="px-5 py-4 text-xs">
                                        {r.userId?.packageId ? (
                                            <div className="flex items-center gap-1.5 text-white">
                                                <PackageIcon size={14} className="text-primary shrink-0" />
                                                <span>
                                                    {r.userId.packageId.packageName}
                                                    {(r.userId.packageQuantity || 1) > 1 && ` (x${r.userId.packageQuantity})`}
                                                </span>
                                            </div>
                                        ) : (
                                            <span className="text-gray-500 italic">No Package</span>
                                        )}
                                    </td>
                                    <td className="px-5 py-4 text-xs">
                                        <p className="text-gray-300 max-w-[200px] truncate" title={r.note}>{r.note || '—'}</p>
                                        <p className="text-[10px] text-gray-500 mt-0.5">{new Date(r.createdAt).toLocaleString('en-IN')}</p>
                                    </td>
                                    <td className="px-5 py-4 text-xs">
                                        {r.status === 'approved' && r.distributorCode ? (
                                            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-2 w-fit">
                                                <div>
                                                    <p className="font-mono font-bold text-emerald-400">{r.distributorCode}</p>
                                                    <p className="font-mono text-[11px] text-yellow-400">{r.distributorPassword}</p>
                                                </div>
                                                <button
                                                    onClick={() => copyCreds(r)}
                                                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300"
                                                    title="Copy ID & Password"
                                                >
                                                    {copiedId === r._id ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                                                </button>
                                            </div>
                                        ) : r.status === 'rejected' && r.rejectReason ? (
                                            <span className="text-red-400 text-[11px]">{r.rejectReason}</span>
                                        ) : (
                                            <span className="text-gray-600">—</span>
                                        )}
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                                            r.status === 'approved' ? 'bg-emerald-500/10 text-emerald-400' :
                                            r.status === 'rejected' ? 'bg-red-500/10 text-red-400' :
                                            'bg-yellow-500/10 text-yellow-400'
                                        }`}>
                                            {r.status === 'approved' ? <CheckCircle2 size={11} /> : r.status === 'rejected' ? <XCircle size={11} /> : <Clock size={11} />}
                                            <span>{r.status}</span>
                                        </span>
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        {r.status === 'pending' ? (
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => handleApprove(r)}
                                                    disabled={processingId === r._id}
                                                    className="p-2 bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-400 rounded-lg transition-all disabled:opacity-50"
                                                    title="Approve & Generate Distributor ID"
                                                >
                                                    <Check size={16} />
                                                </button>
                                                <button
                                                    onClick={() => setRejectModal({ open: true, id: r._id, name: r.name, reason: '' })}
                                                    disabled={processingId === r._id}
                                                    className="p-2 bg-red-500/15 hover:bg-red-500/30 text-red-400 rounded-lg transition-all disabled:opacity-50"
                                                    title="Reject"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </div>
                                        ) : (
                                            <span className="text-xs text-gray-500 italic">Processed</span>
                                        )}
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan="7" className="px-6 py-16 text-center text-gray-500">No distributor requests found.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Reject Reason Modal */}
            {rejectModal.open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <form onSubmit={handleRejectSubmit} className="glass-card p-6 max-w-md w-full space-y-4 border border-white/10">
                        <h3 className="text-lg font-bold text-white">Reject Distributor Request</h3>
                        <p className="text-xs text-gray-400">Reject request from <span className="text-white font-bold">{rejectModal.name}</span></p>
                        <textarea
                            rows="3"
                            placeholder="Optional rejection reason..."
                            value={rejectModal.reason}
                            onChange={e => setRejectModal(prev => ({ ...prev, reason: e.target.value }))}
                            className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-xs text-white outline-none focus:border-primary"
                        />
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => setRejectModal({ open: false, id: null, name: '', reason: '' })}
                                className="flex-1 py-2.5 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-gray-300"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={processingId === rejectModal.id}
                                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 rounded-xl text-xs font-bold text-white"
                            >
                                Confirm Reject
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default AdminDistributorRequests;
