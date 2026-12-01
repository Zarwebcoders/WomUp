import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import API_URL from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import {
    Search, Download, TrendingUp, Layers, Filter,
    CheckCircle2, EyeOff, Eye, ArrowUpDown
} from 'lucide-react';

const TYPE_CONFIG = {
    all:      { label: 'All Income',      color: 'text-white',        bg: 'bg-white/10',        border: 'border-white/20'        },
    referral: { label: 'Referral Income', color: 'text-yellow-400',   bg: 'bg-yellow-500/10',   border: 'border-yellow-500/20'   },
    level:    { label: 'Level Income',    color: 'text-blue-400',     bg: 'bg-blue-500/10',     border: 'border-blue-500/20'     },
    roi:      { label: 'ROI Income',      color: 'text-emerald-400',  bg: 'bg-emerald-500/10',  border: 'border-emerald-500/20'  },
};

const TypeBadge = ({ type }) => {
    const cfg = TYPE_CONFIG[type] || TYPE_CONFIG.all;
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
            {type}
        </span>
    );
};

const formatRupees = (val) => {
    const num = Number(val) || 0;
    return num.toLocaleString('en-IN', { maximumFractionDigits: 4 });
};

const AdminIncomeHistory = ({ defaultType = 'all' }) => {
    const { user } = useAuth();
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [bulkLoading, setBulkLoading] = useState(false);

    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState(defaultType);
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'off' | 'on'
    const [levelFilter, setLevelFilter] = useState('all');   // 'all' | '1'..'10'
    const [roiMonthFilter, setRoiMonthFilter] = useState('all'); // 'all' | '3'..'8'
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [sortBy, setSortBy] = useState('newest');

    // Selection for bulk ON/OFF actions
    const [selectedIds, setSelectedIds] = useState([]);

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 50;

    // Sync defaultType when navigating between /admin/income-history and /admin/level-income-history
    useEffect(() => {
        setTypeFilter(defaultType);
        setCurrentPage(1);
        setSelectedIds([]);
    }, [defaultType]);

    // Debounce search
    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(searchTerm); setCurrentPage(1); }, 500);
        return () => clearTimeout(t);
    }, [searchTerm]);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (typeFilter !== 'all') params.set('type', typeFilter);
            if (statusFilter !== 'all') params.set('status', statusFilter);
            if (levelFilter !== 'all') params.set('level', levelFilter);
            if (roiMonthFilter !== 'all') params.set('roiMonth', roiMonthFilter);
            if (minAmount !== '') params.set('minAmount', minAmount);
            if (maxAmount !== '') params.set('maxAmount', maxAmount);
            if (debouncedSearch) params.set('search', debouncedSearch);
            if (startDate) params.set('startDate', startDate);
            if (endDate) params.set('endDate', endDate);
            if (sortBy !== 'newest') params.set('sort', sortBy);

            const { data } = await axios.get(`${API_URL}/api/income/admin/all?${params}`, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            setLogs(data);
            setSelectedIds([]);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    }, [user.token, typeFilter, statusFilter, levelFilter, roiMonthFilter, minAmount, maxAmount, debouncedSearch, startDate, endDate, sortBy]);

    useEffect(() => { fetchLogs(); }, [fetchLogs]);

    const toggleVisibility = async (id) => {
        try {
            const res = await axios.patch(`${API_URL}/api/income/admin/toggle-visibility/${id}`, {}, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            setLogs(prev => prev.map(l => l._id === id ? { ...l, showToUser: res.data.income.showToUser } : l));
        } catch (err) {
            console.error(err);
            alert(err.response?.data?.message || 'Error toggling visibility');
        }
    };

    const handleBulkVisibility = async (targetShow, targetIds = selectedIds) => {
        if (!targetIds.length) return;
        setBulkLoading(true);
        try {
            await axios.patch(`${API_URL}/api/income/admin/bulk-visibility`, {
                ids: targetIds,
                showToUser: targetShow
            }, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            const idSet = new Set(targetIds);
            setLogs(prev => prev.map(l => idSet.has(l._id) ? { ...l, showToUser: targetShow } : l));
            setSelectedIds([]);
        } catch (err) {
            console.error(err);
            alert(err.response?.data?.message || 'Error updating bulk visibility');
        } finally {
            setBulkLoading(false);
        }
    };

    // Reset page when filters change
    useEffect(() => { setCurrentPage(1); }, [typeFilter, statusFilter, levelFilter, roiMonthFilter, minAmount, maxAmount, startDate, endDate, sortBy]);

    // Summary stats
    const totalAmount = logs.reduce((s, l) => s + l.amount, 0);
    const approvedLogs = logs.filter(l => l.showToUser !== false);
    const hiddenLogs = logs.filter(l => l.showToUser === false);
    const approvedTotal = approvedLogs.reduce((s, l) => s + l.amount, 0);
    const hiddenTotal = hiddenLogs.reduce((s, l) => s + l.amount, 0);
    const levelTotal = logs.filter(l => l.incomeType === 'level').reduce((s, l) => s + l.amount, 0);

    // Pagination
    const totalPages = Math.ceil(logs.length / ITEMS_PER_PAGE);
    const paginated = logs.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    const pageIds = paginated.map(l => l._id);
    const allPageSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.includes(id));

    const toggleSelectAllOnPage = () => {
        if (allPageSelected) {
            setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
        }
    };

    const toggleSelectRow = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const hasActiveFilters = Boolean(
        startDate || endDate || debouncedSearch || statusFilter !== 'all' ||
        levelFilter !== 'all' || roiMonthFilter !== 'all' ||
        minAmount !== '' || maxAmount !== '' || sortBy !== 'newest' ||
        (defaultType === 'all' && typeFilter !== 'all')
    );

    const clearAllFilters = () => {
        setStartDate('');
        setEndDate('');
        setTypeFilter(defaultType);
        setStatusFilter('all');
        setLevelFilter('all');
        setRoiMonthFilter('all');
        setMinAmount('');
        setMaxAmount('');
        setSearchTerm('');
        setSortBy('newest');
    };

    // CSV export
    const exportCSV = () => {
        const headers = ['Date', 'Recipient Name', 'Recipient ID', 'Income Type', 'Amount (₹)', 'From User', 'From ID', 'Level', 'ROI Month', 'Status'];
        const rows = logs.map(l => [
            new Date(l.createdAt).toLocaleString('en-IN'),
            l.userId?.name || '-',
            l.userId?.userId || l.userId?.referralCode || '-',
            l.incomeType,
            l.amount,
            l.fromUser?.name || '-',
            l.fromUser?.userId || l.fromUser?.referralCode || '-',
            l.level || '-',
            l.roiMonth ? `M${l.roiMonth}` : '-',
            l.showToUser === false ? 'OFF (Pending)' : 'ON (Approved)'
        ]);
        const csv = "data:text/csv;charset=utf-8," +
            [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = encodeURI(csv);
        a.download = `${typeFilter}_income_history_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
    };

    const pageNums = () => {
        if (totalPages <= 7) return [...Array(totalPages)].map((_, i) => i + 1);
        if (currentPage <= 4) return [1, 2, 3, 4, 5, '...', totalPages];
        if (currentPage >= totalPages - 3) return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
    };

    return (
        <div className="space-y-6 pb-10">
            {/* Page Title Banner */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold font-cormorant text-white">
                        {typeFilter === 'level' ? 'Level Income History & Approval Control' : 'Admin Income History'}
                    </h1>
                    <p className="text-xs text-gray-400 mt-0.5">
                        Level incomes default to <span className="text-amber-400 font-semibold">OFF</span> until Admin turns them <span className="text-emerald-400 font-semibold">ON (Approved)</span>.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {hiddenLogs.length > 0 && (
                        <button
                            onClick={() => handleBulkVisibility(true, hiddenLogs.map(l => l._id))}
                            disabled={bulkLoading}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold rounded-xl transition-all disabled:opacity-50"
                        >
                            <Eye size={14} /> Turn ON All Filtered Pending ({hiddenLogs.length})
                        </button>
                    )}
                    <button
                        onClick={exportCSV}
                        className="flex items-center gap-1.5 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-emerald-400 text-xs font-bold rounded-xl transition-all"
                    >
                        <Download size={14} /> Export CSV
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="glass-card p-5 flex items-center space-x-4 shadow-lg">
                    <div className="p-3 rounded-xl bg-white/5 text-white"><TrendingUp size={20} /></div>
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">Total Filtered ({logs.length})</p>
                        <p className="text-lg font-bold font-space text-white">₹{formatRupees(totalAmount)}</p>
                    </div>
                </div>
                <div className="glass-card p-5 flex items-center space-x-4 shadow-lg border-emerald-500/20">
                    <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-400"><CheckCircle2 size={20} /></div>
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">ON / Approved ({approvedLogs.length})</p>
                        <p className="text-lg font-bold font-space text-emerald-400">₹{formatRupees(approvedTotal)}</p>
                    </div>
                </div>
                <div className="glass-card p-5 flex items-center space-x-4 shadow-lg border-amber-500/20">
                    <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400"><EyeOff size={20} /></div>
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">OFF / Pending ({hiddenLogs.length})</p>
                        <p className="text-lg font-bold font-space text-amber-400">₹{formatRupees(hiddenTotal)}</p>
                    </div>
                </div>
                <div className="glass-card p-5 flex items-center space-x-4 shadow-lg border-blue-500/20">
                    <div className="p-3 rounded-xl bg-blue-500/10 text-blue-400"><Layers size={20} /></div>
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">Level Income Total</p>
                        <p className="text-lg font-bold font-space text-blue-400">₹{formatRupees(levelTotal)}</p>
                    </div>
                </div>
            </div>

            {/* Full Filter Controls */}
            <div className="glass-card p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                    {/* Search */}
                    <div className="relative flex-1 min-w-[240px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            type="text"
                            placeholder="Search recipient / from user (name, email, WOM/DSB ID, amount)..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-9 pr-4 text-sm text-white outline-none focus:border-primary transition-all"
                        />
                    </div>

                    {/* Type Filter Tabs */}
                    <div className="flex flex-wrap items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-0.5">
                        {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                            <button
                                key={key}
                                onClick={() => setTypeFilter(key)}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all ${
                                    typeFilter === key
                                        ? 'bg-primary text-white shadow-lg shadow-primary/20'
                                        : 'text-gray-400 hover:text-white'
                                }`}
                            >
                                {cfg.label}
                            </button>
                        ))}
                    </div>

                    {/* Visibility Status Filter */}
                    <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-0.5">
                        {[
                            { key: 'all', label: 'All Status' },
                            { key: 'off', label: 'OFF (Pending)' },
                            { key: 'on',  label: 'ON (Approved)' }
                        ].map(item => (
                            <button
                                key={item.key}
                                onClick={() => setStatusFilter(item.key)}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all ${
                                    statusFilter === item.key
                                        ? item.key === 'off'
                                            ? 'bg-amber-500 text-black'
                                            : item.key === 'on'
                                                ? 'bg-emerald-500 text-black'
                                                : 'bg-white/20 text-white'
                                        : 'text-gray-400 hover:text-white'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Secondary Filters Row: Level, ROI Month, Amount Min/Max, Date Range, Sort */}
                <div className="flex flex-wrap items-center gap-3">
                    <Filter size={14} className="text-gray-400 shrink-0" />

                    {/* Level Filter */}
                    <div className="flex items-center gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Level</label>
                        <select
                            value={levelFilter}
                            onChange={e => setLevelFilter(e.target.value)}
                            className="bg-[#161326] border border-white/10 rounded-xl py-2 px-3 text-xs text-white outline-none focus:border-primary"
                        >
                            <option value="all">All Levels</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(lvl => (
                                <option key={lvl} value={String(lvl)}>Level {lvl}</option>
                            ))}
                        </select>
                    </div>

                    {/* ROI Month Filter */}
                    <div className="flex items-center gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Month</label>
                        <select
                            value={roiMonthFilter}
                            onChange={e => setRoiMonthFilter(e.target.value)}
                            className="bg-[#161326] border border-white/10 rounded-xl py-2 px-3 text-xs text-white outline-none focus:border-primary"
                        >
                            <option value="all">All Months</option>
                            {[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => (
                                <option key={m} value={String(m)}>Month {m}</option>
                            ))}
                        </select>
                    </div>

                    {/* Amount Range */}
                    <div className="flex items-center gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">₹ Min</label>
                        <input
                            type="number"
                            placeholder="0"
                            value={minAmount}
                            onChange={e => setMinAmount(e.target.value)}
                            className="w-20 bg-white/5 border border-white/10 rounded-xl py-2 px-2.5 text-xs text-white outline-none focus:border-primary"
                        />
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Max</label>
                        <input
                            type="number"
                            placeholder="Any"
                            value={maxAmount}
                            onChange={e => setMaxAmount(e.target.value)}
                            className="w-20 bg-white/5 border border-white/10 rounded-xl py-2 px-2.5 text-xs text-white outline-none focus:border-primary"
                        />
                    </div>

                    {/* Date Range */}
                    <div className="flex items-center gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">From</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={e => setStartDate(e.target.value)}
                            className="bg-white/5 border border-white/10 rounded-xl py-2 px-2.5 text-xs text-white outline-none focus:border-primary"
                        />
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">To</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={e => setEndDate(e.target.value)}
                            className="bg-white/5 border border-white/10 rounded-xl py-2 px-2.5 text-xs text-white outline-none focus:border-primary"
                        />
                    </div>

                    {/* Sort */}
                    <div className="flex items-center gap-1.5">
                        <ArrowUpDown size={13} className="text-gray-400" />
                        <select
                            value={sortBy}
                            onChange={e => setSortBy(e.target.value)}
                            className="bg-[#161326] border border-white/10 rounded-xl py-2 px-3 text-xs text-white outline-none focus:border-primary"
                        >
                            <option value="newest">Newest First</option>
                            <option value="oldest">Oldest First</option>
                            <option value="amount_desc">Highest Amount</option>
                            <option value="amount_asc">Lowest Amount</option>
                            <option value="level_asc">Level (L1 → L10)</option>
                        </select>
                    </div>

                    {hasActiveFilters && (
                        <button
                            onClick={clearAllFilters}
                            className="text-[10px] font-bold text-red-400 hover:text-red-300 transition-colors underline"
                        >
                            Clear Filters
                        </button>
                    )}

                    <span className="ml-auto text-[10px] text-gray-400 font-bold">
                        {loading ? 'Loading...' : `${logs.length} record${logs.length !== 1 ? 's' : ''} found`}
                    </span>
                </div>

                {/* Bulk Selection Action Bar */}
                {selectedIds.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-primary/10 border border-primary/30 rounded-xl px-4 py-2.5">
                        <div className="flex items-center gap-3 text-xs text-white font-medium">
                            <span><b>{selectedIds.length}</b> selected</span>
                            {selectedIds.length < logs.length && (
                                <button
                                    onClick={() => setSelectedIds(logs.map(l => l._id))}
                                    className="text-primary-light underline text-[11px] font-bold"
                                >
                                    Select all {logs.length} filtered
                                </button>
                            )}
                            <button
                                onClick={() => setSelectedIds([])}
                                className="text-gray-400 hover:text-white text-[11px]"
                            >
                                Deselect
                            </button>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => handleBulkVisibility(true)}
                                disabled={bulkLoading}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-black text-xs font-bold rounded-lg transition-all disabled:opacity-50"
                            >
                                <Eye size={13} /> Turn ON (Approve)
                            </button>
                            <button
                                onClick={() => handleBulkVisibility(false)}
                                disabled={bulkLoading}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold rounded-lg transition-all disabled:opacity-50"
                            >
                                <EyeOff size={13} /> Turn OFF (Hide)
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Table */}
            <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-white/5 border-b border-white/10">
                                <th className="px-4 py-4 text-center">
                                    <input
                                        type="checkbox"
                                        checked={allPageSelected}
                                        onChange={toggleSelectAllOnPage}
                                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                                    />
                                </th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">#</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Date & Time</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Recipient</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Type</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Amount</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">From User</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400 text-center">Level / Month</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400 text-center">User Status</th>
                                <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400 text-center">OFF / ON</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {loading ? (
                                <tr>
                                    <td colSpan="10" className="px-8 py-20 text-center text-gray-500">
                                        <div className="flex flex-col items-center gap-3">
                                            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                                            <span>Loading income records...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : paginated.length > 0 ? paginated.map((log, idx) => {
                                const isOn = log.showToUser !== false;
                                const isSelected = selectedIds.includes(log._id);
                                return (
                                    <tr key={log._id} className={`hover:bg-white/[0.02] transition-colors ${isSelected ? 'bg-primary/5' : ''}`}>
                                        <td className="px-4 py-3.5 text-center">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleSelectRow(log._id)}
                                                className="w-4 h-4 accent-primary rounded cursor-pointer"
                                            />
                                        </td>
                                        <td className="px-4 py-3.5 text-[10px] text-gray-600 font-mono">
                                            {(currentPage - 1) * ITEMS_PER_PAGE + idx + 1}
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col">
                                                <span className="text-white text-xs">{new Date(log.createdAt).toLocaleDateString('en-IN')}</span>
                                                <span className="text-gray-500 text-[10px]">{new Date(log.createdAt).toLocaleTimeString('en-IN')}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col">
                                                <span className="text-white text-xs font-medium">{log.userId?.name || '—'}</span>
                                                <span className="text-primary-light text-[10px] font-bold uppercase">
                                                    {log.userId?.userId || log.userId?.referralCode || '—'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <TypeBadge type={log.incomeType} />
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <span className="text-emerald-400 font-bold font-space text-sm">
                                                ₹{formatRupees(log.amount)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            {log.fromUser ? (
                                                <div className="flex flex-col">
                                                    <span className="text-gray-300 text-xs">{log.fromUser.name}</span>
                                                    <span className="text-gray-500 text-[10px] uppercase">
                                                        {log.fromUser.userId || log.fromUser.referralCode}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-gray-600 text-xs">System</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            <div className="inline-flex items-center gap-1">
                                                {log.level ? (
                                                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-[10px] font-bold border border-blue-500/20">
                                                        L{log.level}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-600 text-xs">—</span>
                                                )}
                                                {log.roiMonth && (
                                                    <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 text-[10px] font-bold border border-purple-500/20">
                                                        M{log.roiMonth}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            {isOn ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase">
                                                    <CheckCircle2 size={11} /> Approved
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-bold uppercase">
                                                    <EyeOff size={11} /> Hidden (OFF)
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            <div className="inline-flex items-center gap-2">
                                                <span className={`text-[10px] font-bold uppercase ${isOn ? 'text-emerald-400' : 'text-amber-400'}`}>
                                                    {isOn ? 'ON' : 'OFF'}
                                                </span>
                                                <label className="relative inline-flex items-center cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={isOn}
                                                        onChange={() => toggleVisibility(log._id)}
                                                    />
                                                    <div className="w-10 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                                                </label>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            }) : (
                                <tr>
                                    <td colSpan="10" className="px-8 py-20 text-center text-gray-500">
                                        No income records found for the selected filters.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="p-4 border-t border-white/10 flex items-center justify-between flex-wrap gap-3">
                        <p className="text-[10px] text-gray-500">
                            Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, logs.length)} of {logs.length} records
                        </p>
                        <div className="flex items-center gap-1.5">
                            <button
                                onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[10px] text-gray-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                            >
                                Prev
                            </button>
                            {pageNums().map((n, i) =>
                                n === '...' ? (
                                    <span key={`ellipsis-${i}`} className="text-gray-600 text-xs px-1">…</span>
                                ) : (
                                    <button
                                        key={n}
                                        onClick={() => setCurrentPage(n)}
                                        className={`w-8 h-8 rounded-lg text-[10px] font-bold transition-all ${
                                            currentPage === n
                                                ? 'bg-primary text-white shadow-lg shadow-primary/20'
                                                : 'bg-white/5 border border-white/10 text-gray-400 hover:text-white'
                                        }`}
                                    >
                                        {n}
                                    </button>
                                )
                            )}
                            <button
                                onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                                disabled={currentPage === totalPages}
                                className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[10px] text-gray-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminIncomeHistory;
