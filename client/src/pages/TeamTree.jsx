import React, { useState, useEffect, useMemo } from 'react';
import {
    GitBranch,
    Users,
    ShieldCheck,
    Search,
    ChevronDown,
    ChevronRight,
    CheckCircle2,
    Clock,
    Layers,
    Calendar,
    X,
    Package
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import { useAuth } from '../context/AuthContext';

const TreeNode = ({ node, depth = 0, expandedIds, toggleExpand, searchTerm, hasDateFilter }) => {
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const isExpanded = expandedIds.has(node._id);

    const matchesSearch =
        searchTerm &&
        (node.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            node.userId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            node.referralCode?.toLowerCase().includes(searchTerm.toLowerCase()));

    const isHighlighted = matchesSearch || (hasDateFilter && depth > 0 && node._matchesDate);

    return (
        <div className={depth > 0 ? 'ml-4 sm:ml-7 pl-4 border-l border-white/10' : ''}>
            <div
                className={`group flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border transition-all mb-2 ${
                    isHighlighted
                        ? 'bg-primary/15 border-primary/50'
                        : depth === 0
                            ? 'bg-primary/10 border-primary/30'
                            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
            >
                <div className="flex items-center gap-3 min-w-0">
                    {hasChildren ? (
                        <button
                            type="button"
                            onClick={() => toggleExpand(node._id)}
                            className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 transition-colors shrink-0"
                            title={isExpanded ? 'Collapse' : 'Expand'}
                        >
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                    ) : (
                        <span className="w-6 shrink-0" />
                    )}

                    <div className="w-9 h-9 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center font-bold text-primary text-sm shrink-0">
                        {node.name?.charAt(0)?.toUpperCase() || 'U'}
                    </div>

                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-white text-sm truncate">
                                {node.name}
                            </span>
                            <span className="text-[11px] font-space px-2 py-0.5 rounded-md bg-white/10 text-gray-300">
                                {node.userId}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-primary/20 text-primary">
                                {depth === 0 ? 'YOU' : `L${node.level}`}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-gray-400">
                            <span className="inline-flex items-center gap-1">
                                <Package size={12} className="text-primary" />
                                {node.packageId?.packageName
                                    ? `${node.packageId.packageName} (x${node.packageQuantity || 1})`
                                    : 'No Package'}
                            </span>
                            {node.createdAt && (
                                <span className="inline-flex items-center gap-1">
                                    <Calendar size={12} className="text-gray-400" />
                                    {new Date(node.createdAt).toLocaleDateString('en-IN')}
                                </span>
                            )}
                            {hasChildren && (
                                <span className="inline-flex items-center gap-1 text-gray-300">
                                    <Users size={12} className="text-blue-400" />
                                    {node.children.length} direct{node.children.length > 1 ? 's' : ''}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {node.isActive ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-success/10 text-success border border-success/20">
                            <CheckCircle2 size={12} /> Active
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">
                            <Clock size={12} /> Pending
                        </span>
                    )}
                </div>
            </div>

            {hasChildren && isExpanded && (
                <div className="mt-1">
                    {node.children.map((child) => (
                        <TreeNode
                            key={child._id}
                            node={child}
                            depth={depth + 1}
                            expandedIds={expandedIds}
                            toggleExpand={toggleExpand}
                            searchTerm={searchTerm}
                            hasDateFilter={hasDateFilter}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

const TeamTree = () => {
    const { user } = useAuth();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [expandedIds, setExpandedIds] = useState(new Set());

    useEffect(() => {
        const fetchTree = async () => {
            try {
                const token = user?.token || JSON.parse(localStorage.getItem('userInfo') || '{}')?.token;
                const res = await axios.get(`${API_URL}/api/referral/my-tree`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                setData(res.data);
                // Expand root and level 1 by default
                if (res.data?.tree?._id) {
                    const initial = new Set([res.data.tree._id]);
                    (res.data.tree.children || []).forEach((c) => initial.add(c._id));
                    setExpandedIds(initial);
                }
            } catch (err) {
                setError(err.response?.data?.message || 'Failed to load team tree');
            } finally {
                setLoading(false);
            }
        };
        fetchTree();
    }, []);

    const allNodeIds = useMemo(() => {
        const ids = [];
        const walk = (n) => {
            if (!n) return;
            ids.push(n._id);
            (n.children || []).forEach(walk);
        };
        if (data?.tree) walk(data.tree);
        return ids;
    }, [data]);

    const hasDateFilter = Boolean(fromDate || toDate);

    const { filteredTree, dateMatchCount } = useMemo(() => {
        if (!data?.tree) return { filteredTree: null, dateMatchCount: 0 };
        if (!hasDateFilter) return { filteredTree: data.tree, dateMatchCount: 0 };

        const startMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
        const endMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;
        let count = 0;

        const filterNode = (node, isRoot = false) => {
            const filteredChildren = (node.children || [])
                .map((c) => filterNode(c, false))
                .filter(Boolean);

            const createdMs = node.createdAt ? new Date(node.createdAt).getTime() : null;
            const inRange =
                createdMs !== null &&
                (startMs === null || createdMs >= startMs) &&
                (endMs === null || createdMs <= endMs);

            if (!isRoot && inRange) count++;

            if (isRoot || inRange || filteredChildren.length > 0) {
                return {
                    ...node,
                    _matchesDate: inRange,
                    children: filteredChildren
                };
            }
            return null;
        };

        return { filteredTree: filterNode(data.tree, true), dateMatchCount: count };
    }, [data, fromDate, toDate, hasDateFilter]);

    // Auto-expand all nodes when searching or filtering by date
    useEffect(() => {
        if ((searchTerm.trim() || hasDateFilter) && allNodeIds.length > 0) {
            setExpandedIds(new Set(allNodeIds));
        }
    }, [searchTerm, hasDateFilter, allNodeIds]);

    const toggleExpand = (id) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const expandAll = () => setExpandedIds(new Set(allNodeIds));
    const collapseAll = () => {
        if (data?.tree?._id) setExpandedIds(new Set([data.tree._id]));
        else setExpandedIds(new Set());
    };

    const activeCount = useMemo(
        () => (data?.team || []).filter((m) => m.isActive).length,
        [data]
    );

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="glass-card p-8 text-center text-red-400">
                {error}
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl sm:text-4xl font-bold font-cormorant bg-primary-gradient bg-clip-text text-transparent flex items-center gap-3">
                        <GitBranch className="text-primary" size={28} />
                        My Team Tree
                    </h1>
                    <p className="text-gray-400 text-sm mt-1">
                        Visual hierarchy of your 10-level referral network.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={expandAll}
                        className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 transition-colors"
                    >
                        Expand All
                    </button>
                    <button
                        type="button"
                        onClick={collapseAll}
                        className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 transition-colors"
                    >
                        Collapse All
                    </button>
                </div>
            </div>

            {/* Summary Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass-card p-4">
                    <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                        <Users size={14} className="text-primary" /> Direct Referrals
                    </div>
                    <div className="text-2xl font-bold text-white font-space">
                        {data?.directCount || 0}
                    </div>
                </div>
                <div className="glass-card p-4">
                    <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                        <Layers size={14} className="text-blue-400" /> Unlocked Levels
                    </div>
                    <div className="text-2xl font-bold text-white font-space">
                        {data?.maxUnlockedLevel || 0} / 10
                    </div>
                </div>
                <div className="glass-card p-4">
                    <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                        <GitBranch size={14} className="text-purple-400" /> Total Team
                    </div>
                    <div className="text-2xl font-bold text-white font-space">
                        {data?.totalTeamMembers || 0}
                    </div>
                </div>
                <div className="glass-card p-4">
                    <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                        <ShieldCheck size={14} className="text-success" /> Active Members
                    </div>
                    <div className="text-2xl font-bold text-success font-space">
                        {activeCount}
                    </div>
                </div>
            </div>

            {/* Search & Calendar Date Filter */}
            <div className="flex flex-col md:flex-row md:items-end gap-3 bg-white/[0.02] border border-white/10 rounded-2xl p-4">
                <div className="flex-1 min-w-[200px]">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                        Search Member
                    </label>
                    <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search member by name or ID..."
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-primary transition-all"
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                        From Date
                    </label>
                    <input
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white outline-none focus:border-primary transition-all"
                    />
                </div>

                <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                        To Date
                    </label>
                    <input
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white outline-none focus:border-primary transition-all"
                    />
                </div>

                {hasDateFilter && (
                    <button
                        type="button"
                        onClick={() => {
                            setFromDate('');
                            setToDate('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-xs font-semibold text-red-400 transition-colors"
                    >
                        <X size={14} /> Clear Dates
                    </button>
                )}
            </div>

            {hasDateFilter && (
                <div className="text-xs text-gray-400">
                    Showing <span className="text-primary font-semibold">{dateMatchCount}</span> member(s) matching selected date range.
                </div>
            )}

            {/* Tree Container */}
            <div className="glass-card p-4 sm:p-6 overflow-x-auto">
                {filteredTree ? (
                    <TreeNode
                        node={filteredTree}
                        depth={0}
                        expandedIds={expandedIds}
                        toggleExpand={toggleExpand}
                        searchTerm={searchTerm.trim()}
                        hasDateFilter={hasDateFilter}
                    />
                ) : (
                    <p className="text-center text-gray-400 py-8">No team members found yet.</p>
                )}
            </div>
        </div>
    );
};

export default TeamTree;
