import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import API_URL from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import {
    Search, Download, TrendingUp, Layers, Filter,
    CheckCircle2, EyeOff, Eye, ArrowUpDown, Users, X, List, UserCheck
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

    // View mode: 'grouped' (1 row per recipient user) | 'flat' (every transaction row)
    const [viewMode, setViewMode] = useState('grouped');

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState(defaultType);
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'off' | 'on'
    const [levelFilter, setLevelFilter] = useState('all');   // 'all' | '1'..'10'
    const [roiMonthFilter, setRoiMonthFilter] = useState('all'); // 'all' | '3'..'12'
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [sortBy, setSortBy] = useState('amount_desc');

    // Selection (holds log _ids in both grouped and flat views)
    const [selectedIds, setSelectedIds] = useState([]);

    // Modal state for clicking "View" on a recipient user
    const [activeUserId, setActiveUserId] = useState(null);
    const [modalTab, setModalTab] = useState('fromUser'); // 'fromUser' | 'entries'
    const [modalSearch, setModalSearch] = useState('');
    const [modalLevelFilter, setModalLevelFilter] = useState('all');
    const [modalStatusFilter, setModalStatusFilter] = useState('all');
    const [modalStartDate, setModalStartDate] = useState('');
    const [modalEndDate, setModalEndDate] = useState('');

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 50;

    // Sync defaultType when navigating between /admin/income-history and /admin/level-income-history
    useEffect(() => {
        setTypeFilter(defaultType);
        setCurrentPage(1);
        setSelectedIds([]);
        setActiveUserId(null);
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
    useEffect(() => { setCurrentPage(1); }, [viewMode, typeFilter, statusFilter, levelFilter, roiMonthFilter, minAmount, maxAmount, startDate, endDate, sortBy]);

    // Group all filtered logs by recipient user (1 row per user's overall income & team)
    const groupedUsers = useMemo(() => {
        const map = new Map();
        for (const l of logs) {
            const u = l.userId;
            if (!u?._id) continue;
            const uid = u._id;
            if (!map.has(uid)) {
                map.set(uid, {
                    recipientId: uid,
                    user: u,
                    entries: [],
                    totalAmount: 0,
                    approvedAmount: 0,
                    approvedCount: 0,
                    hiddenAmount: 0,
                    hiddenCount: 0,
                    referralAmount: 0,
                    levelAmount: 0,
                    roiAmount: 0,
                    maxLevel: 0,
                    levelsSet: new Set(),
                    fromUserSet: new Set(),
                    latestAt: l.createdAt,
                    oldestAt: l.createdAt,
                });
            }
            const g = map.get(uid);
            const amt = Number(l.amount) || 0;
            g.entries.push(l);
            g.totalAmount += amt;
            if (l.showToUser === false) {
                g.hiddenAmount += amt;
                g.hiddenCount += 1;
            } else {
                g.approvedAmount += amt;
                g.approvedCount += 1;
            }
            if (l.incomeType === 'referral') g.referralAmount += amt;
            else if (l.incomeType === 'level') g.levelAmount += amt;
            else if (l.incomeType === 'roi') g.roiAmount += amt;

            if (l.level) {
                g.levelsSet.add(l.level);
                if (l.level > g.maxLevel) g.maxLevel = l.level;
            }
            if (l.fromUser?._id) g.fromUserSet.add(l.fromUser._id);
            if (new Date(l.createdAt) > new Date(g.latestAt)) g.latestAt = l.createdAt;
            if (new Date(l.createdAt) < new Date(g.oldestAt)) g.oldestAt = l.createdAt;
        }

        const arr = Array.from(map.values()).map(g => ({
            ...g,
            levels: Array.from(g.levelsSet).sort((a, b) => a - b),
            uniqueFromUsers: g.fromUserSet.size,
            allIds: g.entries.map(e => e._id),
            hiddenIds: g.entries.filter(e => e.showToUser === false).map(e => e._id),
            approvedIds: g.entries.filter(e => e.showToUser !== false).map(e => e._id),
        }));

        if (sortBy === 'amount_desc') arr.sort((a, b) => b.totalAmount - a.totalAmount);
        else if (sortBy === 'amount_asc') arr.sort((a, b) => a.totalAmount - b.totalAmount);
        else if (sortBy === 'oldest') arr.sort((a, b) => new Date(a.oldestAt) - new Date(b.oldestAt));
        else if (sortBy === 'level_asc') arr.sort((a, b) => (b.maxLevel || 0) - (a.maxLevel || 0));
        else arr.sort((a, b) => new Date(b.latestAt) - new Date(a.latestAt));

        return arr;
    }, [logs, sortBy]);

    // Active modal user group
    const activeUserGroup = useMemo(() => {
        if (!activeUserId) return null;
        return groupedUsers.find(g => g.recipientId === activeUserId) || null;
    }, [groupedUsers, activeUserId]);

    // Summary stats across all filtered logs
    const totalAmount = logs.reduce((s, l) => s + l.amount, 0);
    const approvedLogs = logs.filter(l => l.showToUser !== false);
    const hiddenLogs = logs.filter(l => l.showToUser === false);
    const approvedTotal = approvedLogs.reduce((s, l) => s + l.amount, 0);
    const hiddenTotal = hiddenLogs.reduce((s, l) => s + l.amount, 0);
    const levelTotal = logs.filter(l => l.incomeType === 'level').reduce((s, l) => s + l.amount, 0);

    // Pagination for active viewMode
    const activeList = viewMode === 'grouped' ? groupedUsers : logs;
    const totalPages = Math.ceil(activeList.length / ITEMS_PER_PAGE);
    const paginated = activeList.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    const pageLogIds = useMemo(() => {
        if (viewMode === 'grouped') {
            return paginated.flatMap(g => g.allIds);
        }
        return paginated.map(l => l._id);
    }, [viewMode, paginated]);

    const allPageSelected = pageLogIds.length > 0 && pageLogIds.every(id => selectedIds.includes(id));

    const toggleSelectAllOnPage = () => {
        if (allPageSelected) {
            const removeSet = new Set(pageLogIds);
            setSelectedIds(prev => prev.filter(id => !removeSet.has(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...pageLogIds])));
        }
    };

    const toggleSelectGroup = (group) => {
        const allSelected = group.allIds.every(id => selectedIds.includes(id));
        if (allSelected) {
            const removeSet = new Set(group.allIds);
            setSelectedIds(prev => prev.filter(id => !removeSet.has(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...group.allIds])));
        }
    };

    const toggleSelectRow = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const openUserModal = (recipientId) => {
        setActiveUserId(recipientId);
        setModalTab('fromUser');
        setModalSearch('');
        setModalLevelFilter('all');
        setModalStatusFilter('all');
        setModalStartDate('');
        setModalEndDate('');
    };

    const hasActiveFilters = Boolean(
        startDate || endDate || debouncedSearch || statusFilter !== 'all' ||
        levelFilter !== 'all' || roiMonthFilter !== 'all' ||
        minAmount !== '' || maxAmount !== '' || sortBy !== 'amount_desc' ||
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
        setSortBy('amount_desc');
    };

    // CSV export
    const exportCSV = () => {
        if (viewMode === 'grouped') {
            const headers = ['Latest Income Date', 'Recipient Name', 'Recipient ID', 'Unlocked/Max Level', 'Downlines', 'Entries', 'Referral (₹)', 'Level (₹)', 'ROI (₹)', 'Overall Total (₹)', 'Approved ON (₹)', 'Pending OFF (₹)'];
            const rows = groupedUsers.map(g => [
                new Date(g.latestAt).toLocaleString('en-IN'),
                g.user?.name || '-',
                g.user?.userId || g.user?.referralCode || '-',
                g.maxLevel ? `L${g.maxLevel}` : '-',
                g.uniqueFromUsers,
                g.entries.length,
                g.referralAmount,
                g.levelAmount,
                g.roiAmount,
                g.totalAmount,
                g.approvedAmount,
                g.hiddenAmount
            ]);
            const csv = "data:text/csv;charset=utf-8," +
                [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
            const a = document.createElement('a');
            a.href = encodeURI(csv);
            a.download = `${typeFilter}_user_summary_${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            return;
        }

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

    // Modal filtered entries & from-user grouped breakdown
    const modalData = useMemo(() => {
        if (!activeUserGroup) return { filteredEntries: [], fromUserGroups: [], levelTotals: {}, dateScopedTotal: 0, filteredHiddenIds: [], filteredApprovedIds: [] };

        // Apply modal date-range filter first so level pills & counts match selected dates
        const startMs = modalStartDate ? new Date(`${modalStartDate}T00:00:00`).getTime() : null;
        const endMs = modalEndDate ? new Date(`${modalEndDate}T23:59:59.999`).getTime() : null;
        const dateScopedEntries = activeUserGroup.entries.filter(e => {
            const t = new Date(e.createdAt).getTime();
            if (startMs !== null && t < startMs) return false;
            if (endMs !== null && t > endMs) return false;
            return true;
        });

        // Level totals for clickable pills
        const levelTotals = {};
        let dateScopedTotal = 0;
        for (const e of dateScopedEntries) {
            const amt = Number(e.amount) || 0;
            dateScopedTotal += amt;
            const lvlKey = e.level ? `L${e.level}` : 'ROI';
            if (!levelTotals[lvlKey]) levelTotals[lvlKey] = { amount: 0, count: 0, offCount: 0, levelNum: e.level || 0 };
            levelTotals[lvlKey].amount += amt;
            levelTotals[lvlKey].count += 1;
            if (e.showToUser === false) levelTotals[lvlKey].offCount += 1;
        }

        const q = modalSearch.trim().toLowerCase();
        const filteredEntries = dateScopedEntries.filter(e => {
            if (modalLevelFilter !== 'all') {
                if (modalLevelFilter === '0') {
                    if (e.level) return false;
                } else if (String(e.level) !== modalLevelFilter) {
                    return false;
                }
            }
            if (modalStatusFilter === 'on' && e.showToUser === false) return false;
            if (modalStatusFilter === 'off' && e.showToUser !== false) return false;
            if (q) {
                const fn = (e.fromUser?.name || '').toLowerCase();
                const fid = (e.fromUser?.userId || e.fromUser?.referralCode || '').toLowerCase();
                const amtStr = String(e.amount);
                if (!fn.includes(q) && !fid.includes(q) && !amtStr.includes(q)) return false;
            }
            return true;
        });

        // Group filteredEntries by fromUser (plus incomeType) so admin sees exact total from each downline user
        const fMap = new Map();
        for (const e of filteredEntries) {
            const fid = e.fromUser?._id || 'system';
            const key = `${fid}_${e.level || 0}_${e.incomeType}`;
            if (!fMap.has(key)) {
                fMap.set(key, {
                    key,
                    fromUser: e.fromUser,
                    incomeType: e.incomeType,
                    level: e.level,
                    entries: [],
                    totalAmount: 0,
                    approvedCount: 0,
                    hiddenCount: 0,
                    latestAt: e.createdAt,
                    oldestAt: e.createdAt,
                });
            }
            const fg = fMap.get(key);
            fg.entries.push(e);
            fg.totalAmount += Number(e.amount) || 0;
            if (e.showToUser === false) fg.hiddenCount += 1;
            else fg.approvedCount += 1;
            if (new Date(e.createdAt) > new Date(fg.latestAt)) fg.latestAt = e.createdAt;
            if (new Date(e.createdAt) < new Date(fg.oldestAt)) fg.oldestAt = e.createdAt;
        }
        const fromUserGroups = Array.from(fMap.values()).sort((a, b) => (a.level || 99) - (b.level || 99) || b.totalAmount - a.totalAmount);

        const filteredHiddenIds = filteredEntries.filter(e => e.showToUser === false).map(e => e._id);
        const filteredApprovedIds = filteredEntries.filter(e => e.showToUser !== false).map(e => e._id);

        return { filteredEntries, fromUserGroups, levelTotals, dateScopedTotal, filteredHiddenIds, filteredApprovedIds };
    }, [activeUserGroup, modalSearch, modalLevelFilter, modalStatusFilter, modalStartDate, modalEndDate]);

    return (
        <div className="space-y-6 pb-10">
            {/* Page Title Banner & View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold font-cormorant text-white">
                        {typeFilter === 'level' ? 'Level Income History & Approval Control' : 'Admin Income History'}
                    </h1>
                    <p className="text-xs text-gray-400 mt-0.5">
                        {viewMode === 'grouped'
                            ? 'Showing 1 row per user with overall income summary. Click View to inspect from-user breakdown and ON/OFF controls.'
                            : 'Showing individual income transactions. Level incomes default to OFF until Admin turns them ON (Approved).'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* View Mode Toggle */}
                    <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-1">
                        <button
                            onClick={() => setViewMode('grouped')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                viewMode === 'grouped'
                                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                                    : 'text-gray-400 hover:text-white'
                            }`}
                        >
                            <Users size={13} /> User Summary ({groupedUsers.length})
                        </button>
                        <button
                            onClick={() => setViewMode('flat')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                viewMode === 'flat'
                                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                                    : 'text-gray-400 hover:text-white'
                            }`}
                        >
                            <List size={13} /> All Transactions ({logs.length})
                        </button>
                    </div>

                    {hiddenLogs.length > 0 && (
                        <button
                            onClick={() => handleBulkVisibility(true, hiddenLogs.map(l => l._id))}
                            disabled={bulkLoading}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold rounded-xl transition-all disabled:opacity-50"
                        >
                            <Eye size={14} /> Turn ON All Pending ({hiddenLogs.length})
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
                        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">
                            Overall ({groupedUsers.length} Users • {logs.length} Entries)
                        </p>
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
                            <option value="amount_desc">Highest Amount</option>
                            <option value="amount_asc">Lowest Amount</option>
                            <option value="newest">Newest First</option>
                            <option value="oldest">Oldest First</option>
                            <option value="level_asc">Highest Level</option>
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
                        {loading
                            ? 'Loading...'
                            : viewMode === 'grouped'
                                ? `${groupedUsers.length} user${groupedUsers.length !== 1 ? 's' : ''} (${logs.length} records)`
                                : `${logs.length} record${logs.length !== 1 ? 's' : ''} found`}
                    </span>
                </div>

                {/* Bulk Selection Action Bar */}
                {selectedIds.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-primary/10 border border-primary/30 rounded-xl px-4 py-2.5">
                        <div className="flex items-center gap-3 text-xs text-white font-medium">
                            <span><b>{selectedIds.length}</b> income entries selected</span>
                            {selectedIds.length < logs.length && (
                                <button
                                    onClick={() => setSelectedIds(logs.map(l => l._id))}
                                    className="text-primary-light underline text-[11px] font-bold"
                                >
                                    Select all {logs.length} filtered entries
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
                    {viewMode === 'grouped' ? (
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
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Income Date</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">User</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Levels & Team</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">Overall Income</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">ON / Approved</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400">OFF / Pending</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400 text-center">Team OFF / ON</th>
                                    <th className="px-4 py-4 text-xs font-bold uppercase text-gray-400 text-center">Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {loading ? (
                                    <tr>
                                        <td colSpan="10" className="px-8 py-20 text-center text-gray-500">
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                                                <span>Loading user income summaries...</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : paginated.length > 0 ? paginated.map((g, idx) => {
                                    const isSelected = g.allIds.length > 0 && g.allIds.every(id => selectedIds.includes(id));
                                    const allUserOn = g.hiddenCount === 0 && g.approvedCount > 0;
                                    return (
                                        <tr key={g.recipientId} className={`hover:bg-white/[0.02] transition-colors ${isSelected ? 'bg-primary/5' : ''}`}>
                                            <td className="px-4 py-4 text-center">
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => toggleSelectGroup(g)}
                                                    className="w-4 h-4 accent-primary rounded cursor-pointer"
                                                />
                                            </td>
                                            <td className="px-4 py-4 text-[10px] text-gray-600 font-mono">
                                                {(currentPage - 1) * ITEMS_PER_PAGE + idx + 1}
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col">
                                                    <span className="text-white text-xs font-medium">{new Date(g.latestAt).toLocaleDateString('en-IN')}</span>
                                                    <span className="text-gray-500 text-[10px]">{new Date(g.latestAt).toLocaleTimeString('en-IN')}</span>
                                                    {new Date(g.oldestAt).toLocaleDateString('en-IN') !== new Date(g.latestAt).toLocaleDateString('en-IN') && (
                                                        <span className="text-gray-500 text-[10px]">
                                                            From {new Date(g.oldestAt).toLocaleDateString('en-IN')}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col">
                                                    <span className="text-white text-sm font-semibold">{g.user?.name || '—'}</span>
                                                    <span className="text-primary-light text-xs font-bold uppercase">
                                                        {g.user?.userId || g.user?.referralCode || '—'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col gap-1">
                                                    <div className="flex flex-wrap items-center gap-1">
                                                        {g.maxLevel > 0 ? (
                                                            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-bold">
                                                                Up to Level {g.maxLevel}
                                                            </span>
                                                        ) : (
                                                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                                                                Self ROI
                                                            </span>
                                                        )}
                                                        <span className="text-[11px] text-gray-400">
                                                            {g.uniqueFromUsers} downline{g.uniqueFromUsers === 1 ? '' : 's'} • {g.entries.length} entries
                                                        </span>
                                                    </div>
                                                    {typeFilter === 'all' && (
                                                        <div className="flex flex-wrap gap-2 text-[10px] text-gray-400">
                                                            {g.referralAmount > 0 && <span className="text-yellow-400">Ref: ₹{formatRupees(g.referralAmount)}</span>}
                                                            {g.levelAmount > 0 && <span className="text-blue-400">Lvl: ₹{formatRupees(g.levelAmount)}</span>}
                                                            {g.roiAmount > 0 && <span className="text-emerald-400">ROI: ₹{formatRupees(g.roiAmount)}</span>}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-4">
                                                <span className="text-white font-bold font-space text-base">
                                                    ₹{formatRupees(g.totalAmount)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col">
                                                    <span className="text-emerald-400 font-bold font-space text-sm">
                                                        ₹{formatRupees(g.approvedAmount)}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500">{g.approvedCount} approved</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col">
                                                    <span className={`font-bold font-space text-sm ${g.hiddenCount > 0 ? 'text-amber-400' : 'text-gray-600'}`}>
                                                        ₹{formatRupees(g.hiddenAmount)}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500">{g.hiddenCount} hidden</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 text-center">
                                                <div className="inline-flex items-center gap-2">
                                                    <span className={`text-[10px] font-bold uppercase ${allUserOn ? 'text-emerald-400' : 'text-amber-400'}`}>
                                                        {allUserOn ? 'ON' : (g.approvedCount > 0 ? 'MIXED' : 'OFF')}
                                                    </span>
                                                    <label className="relative inline-flex items-center cursor-pointer" title={allUserOn ? 'Turn OFF all filtered entries for this user' : 'Turn ON all pending entries for this user'}>
                                                        <input
                                                            type="checkbox"
                                                            className="sr-only peer"
                                                            checked={allUserOn}
                                                            disabled={bulkLoading}
                                                            onChange={() => handleBulkVisibility(!allUserOn, g.allIds)}
                                                        />
                                                        <div className="w-10 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                                                    </label>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 text-center">
                                                <button
                                                    onClick={() => openUserModal(g.recipientId)}
                                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary/20 hover:bg-primary/40 border border-primary/40 text-primary-light hover:text-white rounded-xl text-xs font-bold transition-all"
                                                >
                                                    <Eye size={13} /> View
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan="10" className="px-8 py-20 text-center text-gray-500">
                                            No user income records found for the selected filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    ) : (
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
                    )}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="p-4 border-t border-white/10 flex items-center justify-between flex-wrap gap-3">
                        <p className="text-[10px] text-gray-500">
                            Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, activeList.length)} of {activeList.length} {viewMode === 'grouped' ? 'users' : 'records'}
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

            {/* User-Wise / From-User Income Detail Modal */}
            {activeUserGroup && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 md:p-6 bg-black/80 backdrop-blur-sm">
                    <div className="glass-card w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-white/15 shadow-2xl">
                        {/* Modal Header */}
                        <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 bg-[#120f24]">
                            <div>
                                <div className="flex items-center gap-2">
                                    <UserCheck size={20} className="text-primary-light" />
                                    <h3 className="text-xl font-bold font-cormorant text-white">
                                        {activeUserGroup.user?.name}
                                    </h3>
                                    <span className="px-2.5 py-0.5 rounded-full bg-primary/20 border border-primary/30 text-primary-light text-xs font-bold uppercase">
                                        {activeUserGroup.user?.userId || activeUserGroup.user?.referralCode}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-400 mt-1">
                                    Overall Income: <span className="text-white font-bold">₹{formatRupees(activeUserGroup.totalAmount)}</span>
                                    {' '}• Approved (ON): <span className="text-emerald-400 font-bold">₹{formatRupees(activeUserGroup.approvedAmount)}</span>
                                    {' '}• Pending (OFF): <span className="text-amber-400 font-bold">₹{formatRupees(activeUserGroup.hiddenAmount)}</span>
                                </p>
                            </div>

                            <div className="flex items-center gap-2">
                                {modalData.filteredHiddenIds.length > 0 && (
                                    <button
                                        onClick={() => handleBulkVisibility(true, modalData.filteredHiddenIds)}
                                        disabled={bulkLoading}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-black text-xs font-bold rounded-xl transition-all disabled:opacity-50"
                                    >
                                        <Eye size={13} /> Turn ON {(modalStartDate || modalEndDate || modalLevelFilter !== 'all' || modalSearch) ? 'Filtered' : 'All'} Pending ({modalData.filteredHiddenIds.length})
                                    </button>
                                )}
                                {modalData.filteredApprovedIds.length > 0 && (
                                    <button
                                        onClick={() => handleBulkVisibility(false, modalData.filteredApprovedIds)}
                                        disabled={bulkLoading}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold rounded-xl transition-all disabled:opacity-50"
                                    >
                                        <EyeOff size={13} /> Turn OFF {(modalStartDate || modalEndDate || modalLevelFilter !== 'all' || modalSearch) ? 'Filtered' : 'All'}
                                    </button>
                                )}
                                <button
                                    onClick={() => setActiveUserId(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-all"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Level Breakdown Pills + Modal Filters */}
                        <div className="p-4 border-b border-white/10 space-y-3 bg-white/[0.02]">
                            {/* Clickable Level Breakdown Strip */}
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    onClick={() => setModalLevelFilter('all')}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border ${
                                        modalLevelFilter === 'all'
                                            ? 'bg-primary text-white border-primary'
                                            : 'bg-white/5 text-gray-300 border-white/10 hover:border-white/30'
                                    }`}
                                >
                                    All Levels (₹{formatRupees(modalData.dateScopedTotal)})
                                </button>
                                {Object.entries(modalData.levelTotals)
                                    .sort((a, b) => a[1].levelNum - b[1].levelNum)
                                    .map(([key, info]) => (
                                        <button
                                            key={key}
                                            onClick={() => setModalLevelFilter(String(info.levelNum))}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border ${
                                                modalLevelFilter === String(info.levelNum)
                                                    ? 'bg-blue-500 text-white border-blue-400'
                                                    : 'bg-white/5 text-gray-300 border-white/10 hover:border-white/30'
                                            }`}
                                        >
                                            {key}: ₹{formatRupees(info.amount)}
                                            {info.offCount > 0 && <span className="ml-1 text-amber-400">({info.offCount} OFF)</span>}
                                        </button>
                                    ))}
                            </div>

                            {/* Modal Toolbar: Sub-view toggle + Search + Status */}
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-0.5">
                                    <button
                                        onClick={() => setModalTab('fromUser')}
                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                            modalTab === 'fromUser' ? 'bg-primary text-white' : 'text-gray-400 hover:text-white'
                                        }`}
                                    >
                                        User-Wise ({modalData.fromUserGroups.length})
                                    </button>
                                    <button
                                        onClick={() => setModalTab('entries')}
                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                            modalTab === 'entries' ? 'bg-primary text-white' : 'text-gray-400 hover:text-white'
                                        }`}
                                    >
                                        All Entries ({modalData.filteredEntries.length})
                                    </button>
                                </div>

                                <div className="relative flex-1 min-w-[200px]">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                                    <input
                                        type="text"
                                        placeholder="Filter from user name, ID or amount..."
                                        value={modalSearch}
                                        onChange={e => setModalSearch(e.target.value)}
                                        className="w-full bg-white/5 border border-white/10 rounded-xl py-2 pl-8 pr-3 text-xs text-white outline-none focus:border-primary"
                                    />
                                </div>

                                <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-0.5">
                                    {[
                                        { key: 'all', label: 'All' },
                                        { key: 'off', label: 'OFF' },
                                        { key: 'on', label: 'ON' }
                                    ].map(s => (
                                        <button
                                            key={s.key}
                                            onClick={() => setModalStatusFilter(s.key)}
                                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${
                                                modalStatusFilter === s.key ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'
                                            }`}
                                        >
                                            {s.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Modal Datewise Filter Row */}
                            <div className="flex flex-wrap items-center gap-3">
                                <Filter size={13} className="text-gray-400 shrink-0" />
                                <div className="flex items-center gap-1.5">
                                    <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">From Date</label>
                                    <input
                                        type="date"
                                        value={modalStartDate}
                                        onChange={e => setModalStartDate(e.target.value)}
                                        className="bg-white/5 border border-white/10 rounded-xl py-1.5 px-2.5 text-xs text-white outline-none focus:border-primary"
                                    />
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">To Date</label>
                                    <input
                                        type="date"
                                        value={modalEndDate}
                                        onChange={e => setModalEndDate(e.target.value)}
                                        className="bg-white/5 border border-white/10 rounded-xl py-1.5 px-2.5 text-xs text-white outline-none focus:border-primary"
                                    />
                                </div>
                                {(modalStartDate || modalEndDate || modalSearch || modalLevelFilter !== 'all' || modalStatusFilter !== 'all') && (
                                    <button
                                        onClick={() => { setModalStartDate(''); setModalEndDate(''); setModalSearch(''); setModalLevelFilter('all'); setModalStatusFilter('all'); }}
                                        className="text-[10px] font-bold text-red-400 hover:text-red-300 underline"
                                    >
                                        Clear Modal Filters
                                    </button>
                                )}
                                <span className="ml-auto text-[11px] text-gray-400">
                                    Showing Total: <span className="text-white font-bold">₹{formatRupees(modalData.filteredEntries.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</span>
                                </span>
                            </div>
                        </div>

                        {/* Modal Scrollable Table */}
                        <div className="flex-1 overflow-y-auto">
                            {modalTab === 'fromUser' ? (
                                <table className="w-full text-left border-collapse">
                                    <thead className="sticky top-0 bg-[#161326] z-10 border-b border-white/10">
                                        <tr>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">#</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Income Date</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">From User</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Type</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400 text-center">Level</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Total Amount</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Status</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400 text-center">OFF / ON</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {modalData.fromUserGroups.length > 0 ? modalData.fromUserGroups.map((fg, i) => {
                                            const allFgOn = fg.hiddenCount === 0 && fg.approvedCount > 0;
                                            const fgIds = fg.entries.map(e => e._id);
                                            return (
                                                <tr key={fg.key} className="hover:bg-white/[0.02]">
                                                    <td className="px-5 py-3 text-xs text-gray-500 font-mono">{i + 1}</td>
                                                    <td className="px-5 py-3">
                                                        <div className="flex flex-col">
                                                            <span className="text-white text-xs">{new Date(fg.latestAt).toLocaleDateString('en-IN')}</span>
                                                            <span className="text-gray-500 text-[10px]">{new Date(fg.latestAt).toLocaleTimeString('en-IN')}</span>
                                                            {new Date(fg.oldestAt).toLocaleDateString('en-IN') !== new Date(fg.latestAt).toLocaleDateString('en-IN') && (
                                                                <span className="text-gray-500 text-[10px]">From {new Date(fg.oldestAt).toLocaleDateString('en-IN')}</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        {fg.fromUser ? (
                                                            <div className="flex flex-col">
                                                                <span className="text-white text-xs font-medium">{fg.fromUser.name}</span>
                                                                <span className="text-primary-light text-[10px] font-bold uppercase">
                                                                    {fg.fromUser.userId || fg.fromUser.referralCode}
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-gray-400 text-xs">System (Self ROI)</span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3"><TypeBadge type={fg.incomeType} /></td>
                                                    <td className="px-5 py-3 text-center">
                                                        {fg.level ? (
                                                            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-bold">
                                                                L{fg.level}
                                                            </span>
                                                        ) : (
                                                            <span className="text-gray-600 text-xs">—</span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        <div className="flex flex-col">
                                                            <span className="text-emerald-400 font-bold font-space text-sm">
                                                                ₹{formatRupees(fg.totalAmount)}
                                                            </span>
                                                            {fg.entries.length > 1 && (
                                                                <span className="text-[10px] text-gray-500">
                                                                    {fg.entries.length} payouts ({fg.entries.map(e => e.roiMonth ? `M${e.roiMonth}:₹${formatRupees(e.amount)}` : `₹${formatRupees(e.amount)}`).join(', ')})
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        {allFgOn ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase">
                                                                <CheckCircle2 size={10} /> Approved
                                                            </span>
                                                        ) : fg.approvedCount > 0 ? (
                                                            <span className="text-[10px] text-amber-300 font-bold">
                                                                {fg.approvedCount} ON / {fg.hiddenCount} OFF
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-bold uppercase">
                                                                <EyeOff size={10} /> Hidden (OFF)
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3 text-center">
                                                        <label className="relative inline-flex items-center cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                className="sr-only peer"
                                                                checked={allFgOn}
                                                                disabled={bulkLoading}
                                                                onChange={() => handleBulkVisibility(!allFgOn, fgIds)}
                                                            />
                                                            <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-4 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                                                        </label>
                                                    </td>
                                                </tr>
                                            );
                                        }) : (
                                            <tr>
                                                <td colSpan="8" className="px-8 py-12 text-center text-gray-500 text-xs">
                                                    No matching entries found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead className="sticky top-0 bg-[#161326] z-10 border-b border-white/10">
                                        <tr>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Date</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">From User</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Type</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400 text-center">Level / Month</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Amount</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400">Status</th>
                                            <th className="px-5 py-3 text-[11px] font-bold uppercase text-gray-400 text-center">OFF / ON</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {modalData.filteredEntries.length > 0 ? modalData.filteredEntries.map(e => {
                                            const isOn = e.showToUser !== false;
                                            return (
                                                <tr key={e._id} className="hover:bg-white/[0.02]">
                                                    <td className="px-5 py-3">
                                                        <div className="flex flex-col">
                                                            <span className="text-white text-xs">{new Date(e.createdAt).toLocaleDateString('en-IN')}</span>
                                                            <span className="text-gray-500 text-[10px]">{new Date(e.createdAt).toLocaleTimeString('en-IN')}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        {e.fromUser ? (
                                                            <div className="flex flex-col">
                                                                <span className="text-white text-xs">{e.fromUser.name}</span>
                                                                <span className="text-gray-500 text-[10px] uppercase">{e.fromUser.userId || e.fromUser.referralCode}</span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-gray-500 text-xs">System</span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3"><TypeBadge type={e.incomeType} /></td>
                                                    <td className="px-5 py-3 text-center">
                                                        <div className="inline-flex items-center gap-1">
                                                            {e.level && <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-[10px] font-bold">L{e.level}</span>}
                                                            {e.roiMonth && <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 text-[10px] font-bold">M{e.roiMonth}</span>}
                                                            {!e.level && !e.roiMonth && <span className="text-gray-600 text-xs">—</span>}
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3 text-emerald-400 font-bold font-space text-sm">
                                                        ₹{formatRupees(e.amount)}
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        {isOn ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] font-bold uppercase">
                                                                <CheckCircle2 size={10} /> Approved
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 text-[10px] font-bold uppercase">
                                                                <EyeOff size={10} /> Hidden (OFF)
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3 text-center">
                                                        <label className="relative inline-flex items-center cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                className="sr-only peer"
                                                                checked={isOn}
                                                                onChange={() => toggleVisibility(e._id)}
                                                            />
                                                            <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-4 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                                                        </label>
                                                    </td>
                                                </tr>
                                            );
                                        }) : (
                                            <tr>
                                                <td colSpan="7" className="px-8 py-12 text-center text-gray-500 text-xs">
                                                    No matching entries found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminIncomeHistory;
