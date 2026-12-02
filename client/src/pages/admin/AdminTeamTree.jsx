import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import {
    GitBranch, List, Search, Users, Package as PackageIcon,
    ChevronRight, ChevronDown, CheckCircle, Lock, Eye, ExternalLink
} from 'lucide-react';

const AdminTeamTree = () => {
    const { user: adminUser } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const [allUsers, setAllUsers] = useState([]);
    const [usersLoading, setUsersLoading] = useState(true);
    const [userQuery, setUserQuery] = useState('');
    const [selectedUserId, setSelectedUserId] = useState(searchParams.get('userId') || '');

    const [teamData, setTeamData] = useState(null);
    const [teamLoading, setTeamLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('tree'); // 'tree' | 'list'
    const [levelFilter, setLevelFilter] = useState('all');
    const [teamSearch, setTeamSearch] = useState('');
    const [expandedNodes, setExpandedNodes] = useState({});

    // Load all users for user picker
    useEffect(() => {
        const loadUsers = async () => {
            setUsersLoading(true);
            try {
                const { data } = await axios.get(`${API_URL}/api/auth/users`, {
                    headers: { Authorization: `Bearer ${adminUser.token}` }
                });
                setAllUsers(data || []);
                if (!searchParams.get('userId') && data?.length > 0) {
                    const defaultRoot = data.find(u => u.role === 'distributer') || data[0];
                    setSelectedUserId(defaultRoot._id);
                }
            } catch (err) {
                console.error('Error loading users:', err);
            } finally {
                setUsersLoading(false);
            }
        };
        loadUsers();
    }, [adminUser.token]);

    // Sync query param when userId changes in URL
    useEffect(() => {
        const paramId = searchParams.get('userId');
        if (paramId && paramId !== selectedUserId) {
            setSelectedUserId(paramId);
        }
    }, [searchParams]);

    // Load selected user's team & tree
    useEffect(() => {
        if (!selectedUserId) return;
        const loadTeamTree = async () => {
            setTeamLoading(true);
            try {
                const { data } = await axios.get(`${API_URL}/api/referral/admin/user/${selectedUserId}`, {
                    headers: { Authorization: `Bearer ${adminUser.token}` }
                });
                setTeamData(data);
                if (data?.tree) {
                    const initial = { [data.tree._id]: true };
                    (data.tree.children || []).forEach(c => { initial[c._id] = true; });
                    setExpandedNodes(initial);
                }
            } catch (err) {
                console.error('Error loading team tree:', err);
                setTeamData(null);
            } finally {
                setTeamLoading(false);
            }
        };
        loadTeamTree();
    }, [selectedUserId, adminUser.token]);

    const handleSelectUser = (uid) => {
        setSelectedUserId(uid);
        setSearchParams({ userId: uid });
        setLevelFilter('all');
        setTeamSearch('');
    };

    const matchingUsers = useMemo(() => {
        const q = userQuery.trim().toLowerCase();
        if (!q) return allUsers.slice(0, 50);
        return allUsers.filter(u =>
            (u.name || '').toLowerCase().includes(q) ||
            (u.userId || '').toLowerCase().includes(q) ||
            (u.referralCode || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.mobile || '').toLowerCase().includes(q)
        ).slice(0, 50);
    }, [allUsers, userQuery]);

    const selectedUserObj = useMemo(
        () => allUsers.find(u => u._id === selectedUserId) || null,
        [allUsers, selectedUserId]
    );

    const filteredTeam = useMemo(() => {
        const q = teamSearch.trim().toLowerCase();
        return (teamData?.team || []).filter(m => {
            if (levelFilter !== 'all' && String(m.level) !== levelFilter) return false;
            if (q) {
                const match =
                    (m.name || '').toLowerCase().includes(q) ||
                    (m.userId || m.referralCode || '').toLowerCase().includes(q) ||
                    (m.email || '').toLowerCase().includes(q) ||
                    (m.mobile || '').toLowerCase().includes(q);
                if (!match) return false;
            }
            return true;
        });
    }, [teamData, levelFilter, teamSearch]);

    const expandAll = () => {
        const all = {};
        const collect = (n) => {
            if (!n) return;
            all[n._id] = true;
            (n.children || []).forEach(collect);
        };
        collect(teamData?.tree);
        setExpandedNodes(all);
    };

    const collapseAll = () => {
        setExpandedNodes(teamData?.tree ? { [teamData.tree._id]: true } : {});
    };

    return (
        <div className="space-y-6 pb-12">
            {/* Header + View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold font-cormorant text-white flex items-center gap-2">
                        <GitBranch size={24} className="text-primary-light" />
                        <span>User Team &amp; Network Tree</span>
                    </h1>
                    <p className="text-xs text-gray-400 mt-0.5">
                        Select any user or distributor to inspect their 10-level downline details and interactive tree hierarchy.
                    </p>
                </div>

                <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 gap-1">
                    <button
                        onClick={() => setActiveTab('tree')}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                            activeTab === 'tree' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-gray-400 hover:text-white'
                        }`}
                    >
                        <GitBranch size={14} /> Network Tree
                    </button>
                    <button
                        onClick={() => setActiveTab('list')}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                            activeTab === 'list' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-gray-400 hover:text-white'
                        }`}
                    >
                        <List size={14} /> Team Details ({teamData?.team?.length || 0})
                    </button>
                </div>
            </div>

            {/* User Selector Card */}
            <div className="glass-card p-5 space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-5">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                            Search User / Distributor
                        </label>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                            <input
                                type="text"
                                placeholder="Type name, WOM / DSB ID, email or mobile..."
                                value={userQuery}
                                onChange={(e) => setUserQuery(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-9 pr-4 text-sm text-white outline-none focus:border-primary"
                            />
                        </div>
                    </div>

                    <div className="lg:col-span-5">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                            Select Account ({matchingUsers.length} shown)
                        </label>
                        <select
                            value={selectedUserId}
                            onChange={(e) => handleSelectUser(e.target.value)}
                            disabled={usersLoading}
                            className="w-full bg-[#161326] border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white outline-none focus:border-primary"
                        >
                            {usersLoading ? (
                                <option>Loading users...</option>
                            ) : matchingUsers.map(u => (
                                <option key={u._id} value={u._id}>
                                    {u.userId || u.referralCode} — {u.name} ({u.role}) • Team: {u.teamCount || 0}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-2 flex justify-end">
                        {selectedUserId && (
                            <button
                                onClick={() => navigate(`/admin/users/${selectedUserId}`)}
                                className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-bold text-primary-light hover:text-white transition-all"
                            >
                                <ExternalLink size={14} /> Full Profile
                            </button>
                        )}
                    </div>
                </div>

                {/* Selected User Quick Stats + Level Pills */}
                {selectedUserObj && (
                    <div className="pt-4 border-t border-white/10 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center font-bold text-primary-light text-lg">
                                    {selectedUserObj.name?.charAt(0)}
                                </div>
                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-lg font-bold text-white">{selectedUserObj.name}</h2>
                                        <span className="px-2 py-0.5 rounded-full bg-primary/20 text-primary-light font-mono text-xs font-bold">
                                            {selectedUserObj.userId || selectedUserObj.referralCode}
                                        </span>
                                        <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold uppercase text-gray-300">
                                            {selectedUserObj.role}
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Sponsor: <span className="text-gray-200">{selectedUserObj.referredBy?.name || 'Root'} ({selectedUserObj.referredBy?.referralCode || 'SYSTEM'})</span>
                                        {' '}• Package: <span className="text-white font-semibold">{selectedUserObj.packageId ? `${selectedUserObj.packageId.packageName} (x${selectedUserObj.packageQuantity || 1})` : 'None'}</span>
                                    </p>
                                </div>
                            </div>

                            {teamData && (
                                <div className="flex flex-wrap gap-3 text-xs">
                                    <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10">
                                        <span className="text-gray-400">Team Members:</span>{' '}
                                        <span className="text-white font-bold">{teamData.totalTeamMembers || 0}</span>
                                    </div>
                                    <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10">
                                        <span className="text-gray-400">Direct Active Pkgs:</span>{' '}
                                        <span className="text-primary-light font-bold">{teamData.directCount || 0}</span>
                                    </div>
                                    <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                                        <span className="text-gray-300">Unlocked:</span>{' '}
                                        <span className="text-emerald-400 font-bold">
                                            {teamData.maxUnlockedLevel > 0 ? `L1 – L${teamData.maxUnlockedLevel}` : '0 Levels'}
                                        </span>
                                        {teamData.unlockedLevelOverride > 0 && (
                                            <span className="ml-1 text-[10px] text-yellow-400">(Override)</span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {teamData?.levelStatuses && (
                            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
                                {teamData.levelStatuses.map(ls => (
                                    <div
                                        key={ls.level}
                                        className={`px-2.5 py-1.5 rounded-xl border text-center text-xs font-bold flex items-center justify-center gap-1 ${
                                            ls.isUnlocked
                                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                                : 'bg-white/5 border-white/10 text-gray-500'
                                        }`}
                                    >
                                        {ls.isUnlocked ? <CheckCircle size={12} /> : <Lock size={11} className="text-yellow-500" />}
                                        <span>L{ls.level}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Tree or Team Details Content */}
            {teamLoading ? (
                <div className="glass-card p-16 text-center text-gray-400">
                    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    Loading team &amp; tree hierarchy...
                </div>
            ) : activeTab === 'tree' ? (
                <div className="glass-card p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                        <p className="text-xs text-gray-400">
                            Click arrow to expand/collapse branches, or click <b className="text-white">View Tree</b> on any member to drill down into their tree.
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={expandAll}
                                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-bold text-white"
                            >
                                Expand All
                            </button>
                            <button
                                onClick={collapseAll}
                                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-bold text-gray-400 hover:text-white"
                            >
                                Collapse All
                            </button>
                        </div>
                    </div>

                    <div className="overflow-x-auto pb-2">
                        {teamData?.tree ? (
                            <AdminTreeNode
                                node={teamData.tree}
                                expandedNodes={expandedNodes}
                                toggleNode={(nid) => setExpandedNodes(prev => ({ ...prev, [nid]: !prev[nid] }))}
                                onFocusTree={handleSelectUser}
                                onInspectProfile={(nid) => navigate(`/admin/users/${nid}`)}
                            />
                        ) : (
                            <p className="text-center text-gray-500 py-10">No tree data found.</p>
                        )}
                    </div>
                </div>
            ) : (
                <div className="glass-card overflow-hidden">
                    <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                        <div className="relative flex-1 min-w-[220px] max-w-md">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                            <input
                                type="text"
                                placeholder="Search downline by name, ID, email, mobile..."
                                value={teamSearch}
                                onChange={(e) => setTeamSearch(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-9 pr-4 text-xs text-white outline-none focus:border-primary"
                            />
                        </div>
                        <select
                            value={levelFilter}
                            onChange={(e) => setLevelFilter(e.target.value)}
                            className="bg-[#161326] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white outline-none focus:border-primary"
                        >
                            <option value="all">All Levels (1–10)</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(lvl => (
                                <option key={lvl} value={String(lvl)}>Level {lvl}</option>
                            ))}
                        </select>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white/5 border-b border-white/10 text-[11px] uppercase text-gray-400">
                                    <th className="px-4 py-3.5">Member</th>
                                    <th className="px-4 py-3.5">Role &amp; Sponsor</th>
                                    <th className="px-4 py-3.5 text-center">Level</th>
                                    <th className="px-4 py-3.5">Package</th>
                                    <th className="px-4 py-3.5">Income Earned</th>
                                    <th className="px-4 py-3.5">Join Date</th>
                                    <th className="px-4 py-3.5 text-center">Status</th>
                                    <th className="px-4 py-3.5 text-center">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5 text-xs">
                                {filteredTeam.length > 0 ? filteredTeam.map(m => (
                                    <tr key={m._id} className="hover:bg-white/[0.02]">
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col">
                                                <span className="text-white font-semibold">{m.name}</span>
                                                <span className="text-primary-light font-mono text-[10px] font-bold uppercase">{m.userId || m.referralCode}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col">
                                                <span className="text-gray-300 uppercase text-[10px] font-bold">{m.role}</span>
                                                <span className="text-gray-500 text-[10px]">Sponsor: {m.referredBy || 'Root'}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 font-bold text-[10px]">
                                                L{m.level}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            {m.packageId ? (
                                                <div className="flex items-center gap-1.5 text-white">
                                                    <PackageIcon size={13} className="text-primary shrink-0" />
                                                    <span>{m.packageId.packageName}{(m.packageQuantity || 1) > 1 ? ` (x${m.packageQuantity})` : ''}</span>
                                                </div>
                                            ) : (
                                                <span className="text-gray-500 italic">No Package</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 font-space font-bold text-emerald-400">
                                            ₹{(m.incomeFromMember || 0).toLocaleString('en-IN', { maximumFractionDigits: 4 })}
                                        </td>
                                        <td className="px-4 py-3.5 text-gray-400">
                                            {new Date(m.createdAt).toLocaleDateString('en-IN')}
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${m.isActive ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                                                {m.isActive ? 'Active' : 'Inactive'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            <div className="inline-flex items-center gap-1.5">
                                                <button
                                                    onClick={() => handleSelectUser(m._id)}
                                                    className="px-2.5 py-1 rounded-lg bg-primary/20 hover:bg-primary/40 text-primary-light text-[10px] font-bold"
                                                >
                                                    Tree
                                                </button>
                                                <button
                                                    onClick={() => navigate(`/admin/users/${m._id}`)}
                                                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-[10px] font-bold"
                                                >
                                                    Profile
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan="8" className="px-6 py-12 text-center text-gray-500">
                                            No team members found for this filter.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};

const AdminTreeNode = ({ node, expandedNodes, toggleNode, onFocusTree, onInspectProfile }) => {
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = !!expandedNodes[node._id];

    return (
        <div className="select-none">
            <div className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border transition-all mb-2 ${
                node.level === 0
                    ? 'bg-primary/15 border-primary/40'
                    : 'bg-white/[0.03] border-white/10 hover:border-white/25'
            }`}>
                <div className="flex items-center gap-2.5 min-w-0">
                    {hasChildren ? (
                        <button
                            onClick={() => toggleNode(node._id)}
                            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0"
                        >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                    ) : (
                        <span className="w-6 h-6 flex items-center justify-center text-gray-600 text-xs shrink-0">•</span>
                    )}

                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        node.level === 0 ? 'bg-primary text-white' : 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                    }`}>
                        {node.level === 0 ? 'ROOT' : `L${node.level}`}
                    </span>

                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-white text-xs font-bold truncate">{node.name}</span>
                            <span className="text-primary-light font-mono text-[10px] font-bold uppercase">{node.userId || node.referralCode}</span>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 text-[9px] uppercase text-gray-400 font-bold">{node.role}</span>
                            <span className={`w-2 h-2 rounded-full ${node.isActive ? 'bg-emerald-400' : 'bg-red-400'}`} title={node.isActive ? 'Active' : 'Inactive'}></span>
                        </div>
                        <div className="text-[10px] text-gray-400 flex flex-wrap gap-2 mt-0.5">
                            <span>{node.packageId ? `${node.packageId.packageName}${(node.packageQuantity || 1) > 1 ? ` (x${node.packageQuantity})` : ''}` : 'No Package'}</span>
                            <span>• Directs: {node.children?.length || 0}</span>
                            {node.level > 0 && node.incomeFromMember > 0 && (
                                <span className="text-emerald-400 font-bold">• Earned: ₹{node.incomeFromMember.toLocaleString('en-IN')}</span>
                            )}
                        </div>
                    </div>
                </div>

                {node.level > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            onClick={() => onFocusTree(node._id)}
                            className="px-2.5 py-1 rounded-lg bg-primary/20 hover:bg-primary/40 border border-primary/30 text-[10px] font-bold text-primary-light hover:text-white"
                        >
                            View Tree
                        </button>
                        <button
                            onClick={() => onInspectProfile(node._id)}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-gray-300 hover:text-white flex items-center gap-1"
                        >
                            <Eye size={11} /> Profile
                        </button>
                    </div>
                )}
            </div>

            {hasChildren && isExpanded && (
                <div className="ml-5 md:ml-8 pl-4 border-l border-white/15 space-y-1">
                    {node.children.map(child => (
                        <AdminTreeNode
                            key={child._id}
                            node={child}
                            expandedNodes={expandedNodes}
                            toggleNode={toggleNode}
                            onFocusTree={onFocusTree}
                            onInspectProfile={onInspectProfile}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export default AdminTeamTree;
