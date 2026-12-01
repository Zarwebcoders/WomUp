import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../config/api';
import { motion } from 'framer-motion';
import { Package, Clock, CheckCircle, XCircle, Search, Calendar, CreditCard, FileText, Printer, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const PurchaseHistory = () => {
    const { user } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (user && user.role === 'distributer') {
            navigate('/dashboard', { replace: true });
        }
    }, [user, navigate]);

    const [requests, setRequests] = useState([]);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [invoiceReq, setInvoiceReq] = useState(null);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const config = {
                    headers: { Authorization: `Bearer ${user.token}` }
                };
                const [reqRes, profRes] = await Promise.all([
                    axios.get(`${API_URL}/api/packages/my-requests`, config),
                    axios.get(`${API_URL}/api/auth/profile`, config).catch(() => ({ data: null }))
                ]);
                setRequests(reqRes.data);
                setProfile(profRes.data);
                setLoading(false);
            } catch (err) {
                console.error(err);
                setLoading(false);
            }
        };
        fetchData();
    }, [user.token]);

    const filteredRequests = requests.filter(req =>
        req.packageId?.packageName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        req.transactionId?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const getStatusColor = (status) => {
        switch (status) {
            case 'approved': return 'bg-success/10 text-success border-success/20';
            case 'rejected': return 'bg-red-500/10 text-red-400 border-red-500/20';
            default: return 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20';
        }
    };

    const getStatusIcon = (status) => {
        switch (status) {
            case 'approved': return <CheckCircle size={14} />;
            case 'rejected': return <XCircle size={14} />;
            default: return <Clock size={14} />;
        }
    };

    const viewImage = async (requestId) => {
        if (!requestId) return;
        try {
            const config = {
                headers: { Authorization: `Bearer ${user.token}` }
            };
            const { data } = await axios.get(`${API_URL}/api/packages/my-requests/${requestId}/slip`, config);
            const slip = data.slip;
            if (!slip) {
                alert('No receipt found');
                return;
            }
            const imageUrl = slip.startsWith('data:') ? slip : `${API_URL}/${slip}`;
            const newWindow = window.open();
            newWindow.document.write(`
                <html>
                    <head><title>Receipt Preview</title></head>
                    <body style="margin:0; background: #000; display: flex; align-items: center; justify-content: center;">
                        <img src="${imageUrl}" style="max-width: 100%; max-height: 100vh;">
                    </body>
                </html>
            `);
        } catch (err) {
            console.error('Error fetching receipt', err);
            alert('Failed to load receipt');
        }
    };

    const handlePrintInvoice = (req) => {
        const invoiceNo = `INV-${req._id.slice(-8).toUpperCase()}`;
        const qty = req.quantity || 1;
        const unitPrice = req.packageId?.price || 0;
        const total = unitPrice * qty;
        const buyerName = profile?.name || user?.name || '';
        const buyerId = profile?.userId || profile?.referralCode || user?.userId || user?.referralCode || '';
        const buyerEmail = profile?.email || user?.email || '';
        const buyerMobile = profile?.mobile || 'N/A';
        const requestDate = new Date(req.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        const approvedDate = new Date(req.updatedAt || req.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

        const printWin = window.open('', '_blank', 'width=850,height=950');
        printWin.document.write(`
            <html>
                <head>
                    <title>Invoice ${invoiceNo} - WOMUP</title>
                    <style>
                        body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; margin: 0; padding: 36px; background: #fff; }
                        .box { max-width: 760px; margin: auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 32px; }
                        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #7A3FF2; padding-bottom: 20px; margin-bottom: 24px; }
                        .brand { font-size: 28px; font-weight: 800; color: #7A3FF2; letter-spacing: 1px; }
                        .sub { font-size: 12px; color: #6b7280; margin-top: 4px; }
                        .inv-meta { text-align: right; font-size: 13px; line-height: 1.6; }
                        .badge { display: inline-block; background: #dcfce7; color: #15803d; font-weight: 700; font-size: 11px; padding: 3px 10px; border-radius: 999px; text-transform: uppercase; }
                        .grid { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 28px; font-size: 13px; line-height: 1.6; }
                        .card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; flex: 1; }
                        .card h4 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.6px; }
                        table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
                        th { background: #f3f4f6; text-align: left; padding: 10px 12px; font-size: 11px; text-transform: uppercase; color: #4b5563; border-bottom: 1px solid #e5e7eb; }
                        td { padding: 12px; border-bottom: 1px solid #e5e7eb; }
                        .right { text-align: right; }
                        .total-row td { font-weight: 800; font-size: 16px; color: #111827; border-top: 2px solid #7A3FF2; background: #faf5ff; }
                        .footer { font-size: 11px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; padding-top: 16px; margin-top: 20px; }
                        @media print { body { padding: 0; } .box { border: none; } }
                    </style>
                </head>
                <body>
                    <div class="box">
                        <div class="header">
                            <div>
                                <div class="brand">WOMUP</div>
                                <div class="sub">Official Package Purchase Invoice</div>
                            </div>
                            <div class="inv-meta">
                                <div><strong>Invoice No:</strong> ${invoiceNo}</div>
                                <div><strong>Order Date:</strong> ${requestDate}</div>
                                <div><strong>Approved Date:</strong> ${approvedDate}</div>
                                <div style="margin-top:6px;"><span class="badge">PAID &amp; APPROVED</span></div>
                            </div>
                        </div>
                        <div class="grid">
                            <div class="card">
                                <h4>Billed To</h4>
                                <div><strong>${buyerName}</strong></div>
                                <div>User ID: <strong>${buyerId}</strong></div>
                                <div>Email: ${buyerEmail}</div>
                                <div>Mobile: ${buyerMobile}</div>
                            </div>
                            <div class="card">
                                <h4>Payment Information</h4>
                                <div>Transaction ID / UTR: <strong style="font-family:monospace;">${req.transactionId}</strong></div>
                                <div>Status: <strong>Verified &amp; Approved</strong></div>
                                <div>Currency: <strong>INR (₹)</strong></div>
                            </div>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Package Description</th>
                                    <th class="right">Unit Price</th>
                                    <th class="right">Qty</th>
                                    <th class="right">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td>1</td>
                                    <td><strong>${req.packageId?.packageName || 'Package'} Plan</strong></td>
                                    <td class="right">₹${unitPrice.toLocaleString('en-IN')}</td>
                                    <td class="right">${qty}</td>
                                    <td class="right">₹${total.toLocaleString('en-IN')}</td>
                                </tr>
                                <tr class="total-row">
                                    <td colspan="4" class="right">Total Paid Amount</td>
                                    <td class="right">₹${total.toLocaleString('en-IN')}</td>
                                </tr>
                            </tbody>
                        </table>
                        <div class="footer">
                            This is a computer-generated invoice issued by WOMUP and does not require a physical signature.
                        </div>
                    </div>
                    <script>window.onload = function() { window.print(); };</script>
                </body>
            </html>
        `);
        printWin.document.close();
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8 pb-10"
        >
            <div className="glass-card overflow-hidden">
                <div className="p-4 md:p-6 border-b border-white/5">
                    <div className="relative max-w-md">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                        <input
                            type="text"
                            placeholder="Search by package name or Transaction ID..."
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-12 pr-4 text-sm outline-none focus:border-primary transition-all"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                </div>

                <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full min-w-[750px]">
                        <thead>
                            <tr className="text-left text-gray-400 text-xs md:text-sm border-b border-white/5 uppercase tracking-wider">
                                <th className="px-6 py-4 font-medium">Package Details</th>
                                <th className="px-6 py-4 font-medium">Transaction Info</th>
                                <th className="px-6 py-4 font-medium">Date</th>
                                <th className="px-6 py-4 font-medium text-center">Status</th>
                                <th className="px-6 py-4 font-medium text-center">Invoice</th>
                            </tr>
                        </thead>
                        <tbody className="text-sm">
                            {loading ? (
                                <tr><td colSpan="5" className="px-8 py-10 text-center text-gray-500">Loading purchase history...</td></tr>
                            ) : filteredRequests.length > 0 ? filteredRequests.map((req) => (
                                <tr key={req._id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center space-x-3">
                                            <div className="p-2 bg-primary/10 rounded-lg">
                                                <Package size={20} className="text-primary" />
                                            </div>
                                            <div>
                                                <p className="font-bold text-white">{req.packageId?.packageName} Package (x{req.quantity || 1})</p>
                                                <p className="text-xs text-success font-space">₹{((req.packageId?.price || 0) * (req.quantity || 1)).toLocaleString('en-IN')}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="space-y-1">
                                            <div className="flex items-center space-x-2 text-gray-300">
                                                <CreditCard size={14} className="text-gray-500" />
                                                <span className="font-mono text-xs">{req.transactionId}</span>
                                            </div>
                                            <button
                                                onClick={() => viewImage(req._id)}
                                                className="text-[10px] text-primary hover:underline flex items-center space-x-1"
                                            >
                                                View Receipt
                                            </button>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col text-gray-400 text-xs">
                                            <div className="flex items-center space-x-1.5 text-white">
                                                <Calendar size={13} className="text-primary-light" />
                                                <span>{new Date(req.createdAt).toLocaleDateString('en-IN')}</span>
                                            </div>
                                            {req.status === 'approved' && req.updatedAt && (
                                                <span className="text-[10px] text-gray-500 mt-0.5">
                                                    Approved: {new Date(req.updatedAt).toLocaleDateString('en-IN')}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <span className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusColor(req.status)}`}>
                                            {getStatusIcon(req.status)}
                                            <span>{req.status}</span>
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        {req.status === 'approved' ? (
                                            <button
                                                onClick={() => setInvoiceReq(req)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/20 hover:bg-primary/40 border border-primary/40 text-primary-light hover:text-white text-xs font-bold transition-all"
                                            >
                                                <FileText size={13} /> View Invoice
                                            </button>
                                        ) : (
                                            <span className="text-gray-600 text-xs">—</span>
                                        )}
                                    </td>
                                </tr>
                            )) : (
                                <tr>
                                    <td colSpan="5" className="px-8 py-20 text-center">
                                        <div className="flex flex-col items-center justify-center space-y-4">
                                            <div className="p-4 bg-white/5 rounded-full">
                                                <Package size={40} className="text-gray-600" />
                                            </div>
                                            <div>
                                                <p className="text-white font-medium">No purchase history found</p>
                                                <p className="text-gray-500 text-sm">When you buy a package, your requests will appear here.</p>
                                            </div>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Approved Purchase Invoice Preview Modal */}
            {invoiceReq && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className="bg-white text-gray-800 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl">
                        {/* Modal Header Actions */}
                        <div className="bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <FileText size={18} className="text-primary-light" />
                                <span className="font-bold text-sm">Purchase Invoice — INV-{invoiceReq._id.slice(-8).toUpperCase()}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => handlePrintInvoice(invoiceReq)}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-lg text-xs font-bold transition-all"
                                >
                                    <Printer size={14} /> Print / Download PDF
                                </button>
                                <button
                                    onClick={() => setInvoiceReq(null)}
                                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </div>

                        {/* Invoice Body */}
                        <div className="p-6 md:p-8 space-y-6 max-h-[80vh] overflow-y-auto">
                            <div className="flex flex-wrap justify-between items-start gap-4 border-b-2 border-purple-600 pb-5">
                                <div>
                                    <h2 className="text-3xl font-extrabold text-purple-700 tracking-wide">WOMUP</h2>
                                    <p className="text-xs text-gray-500 mt-0.5">Official Package Purchase Invoice</p>
                                </div>
                                <div className="text-right text-xs space-y-1">
                                    <p><span className="font-semibold text-gray-500">Invoice No:</span> <span className="font-bold text-gray-900">INV-{invoiceReq._id.slice(-8).toUpperCase()}</span></p>
                                    <p><span className="font-semibold text-gray-500">Order Date:</span> {new Date(invoiceReq.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                                    <p><span className="font-semibold text-gray-500">Approved Date:</span> {new Date(invoiceReq.updatedAt || invoiceReq.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                                    <span className="inline-block bg-green-100 text-green-700 font-bold text-[10px] px-2.5 py-0.5 rounded-full uppercase">Paid &amp; Approved</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                                <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-1">
                                    <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider mb-1">Billed To</p>
                                    <p className="font-bold text-gray-900 text-sm">{profile?.name || user?.name}</p>
                                    <p>User ID: <span className="font-bold font-mono">{profile?.userId || profile?.referralCode || user?.userId || user?.referralCode}</span></p>
                                    <p>Email: {profile?.email || user?.email}</p>
                                    <p>Mobile: {profile?.mobile || 'N/A'}</p>
                                </div>
                                <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-1">
                                    <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider mb-1">Payment Details</p>
                                    <p>Transaction ID / UTR: <span className="font-mono font-bold text-gray-900">{invoiceReq.transactionId}</span></p>
                                    <p>Payment Status: <span className="font-bold text-green-700">Verified &amp; Approved</span></p>
                                    <p>Currency: <span className="font-bold">INR (₹)</span></p>
                                </div>
                            </div>

                            <div className="border border-gray-200 rounded-xl overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-gray-100 text-gray-600 uppercase text-[10px]">
                                        <tr>
                                            <th className="px-4 py-3 text-left">#</th>
                                            <th className="px-4 py-3 text-left">Package Description</th>
                                            <th className="px-4 py-3 text-right">Unit Price</th>
                                            <th className="px-4 py-3 text-right">Qty</th>
                                            <th className="px-4 py-3 text-right">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="border-t border-gray-200">
                                            <td className="px-4 py-3">1</td>
                                            <td className="px-4 py-3 font-bold text-gray-900">{invoiceReq.packageId?.packageName} Package</td>
                                            <td className="px-4 py-3 text-right">₹{(invoiceReq.packageId?.price || 0).toLocaleString('en-IN')}</td>
                                            <td className="px-4 py-3 text-right">{invoiceReq.quantity || 1}</td>
                                            <td className="px-4 py-3 text-right font-semibold">₹{((invoiceReq.packageId?.price || 0) * (invoiceReq.quantity || 1)).toLocaleString('en-IN')}</td>
                                        </tr>
                                        <tr className="border-t-2 border-purple-600 bg-purple-50 font-extrabold text-sm text-gray-900">
                                            <td colSpan="4" className="px-4 py-3 text-right">Total Paid Amount</td>
                                            <td className="px-4 py-3 text-right text-purple-700">
                                                ₹{((invoiceReq.packageId?.price || 0) * (invoiceReq.quantity || 1)).toLocaleString('en-IN')}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <p className="text-[11px] text-gray-400 text-center pt-2 border-t border-gray-200">
                                This is a computer-generated invoice issued by WOMUP and does not require a physical signature.
                            </p>
                        </div>
                    </div>
                </div>
            )}
        </motion.div>
    );
};

export default PurchaseHistory;
