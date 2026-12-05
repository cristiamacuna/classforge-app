import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUser, useAuth, useClerk } from '@clerk/react'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import { useAdminNotifications } from '../hooks/useAdminNotifications'
import { api } from '../lib/api'
import type { Class } from '../lib/api'
import CreateClassModal from '../components/CreateClassModal'

const LEVEL_COLORS: Record<string, string> = {
    A1: '#6366F1', A2: '#8B5CF6', B1: '#0EA5E9', B2: '#10B981', C1: '#F59E0B', C2: '#EF4444',
}

function isClassPast(cls: Class): boolean {
    if (cls.ended_at) return true
    if (cls.end_date && new Date(cls.end_date) < new Date()) return true
    return false
}

export default function Classes() {
    const { isDark, toggle: toggleTheme } = useTheme()
    const { impersonation } = useImpersonation()
    const { total: adminBadge } = useAdminNotifications()
    const navigate = useNavigate()
    const { user } = useUser()
    const { signOut } = useClerk()
    const { getToken } = useAuth()

    const T = {
        mainBg:            isDark ? '#0F0F1A' : 'var(--color-brand-cream)',
        sidebarBg:         isDark ? 'linear-gradient(160deg, #0A0A14 0%, #10101E 100%)' : '#FFFFFF',
        sidebarBorderR:    isDark ? 'none' : '1px solid #E8E4DC',
        sidebarText:       isDark ? 'rgba(255,255,255,0.9)' : '#1A1714',
        sidebarTextMuted:  isDark ? 'rgba(255,255,255,0.45)' : 'rgba(26,23,20,0.42)',
        sidebarTextMuted2: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(26,23,20,0.32)',
        sidebarActiveBg:   isDark ? 'rgba(255,255,255,0.12)' : 'rgba(58,107,74,0.1)',
        sidebarHoverBg:    isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)',
        sidebarHoverCol:   isDark ? 'rgba(255,255,255,0.85)' : '#1A1714',
        sidebarIconAct:    isDark ? '#A78BFA' : '#3A6B4A',
        sidebarBorderCol:  isDark ? 'rgba(255,255,255,0.08)' : '#E8E4DC',
        sidebarUserMenuBg: isDark ? '#0D0D1A' : '#F8F7F5',
        sidebarUserMenuBorder: isDark ? 'rgba(255,255,255,0.1)' : '#E8E4DC',
        sidebarUserMenuShadow: isDark ? '0 -8px 24px rgba(0,0,0,0.5)' : '0 -8px 24px rgba(0,0,0,0.1)',
        headerBg:          isDark ? 'rgba(15,15,26,0.95)' : 'rgba(247,246,244,0.95)',
        headerBorder:      isDark ? '#1E1E30' : '#E0DDD6',
        cardBg:            isDark ? '#1A1A2E' : '#FFFFFF',
        cardBorder:        isDark ? '#2D2D42' : '#E0DDD6',
        cardShadow:        isDark ? '0 1px 4px rgba(0,0,0,0.4), 0 6px 20px rgba(0,0,0,0.3)' : '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.07)',
        cardHover:         isDark ? '#1F1F35' : '#F8F7F5',
        raisedBg:          isDark ? '#252538' : '#F0EAE4',
        textPrimary:       isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted:         isDark ? '#9B99B0' : 'var(--color-brand-muted)',
        textAccent:        isDark ? '#A78BFA' : 'var(--color-brand-accent)',
        primaryGrad:       'linear-gradient(135deg, #0C2F2F 0%, #145454 100%)',
        sectionLabel:      isDark ? 'rgba(255,255,255,0.35)' : 'rgba(26,23,20,0.38)',
        pastCardBg:        isDark ? '#14141F' : '#F5F3F0',
        pastCardBorder:    isDark ? '#232336' : '#E8E4DC',

    }

    const fullName = user?.fullName ?? user?.firstName ?? 'Teacher'
    const email = user?.primaryEmailAddress?.emailAddress ?? ''
    const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    const [classes, setClasses] = useState<Class[]>([])
    const [loading, setLoading] = useState(true)
    const [fetchError, setFetchError] = useState('')
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [showUserMenu, setShowUserMenu] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const userMenuRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node))
                setShowUserMenu(false)
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    useEffect(() => {
        getToken().then(token => {
            if (!token) return
            api.classes.list(token)
                .then(data => { setClasses(data); setLoading(false) })
                .catch(() => {
                    setFetchError('Failed to load classes. Check your connection and refresh.')
                    setLoading(false)
                })
        })
    }, [])

    const handleSignOut = async () => { await signOut(); navigate('/signin') }

    const activeClasses = classes.filter(c => !isClassPast(c))
    const pastClasses = classes.filter(c => isClassPast(c))

    const navItems = [
        { label: 'Dashboard', active: false, onClick: () => navigate('/'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></svg> },
        { label: 'My Classes', active: true, onClick: () => navigate('/classes'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg> },
        { label: 'Profile', active: false, onClick: () => navigate('/profile'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg> },
        { label: 'Settings', active: false, onClick: () => navigate('/settings'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l-.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg> },
        ...((user?.publicMetadata as { role?: string })?.role === 'admin' && !impersonation ? [{ label: 'Admin', active: false, onClick: () => navigate('/admin'), badge: adminBadge || undefined, icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg> }] : []),
    ]

    const sidebarStyle = { background: T.sidebarBg, borderRight: T.sidebarBorderR }

    const sidebarContents = (
        <>
            <div className="px-6 py-6 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-base flex-shrink-0" style={{ backgroundColor: 'var(--color-brand-accent)' }}>C</div>
                    <span className="text-lg font-black tracking-tight" style={{ fontFamily: 'var(--font-display)', color: T.sidebarText }}>ClassForge</span>
                </div>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {navItems.map(item => (
                    <button key={item.label} onClick={() => { setShowMobileMenu(false); item.onClick() }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
                        style={{ color: item.active ? T.sidebarText : T.sidebarTextMuted, backgroundColor: item.active ? T.sidebarActiveBg : 'transparent' }}
                        onMouseEnter={e => { if (!item.active) { e.currentTarget.style.backgroundColor = T.sidebarHoverBg; e.currentTarget.style.color = T.sidebarHoverCol } }}
                        onMouseLeave={e => { if (!item.active) { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.sidebarTextMuted } }}
                    >
                        <span style={{ color: item.active ? T.sidebarIconAct : 'inherit' }}>{item.icon}</span>
                        <span className="flex-1 text-left">{item.label}</span>
                        {'badge' in item && (item as { badge?: number }).badge ? (
                          <span className="ml-auto text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#ef4444', color: '#fff', minWidth: '18px', textAlign: 'center' }}>
                            {(item as { badge?: number }).badge}
                          </span>
                        ) : null}
                    </button>
                ))}
            </nav>

            <div className="px-3 py-4 border-t relative" style={{ borderColor: T.sidebarBorderCol }} ref={userMenuRef}>
                {showUserMenu && (
                    <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl overflow-hidden" style={{ backgroundColor: T.sidebarUserMenuBg, border: `1px solid ${T.sidebarUserMenuBorder}`, boxShadow: T.sidebarUserMenuShadow }}>
                        <div className="px-4 py-3 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                            <p className="text-xs font-bold truncate" style={{ color: T.sidebarText }}>{fullName}</p>
                            <p className="text-xs truncate mt-0.5" style={{ color: T.sidebarTextMuted2 }}>{email}</p>
                        </div>
                        <button onClick={handleSignOut} className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-all" style={{ color: '#F87171' }}
                            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(248,113,113,0.08)')}
                            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
                            Sign out
                        </button>
                    </div>
                )}
                <button onClick={() => setShowUserMenu(v => !v)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all"
                    style={{ color: T.sidebarTextMuted, backgroundColor: showUserMenu ? T.sidebarHoverBg : 'transparent' }}
                    onMouseEnter={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = T.sidebarHoverBg }}
                    onMouseLeave={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = 'transparent' }}>
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0" style={{ backgroundColor: 'var(--color-brand-accent)' }}>{initials}</div>
                    <div className="flex-1 min-w-0 text-left">
                        <p className="text-sm font-bold truncate" style={{ color: T.sidebarText }}>{fullName}</p>
                        <p className="text-xs truncate" style={{ color: T.sidebarTextMuted2 }}>{email}</p>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                        style={{ opacity: 0.4, transform: showUserMenu ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}>
                        <path d="M9 18l6-6-6-6" />
                    </svg>
                </button>
            </div>
        </>
    )

    function ClassCard({ cls, past }: { cls: Class; past?: boolean }) {
        const studentCount = cls.students?.length ?? 0
        const levelColor = LEVEL_COLORS[cls.level] ?? '#6B7280'
        const endDate = cls.end_date ? new Date(cls.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null
        const endedAt = cls.ended_at ? new Date(cls.ended_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null

        return (
            <button
                onClick={() => navigate(`/classes/${cls.id}`)}
                className="w-full text-left rounded-2xl p-5 transition-all duration-200 group"
                style={{
                    backgroundColor: past ? T.pastCardBg : T.cardBg,
                    boxShadow: past ? 'none' : T.cardShadow,
                    border: past ? `1px solid ${T.pastCardBorder}` : 'none',
                    opacity: past ? 0.75 : 1,
                }}
                onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                onMouseLeave={e => (e.currentTarget.style.opacity = past ? '0.75' : '1')}
            >
                <div className="flex items-start justify-between gap-3 mb-3">
                    <h3 className="font-bold text-sm leading-snug" style={{ color: T.textPrimary }}>{cls.name}</h3>
                    <span className="flex-shrink-0 text-xs font-bold px-2 py-0.5 rounded-md text-white" style={{ backgroundColor: levelColor }}>
                        {cls.level}
                    </span>
                </div>

                {cls.topic && (
                    <p className="text-xs mb-3 truncate" style={{ color: T.textAccent }}>{cls.topic}</p>
                )}

                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5" style={{ color: T.textMuted }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                            <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                        </svg>
                        <span className="text-xs">{studentCount} {studentCount === 1 ? 'student' : 'students'}</span>
                    </div>
                    {endedAt ? (
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: '#FEF3C7', color: '#92400E' }}>
                            Ended {endedAt}
                        </span>
                    ) : endDate ? (
                        <span className="text-xs" style={{ color: T.textMuted }}>Ends {endDate}</span>
                    ) : null}
                </div>
            </button>
        )
    }

    return (
        <>
            {showCreateModal && (
                <CreateClassModal
                    onClose={() => setShowCreateModal(false)}
                    onCreated={cls => { setClasses(prev => [cls, ...prev]); setShowCreateModal(false) }}
                />
            )}

            {/* Mobile sidebar overlay */}
            {showMobileMenu && (
                <div className="fixed inset-0 z-50 md:hidden">
                    <div className="absolute inset-0" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={() => setShowMobileMenu(false)} />
                    <aside className="absolute top-0 left-0 h-full w-64 flex flex-col" style={{ ...sidebarStyle, animation: 'drawerSlideIn 0.25s ease-out' }} onClick={e => e.stopPropagation()}>
                        {sidebarContents}
                    </aside>
                </div>
            )}

            <div className="flex h-screen overflow-hidden" style={{ backgroundColor: T.mainBg, fontFamily: 'var(--font-body)' }}>
                {/* Desktop sidebar */}
                <aside className="hidden md:flex w-64 flex-shrink-0 flex-col h-full" style={sidebarStyle}>
                    {sidebarContents}
                </aside>

                <main className="flex-1 flex flex-col overflow-y-auto">
                    {/* Header */}
                    <header
                        className="sticky top-0 z-10 flex items-center justify-between px-4 md:px-8 py-4 border-b"
                        style={{ backgroundColor: T.headerBg, backdropFilter: 'blur(8px)', borderColor: T.headerBorder }}
                    >
                        <div className="flex items-center gap-3">
                            <button
                                className="md:hidden p-2 rounded-lg transition-colors"
                                style={{ color: T.textMuted }}
                                onClick={() => setShowMobileMenu(true)}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.raisedBg)}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                            >
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
                                </svg>
                            </button>
                            <h1 className="text-xl font-bold" style={{ color: T.textPrimary, fontFamily: 'var(--font-display)' }}>My Classes</h1>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={toggleTheme}
                                className="w-9 h-9 rounded-xl flex items-center justify-center transition-all"
                                style={{ color: T.textMuted }}
                                onMouseEnter={e => { e.currentTarget.style.backgroundColor = T.raisedBg; e.currentTarget.style.color = T.textPrimary }}
                                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                            >
                                {isDark
                                    ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>
                                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
                                }
                            </button>
                            <button
                                onClick={() => setShowCreateModal(true)}
                                className="flex items-center gap-2 py-2 px-4 rounded-xl text-white text-sm font-bold transition-all hover:shadow-lg hover:-translate-y-px active:translate-y-0"
                                style={{ background: T.primaryGrad }}
                            >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                                <span className="hidden sm:inline">New Class</span>
                                <span className="sm:hidden">New</span>
                            </button>
                        </div>
                    </header>

                    <div className="px-4 md:px-8 py-6 space-y-8">
                        {loading ? (
                            <div className="flex items-center justify-center py-20">
                                <div className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: T.textAccent, borderTopColor: 'transparent' }} />
                            </div>
                        ) : (
                            <>
                                {fetchError && (
                                    <div
                                        className="rounded-2xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                                        style={{
                                            backgroundColor: isDark ? '#4c1d1d' : '#fee2e2',
                                            color: isDark ? '#ffeaea' : '#7f1d1d',
                                            border: `1px solid ${isDark ? '#661010' : '#fecaca'}`,
                                        }}
                                    >
                                        <p className="text-sm font-medium">{fetchError}</p>
                                        <button
                                            onClick={() => window.location.reload()}
                                            className="text-sm font-bold px-4 py-2 rounded-xl transition-all"
                                            style={{
                                                backgroundColor: isDark ? '#b91c1c' : '#dc2626',
                                                color: '#fff',
                                            }}
                                        >
                                            Retry
                                        </button>
                                    </div>
                                )}
                                {/* Active classes */}
                                <section>
                                    <div className="flex items-center gap-2 mb-4">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                                        <h2 className="text-xs font-bold uppercase tracking-widest" style={{ color: T.sectionLabel }}>
                                            Active — {activeClasses.length}
                                        </h2>
                                    </div>
                                    {activeClasses.length === 0 ? (
                                        <div
                                            className="rounded-2xl border-2 border-dashed flex flex-col items-center justify-center py-14 gap-3"
                                            style={{ borderColor: T.cardBorder }}
                                        >
                                            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted, opacity: 0.5 }}>
                                                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                                            </svg>
                                            <p className="text-sm font-medium" style={{ color: T.textMuted }}>No active classes yet</p>
                                            <button
                                                onClick={() => setShowCreateModal(true)}
                                                className="text-sm font-bold px-4 py-2 rounded-xl text-white transition-all hover:shadow-md hover:-translate-y-px"
                                                style={{ background: T.primaryGrad }}
                                            >
                                                Create your first class
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                            {activeClasses.map(cls => (
                                                <ClassCard key={cls.id} cls={cls} />
                                            ))}
                                        </div>
                                    )}
                                </section>

                                {/* Past classes */}
                                {pastClasses.length > 0 && (
                                    <section>
                                        <div className="flex items-center gap-2 mb-4">
                                            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                                            <h2 className="text-xs font-bold uppercase tracking-widest" style={{ color: T.sectionLabel }}>
                                                Past — {pastClasses.length}
                                            </h2>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                            {pastClasses.map(cls => (
                                                <ClassCard key={cls.id} cls={cls} past />
                                            ))}
                                        </div>
                                    </section>
                                )}
                            </>
                        )}
                    </div>
                </main>
            </div>
        </>
    )
}
