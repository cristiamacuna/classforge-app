import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUser, useAuth, useClerk } from '@clerk/react'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import { useAdminNotifications } from '../hooks/useAdminNotifications'
import { api } from '../lib/api'
import type { Class, Exam, GeneratedResource } from '../lib/api'

const STATUS_LABELS: Record<string, string> = {
    pending_review: 'Pending Review',
    pending:        'Pending',
    processing:     'Processing',
    completed:      'Completed',
    failed:         'Failed',
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
    pending_review: { bg: '#FEF3C7', text: '#92400E' },
    pending:        { bg: '#EDE9FE', text: '#5B21B6' },
    processing:     { bg: '#DBEAFE', text: '#1E40AF' },
    completed:      { bg: '#D1FAE5', text: '#065F46' },
    failed:         { bg: '#FEE2E2', text: '#991B1B' },
}

type ExamWithClass = Exam & { className: string }
type ResourceWithClass = GeneratedResource & { className: string }

export default function Profile() {
    const { isDark, toggle: toggleTheme } = useTheme()
    const { impersonation } = useImpersonation()
    const { total: adminBadge } = useAdminNotifications()
    const navigate = useNavigate()
    const { user } = useUser()
    const { signOut } = useClerk()
    const { getToken } = useAuth()

    const T = {
        mainBg:           isDark ? '#0F0F1A' : 'var(--color-brand-cream)',
        sidebarBg:        isDark ? 'linear-gradient(160deg, #0A0A14 0%, #10101E 100%)' : '#FFFFFF',
        sidebarBorderR:   isDark ? 'none' : '1px solid #E8E4DC',
        sidebarText:      isDark ? 'rgba(255,255,255,0.9)' : '#1A1714',
        sidebarTextMuted: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(26,23,20,0.42)',
        sidebarTextMuted2:isDark ? 'rgba(255,255,255,0.35)' : 'rgba(26,23,20,0.32)',
        sidebarActiveBg:  isDark ? 'rgba(255,255,255,0.12)' : 'rgba(58,107,74,0.1)',
        sidebarHoverBg:   isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)',
        sidebarHoverCol:  isDark ? 'rgba(255,255,255,0.85)' : '#1A1714',
        sidebarIconAct:   isDark ? '#A78BFA' : '#3A6B4A',
        sidebarBorderCol: isDark ? 'rgba(255,255,255,0.08)' : '#E8E4DC',
        sidebarUserMenuBg:isDark ? '#0D0D1A' : '#F8F7F5',
        sidebarUserMenuBorder: isDark ? 'rgba(255,255,255,0.1)' : '#E8E4DC',
        sidebarUserMenuShadow: isDark ? '0 -8px 24px rgba(0,0,0,0.5)' : '0 -8px 24px rgba(0,0,0,0.1)',
        headerBg:         isDark ? 'rgba(15,15,26,0.95)' : 'rgba(247,246,244,0.95)',
        headerBorder:     isDark ? '#1E1E30' : '#E0DDD6',
        headerText:       isDark ? '#E8E6F0' : '#1A1714',
        cardBg:           isDark ? '#1A1A2E' : '#FFFFFF',
        cardBorder:       isDark ? '#2D2D42' : '#E0DDD6',
        raisedBg:         isDark ? '#252538' : '#F0EAE4',
        raisedHover:      isDark ? '#2D2D42' : '#E8E0D6',
        textPrimary:      isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted:        isDark ? '#9B99B0' : 'var(--color-brand-muted)',
        textAccent:       isDark ? '#A78BFA' : 'var(--color-brand-accent)',
        badgeBg:          isDark ? '#252538' : '#EEF0EB',
        badgeText:        isDark ? '#9B89F5' : '#3A6B4A',
    }

    const fullName = user?.fullName ?? user?.firstName ?? 'Teacher'
    const email = user?.primaryEmailAddress?.emailAddress ?? ''
    const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    const [showUserMenu, setShowUserMenu] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const userMenuRef = useRef<HTMLDivElement>(null)

    const [classes, setClasses] = useState<Class[]>([])
    const [totalStudents, setTotalStudents] = useState<number | null>(null)
    const [totalExams, setTotalExams] = useState<number | null>(null)
    const [totalPresentations, setTotalPresentations] = useState<number | null>(null)
    const [recentExams, setRecentExams] = useState<ExamWithClass[]>([])
    const [recentPresentations, setRecentPresentations] = useState<ResourceWithClass[]>([])
    const [statsLoading, setStatsLoading] = useState(true)

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setShowUserMenu(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    useEffect(() => {
        const fetch = async () => {
            const token = await getToken()
            if (!token) return
            let data: Class[] = []
            try {
                data = await api.classes.list(token)
                setClasses(data)
                setTotalStudents(data.reduce((sum, c) => sum + (c.students?.length ?? 0), 0))
            } catch {
                setClasses([])
                setTotalStudents(0)
            }
            if (!data.length) {
                setTotalExams(0)
                setTotalPresentations(0)
                setStatsLoading(false)
                return
            }
            const [examResults, presResults] = await Promise.all([
                Promise.allSettled(data.map(c => api.exams.list(token, c.id).then(exams => exams.map(e => ({ ...e, className: c.name }))))),
                Promise.allSettled(data.map(c => api.presentations.list(token, c.id).then(rs => rs.map(r => ({ ...r, className: c.name }))))),
            ])
            const allExams: ExamWithClass[] = examResults
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<ExamWithClass[]>).value)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            const allPres: ResourceWithClass[] = presResults
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<ResourceWithClass[]>).value)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            setTotalExams(allExams.length)
            setTotalPresentations(allPres.length)
            setRecentExams(allExams.slice(0, 4))
            setRecentPresentations(allPres.slice(0, 4))
            setStatsLoading(false)
        }
        fetch()
    }, [])

    const handleSignOut = async () => { await signOut(); navigate('/signin') }

    const memberSince = (() => {
        const d = user?.createdAt
        if (!d) return ''
        const date = typeof d === 'number' ? new Date(d) : new Date(d)
        return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    })()

    const navItems = [
        {
            label: 'Dashboard',
            active: false,
            onClick: () => navigate('/'),
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
                    <rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" />
                </svg>
            ),
        },
        {
            label: 'My Classes',
            active: false,
            onClick: () => navigate('/classes'),
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
            ),
        },
        {
            label: 'Profile',
            active: true,
            onClick: () => navigate('/profile'),
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
            ),
        },
        {
            label: 'Settings',
            active: false,
            onClick: () => navigate('/settings'),
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
            ),
        },
        ...((user?.publicMetadata as { role?: string })?.role === 'admin' && !impersonation ? [{ label: 'Admin', active: false, onClick: () => navigate('/admin'), badge: adminBadge || undefined, icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg> }] : []),
    ]

    const formatDate = (iso: string) =>
        new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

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
                    <button
                        key={item.label}
                        onClick={() => { setShowMobileMenu(false); item.onClick() }}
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

    const statCards = [
        { label: 'Total Classes', value: statsLoading ? null : classes.length },
        { label: 'Total Students', value: statsLoading ? null : totalStudents },
        { label: 'Oral Exams', value: statsLoading ? null : totalExams },
        { label: 'Presentations', value: statsLoading ? null : totalPresentations },
    ]

    return (
        <>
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
                        {/* Hamburger – mobile only */}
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
                        <h1 className="text-xl font-bold" style={{ color: T.textPrimary }}>Profile</h1>
                    </div>
                    <button
                        onClick={toggleTheme}
                        className="w-9 h-9 rounded-xl flex items-center justify-center transition-all"
                        style={{ color: T.textMuted, backgroundColor: 'transparent' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = T.raisedBg; e.currentTarget.style.color = T.textPrimary }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                    >
                        {isDark ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="5" />
                                <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
                                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                                <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
                                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                            </svg>
                        ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                            </svg>
                        )}
                    </button>
                </header>

                {/* Body */}
                <div className="px-6 md:px-10 py-8 space-y-8">

                    {/* Profile hero card */}
                    <div
                        className="rounded-2xl border p-6 flex items-center gap-6"
                        style={{ backgroundColor: T.cardBg, borderColor: T.cardBorder }}
                    >
                        <div
                            className="w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden"
                            style={{ backgroundColor: '#0C2F2F' }}
                        >
                            {user?.imageUrl ? (
                                <img src={user.imageUrl} alt={fullName} className="w-full h-full object-cover" />
                            ) : (
                                <span className="text-white text-xl font-bold">{initials}</span>
                            )}
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-xl font-bold truncate" style={{ color: T.textPrimary }}>{fullName}</h1>
                            <p className="text-sm mt-0.5 truncate" style={{ color: T.textMuted }}>{email}</p>
                            {memberSince && (
                                <p className="text-xs mt-1" style={{ color: T.textMuted }}>Member since {memberSince}</p>
                            )}
                        </div>
                    </div>

                    {/* Stats row */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {statCards.map(s => (
                            <div
                                key={s.label}
                                className="rounded-2xl border p-4"
                                style={{ backgroundColor: T.cardBg, borderColor: T.cardBorder }}
                            >
                                <p className="text-2xl font-bold" style={{ color: T.textAccent }}>
                                    {s.value === null ? '—' : s.value}
                                </p>
                                <p className="text-xs mt-1" style={{ color: T.textMuted }}>{s.label}</p>
                            </div>
                        ))}
                    </div>

                    {/* Recent Exams */}
                    <div
                        className="rounded-2xl border"
                        style={{ backgroundColor: T.cardBg, borderColor: T.cardBorder }}
                    >
                        <div className="px-6 py-4 border-b" style={{ borderColor: T.cardBorder }}>
                            <h2 className="text-xs font-semibold uppercase tracking-widest" style={{ color: T.textMuted }}>Recent Exams</h2>
                        </div>
                        {statsLoading ? (
                            <div className="divide-y" style={{ borderColor: T.cardBorder }}>
                                {[1, 2, 3].map(i => (
                                    <div key={i} className="px-6 py-3.5 flex items-center justify-between">
                                        <div className="h-3.5 rounded-full animate-pulse w-40" style={{ backgroundColor: T.raisedBg }} />
                                        <div className="h-3.5 rounded-full animate-pulse w-16" style={{ backgroundColor: T.raisedBg }} />
                                    </div>
                                ))}
                            </div>
                        ) : recentExams.length === 0 ? (
                            <div className="px-6 py-8 text-center text-sm" style={{ color: T.textMuted }}>No exams yet</div>
                        ) : (
                            <div className="divide-y" style={{ borderColor: T.cardBorder }}>
                                {recentExams.map(exam => {
                                    const sc = STATUS_COLORS[exam.status] ?? { bg: '#F3F4F6', text: '#374151' }
                                    return (
                                        <button
                                            key={exam.id}
                                            onClick={() => navigate(`/classes/${exam.class_id}?tab=oral-exams`)}
                                            className="w-full flex items-center justify-between px-6 py-3.5 text-left transition-colors"
                                            onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.raisedBg)}
                                            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span className="text-sm font-medium truncate" style={{ color: T.textPrimary }}>{exam.title}</span>
                                                <span
                                                    className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                                                    style={{ backgroundColor: T.badgeBg, color: T.badgeText }}
                                                >
                                                    {exam.className}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-3 flex-shrink-0 ml-3">
                                                <span
                                                    className="text-xs px-2 py-0.5 rounded-full font-medium"
                                                    style={{ backgroundColor: sc.bg, color: sc.text }}
                                                >
                                                    {STATUS_LABELS[exam.status] ?? exam.status}
                                                </span>
                                                <span className="text-xs" style={{ color: T.textMuted }}>{formatDate(exam.created_at)}</span>
                                            </div>
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* Recent Presentations */}
                    <div
                        className="rounded-2xl border"
                        style={{ backgroundColor: T.cardBg, borderColor: T.cardBorder }}
                    >
                        <div className="px-6 py-4 border-b" style={{ borderColor: T.cardBorder }}>
                            <h2 className="text-xs font-semibold uppercase tracking-widest" style={{ color: T.textMuted }}>Recent Presentations</h2>
                        </div>
                        {statsLoading ? (
                            <div className="divide-y" style={{ borderColor: T.cardBorder }}>
                                {[1, 2, 3].map(i => (
                                    <div key={i} className="px-6 py-3.5 flex items-center justify-between">
                                        <div className="h-3.5 rounded-full animate-pulse w-40" style={{ backgroundColor: T.raisedBg }} />
                                        <div className="h-3.5 rounded-full animate-pulse w-16" style={{ backgroundColor: T.raisedBg }} />
                                    </div>
                                ))}
                            </div>
                        ) : recentPresentations.length === 0 ? (
                            <div className="px-6 py-8 text-center text-sm" style={{ color: T.textMuted }}>No presentations yet</div>
                        ) : (
                            <div className="divide-y" style={{ borderColor: T.cardBorder }}>
                                {recentPresentations.map(res => (
                                    <button
                                        key={res.id}
                                        onClick={() => navigate(`/classes/${res.class_id}`)}
                                        className="w-full flex items-center justify-between px-6 py-3.5 text-left transition-colors"
                                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.raisedBg)}
                                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span className="text-sm font-medium truncate" style={{ color: T.textPrimary }}>{res.topic}</span>
                                            <span
                                                className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                                                style={{ backgroundColor: T.badgeBg, color: T.badgeText }}
                                            >
                                                {res.className}
                                            </span>
                                        </div>
                                        <span className="text-xs flex-shrink-0 ml-3" style={{ color: T.textMuted }}>{formatDate(res.created_at)}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                </div>
            </main>
        </div>
        </>
    )
}
