import { Fragment, useEffect, useState } from 'react'
import { useAuth, useUser } from '@clerk/react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import ReactMarkdown from 'react-markdown'
import { adminApi, whatsNewApi } from '../lib/api'
import type { AdminStats, AdminTeacher, FeedbackItem, TeacherUsageSummary, TeacherUsageBreakdown } from '../lib/api'
import { useAdminNotifications } from '../hooks/useAdminNotifications'

type Tab = 'overview' | 'teachers' | 'feedback' | 'usage' | 'whats-new'

const CLOSE_STATUSES = [
  { value: 'implemented', label: 'Implemented', color: '#16a34a', darkColor: '#4ade80' },
  { value: 'dismissed',   label: 'Dismissed',   color: '#6b7280', darkColor: '#9ca3af' },
  { value: 'wont_fix',    label: "Won't Fix",    color: '#d97706', darkColor: '#fcd34d' },
]

const STATUS_BADGE: Record<string, { bg: string; darkBg: string; color: string; darkColor: string; label: string }> = {
  open:        { bg: '#dcfce7', darkBg: '#14532d', color: '#16a34a', darkColor: '#4ade80', label: 'Open' },
  reviewed:    { bg: '#dbeafe', darkBg: '#1e3a5f', color: '#2563eb', darkColor: '#93c5fd', label: 'Reviewed' },
  implemented: { bg: '#d1fae5', darkBg: '#064e3b', color: '#059669', darkColor: '#34d399', label: 'Implemented' },
  dismissed:   { bg: '#f3f4f6', darkBg: '#374151', color: '#6b7280', darkColor: '#9ca3af', label: 'Dismissed' },
  wont_fix:    { bg: '#fef3c7', darkBg: '#78350f', color: '#d97706', darkColor: '#fcd34d', label: "Won't Fix" },
  closed:      { bg: '#f3f4f6', darkBg: '#374151', color: '#6b7280', darkColor: '#9ca3af', label: 'Closed' },
}

const CATEGORY_STYLES: Record<string, { bg: string; darkBg: string; color: string; darkColor: string }> = {
  bug:     { bg: '#fee2e2', darkBg: '#7f1d1d', color: '#dc2626', darkColor: '#fca5a5' },
  feature: { bg: '#dbeafe', darkBg: '#1e3a5f', color: '#2563eb', darkColor: '#93c5fd' },
  general: { bg: '#f3f4f6', darkBg: '#374151', color: '#6b7280', darkColor: '#9ca3af' },
  other:   { bg: '#fef3c7', darkBg: '#78350f', color: '#d97706', darkColor: '#fcd34d' },
}

export default function AdminPage() {
  const { getToken } = useAuth()
  const { user } = useUser()
  const { isDark } = useTheme()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { start: startImpersonation } = useImpersonation()
  const { refetch: refetchNotifications } = useAdminNotifications()
  const tab = (searchParams.get('tab') as Tab) || 'overview'
  const setTab = (t: Tab) => setSearchParams({ tab: t }, { replace: true })
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [teachers, setTeachers] = useState<AdminTeacher[]>([])
  const [feedback, setFeedback] = useState<FeedbackItem[]>([])
  const [loading, setLoading] = useState(true)
  const [feedbackFilter, setFeedbackFilter] = useState<string>('all')
  const [usageSummary, setUsageSummary] = useState<TeacherUsageSummary[]>([])
  const [expandedUsageClerkId, setExpandedUsageClerkId] = useState<string | null>(null)
  const [usageBreakdown, setUsageBreakdown] = useState<TeacherUsageBreakdown[]>([])

  const MINI_FEATURES = new Set(['agent', 'speaker_inference'])
  const calcCost = (promptTokens: number, completionTokens: number, audioSeconds: number, feature?: string) => {
    const mini = feature !== undefined && MINI_FEATURES.has(feature)
    return (promptTokens / 1_000_000) * (mini ? 0.15 : 2.50) +
      (completionTokens / 1_000_000) * (mini ? 0.60 : 10.00) +
      (audioSeconds / 3600) * 0.18
  }
  const fmtCost = (n: number) => n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`
  const [closingId, setClosingId] = useState<string | null>(null)
  const [showMobileSidebar, setShowMobileSidebar] = useState(false)

  // What's New state
  const [wnVersion, setWnVersion] = useState('')
  const [wnContent, setWnContent] = useState('')
  const [wnPublished, setWnPublished] = useState(true)
  const [wnSaving, setWnSaving] = useState(false)
  const [wnSaved, setWnSaved] = useState(false)
  const [wnError, setWnError] = useState('')

  const role = (user?.publicMetadata as { role?: string })?.role
  if (role !== 'admin') return <Navigate to="/" />

  const T = {
    pageBg:    isDark ? '#0e0c0b' : '#f5f0ea',
    cardBg:    isDark ? '#1a1614' : '#ffffff',
    raisedBg:  isDark ? '#221e1c' : '#faf6f1',
    border:    isDark ? '#332e2a' : '#e5ddd4',
    text:      isDark ? '#f0e8e0' : '#1a1412',
    textMuted: isDark ? '#9c8e82' : '#6b5e54',
    textFaint: isDark ? '#5c504a' : '#b0a49c',
    accent:    isDark ? '#a78bfa' : '#3a6b4a',
    accentBg:  isDark ? 'rgba(167,139,250,0.1)' : 'rgba(58,107,74,0.08)',
    newBg:     isDark ? 'rgba(251,191,36,0.12)' : 'rgba(251,191,36,0.15)',
    newColor:  isDark ? '#fcd34d' : '#d97706',
    shadow:    isDark ? '0 1px 3px rgba(0,0,0,0.4)' : '0 1px 3px rgba(0,0,0,0.08)',
    shadowLg:  isDark ? '0 4px 20px rgba(0,0,0,0.5)' : '0 4px 20px rgba(0,0,0,0.08)',
  }

  useEffect(() => {
    async function load() {
      const token = await getToken()
      if (!token) return
      try {
        const [s, t, f, u] = await Promise.all([
          adminApi.stats(token),
          adminApi.teachers(token),
          adminApi.feedback.list(token),
          adminApi.usage(token),
        ])
        setStats(s)
        setTeachers(t)
        setFeedback(f)
        setUsageSummary(u ?? [])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [getToken])

  async function handleImpersonate(t: AdminTeacher) {
    await startImpersonation(t.clerk_id, t.full_name)
    navigate('/')
  }

  async function handleMarkSeen(clerkId: string) {
    const token = await getToken()
    if (!token) return
    await adminApi.markTeacherSeen(token, clerkId)
    setTeachers(prev => prev.map(t =>
      t.clerk_id === clerkId ? { ...t, admin_seen_at: new Date().toISOString() } : t
    ))
    refetchNotifications()
  }

  async function handleMarkAllSeen() {
    const token = await getToken()
    if (!token) return
    await Promise.all(newTeachers.map(t => adminApi.markTeacherSeen(token, t.clerk_id)))
    setTeachers(prev => prev.map(t => ({
      ...t,
      admin_seen_at: t.admin_seen_at ?? new Date().toISOString(),
    })))
    refetchNotifications()
  }

  async function handleFeedbackStatus(id: string, status: string) {
    const token = await getToken()
    if (!token) return
    const updated = await adminApi.feedback.update(token, id, { status })
    setFeedback(prev => prev.map(f => f.id === id ? updated : f))
    setClosingId(null)
    refetchNotifications()
  }

  const filteredFeedback = feedbackFilter === 'all'
    ? feedback
    : feedback.filter(f => f.status === feedbackFilter)

  const newTeachers = teachers.filter(t => !t.admin_seen_at)
  const openFeedback = feedback.filter(f => f.status === 'open').length


  const statCards = stats ? [
    { label: 'Teachers', value: stats.total_teachers, icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>, gradient: isDark ? 'linear-gradient(135deg,#3b2f6e,#1e193a)' : 'linear-gradient(135deg,#ede9fe,#ddd6fe)', iconColor: isDark ? '#a78bfa' : '#7c3aed' },
    { label: 'Classes', value: stats.total_classes, icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>, gradient: isDark ? 'linear-gradient(135deg,#14532d,#052e16)' : 'linear-gradient(135deg,#dcfce7,#bbf7d0)', iconColor: isDark ? '#4ade80' : '#16a34a' },
    { label: 'Students', value: stats.total_students, icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>, gradient: isDark ? 'linear-gradient(135deg,#1e3a5f,#0c1a2e)' : 'linear-gradient(135deg,#dbeafe,#bfdbfe)', iconColor: isDark ? '#60a5fa' : '#2563eb' },
    { label: 'Open Feedback', value: stats.open_feedback, icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>, gradient: isDark ? 'linear-gradient(135deg,#78350f,#451a03)' : 'linear-gradient(135deg,#fef3c7,#fde68a)', iconColor: isDark ? '#fcd34d' : '#d97706' },
  ] : []

  const sidebarBg = isDark ? 'linear-gradient(160deg, #0A0A14 0%, #10101E 100%)' : '#FFFFFF'
  const sidebarBorder = isDark ? 'none' : '1px solid #E8E4DC'
  const sidebarText = isDark ? 'rgba(255,255,255,0.9)' : '#1A1714'
  const sidebarTextMuted = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(26,23,20,0.42)'
  const sidebarActiveBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(58,107,74,0.1)'
  const sidebarHoverBg = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)'
  const sidebarHoverCol = isDark ? 'rgba(255,255,255,0.85)' : '#1A1714'
  const sidebarIconAct = isDark ? '#A78BFA' : '#3A6B4A'
  const sidebarBorderCol = isDark ? 'rgba(255,255,255,0.08)' : '#E8E4DC'

  const sideNavItems = [
    {
      key: 'overview' as Tab,
      label: 'Overview',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
    },
    {
      key: 'teachers' as Tab,
      label: 'Teachers',
      badge: newTeachers.length || undefined,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
    },
    {
      key: 'feedback' as Tab,
      label: 'Feedback',
      badge: openFeedback || undefined,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
    },
    {
      key: 'usage' as Tab,
      label: 'Usage',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
    },
    {
      key: 'whats-new' as Tab,
      label: "What's New",
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>,
    },
  ]

  return (
    <div className="flex flex-col md:flex-row h-screen" style={{ background: T.pageBg }}>
      {/* Sidebar */}
      <aside
        className={`flex flex-col w-64 flex-shrink-0 h-full transition-transform duration-300 ease-in-out transform fixed inset-y-0 left-0 z-40 ${showMobileSidebar ? 'translate-x-0' : '-translate-x-full'} md:relative md:translate-x-0 md:inset-auto`}
        style={{ background: sidebarBg, borderRight: sidebarBorder }}
      >
        <div className="px-6 py-6 border-b flex items-center justify-between" style={{ borderColor: sidebarBorderCol }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-base flex-shrink-0" style={{ backgroundColor: 'var(--color-brand-accent)' }}>C</div>
            <span className="text-lg font-black tracking-tight" style={{ fontFamily: 'var(--font-display)', color: sidebarText }}>ClassForge</span>
          </div>
          <button
            onClick={() => setShowMobileSidebar(false)}
            className="md:hidden text-sm font-bold text-black/60 transition hover:text-black"
            aria-label="Close sidebar"
            style={{ color: sidebarTextMuted }}
          >
            ✕
          </button>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {sideNavItems.map(item => (
            <button
              key={item.key}
              onClick={() => { setTab(item.key); setShowMobileSidebar(false) }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
              style={{ color: tab === item.key ? sidebarText : sidebarTextMuted, backgroundColor: tab === item.key ? sidebarActiveBg : 'transparent' }}
              onMouseEnter={e => { if (tab !== item.key) { e.currentTarget.style.backgroundColor = sidebarHoverBg; e.currentTarget.style.color = sidebarHoverCol } }}
              onMouseLeave={e => { if (tab !== item.key) { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = sidebarTextMuted } }}
            >
              <span style={{ color: tab === item.key ? sidebarIconAct : 'inherit' }}>{item.icon}</span>
              <span className="flex-1 text-left">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="ml-auto text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#ef4444', color: '#fff', minWidth: '18px', textAlign: 'center' }}>{item.badge}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="px-3 pb-4">
          <button
            onClick={() => { navigate('/'); setShowMobileSidebar(false) }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ color: sidebarTextMuted }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = sidebarHoverBg; e.currentTarget.style.color = sidebarHoverCol }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = sidebarTextMuted }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
            Dashboard
          </button>
        </div>
      </aside>
      {showMobileSidebar && (
        <div
          className="fixed inset-0 bg-black/40 z-30 md:hidden"
          onClick={() => setShowMobileSidebar(false)}
        />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b md:hidden" style={{ background: T.pageBg, borderColor: T.border }}>
          <button
            type="button"
            onClick={() => setShowMobileSidebar(true)}
            aria-label="Open sidebar"
            className="text-xl font-bold"
            style={{ color: T.textMuted }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full" style={{ background: T.accentBg, color: T.accent }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Admin
          </div>
        </div>
        {/* Header — desktop only */}
        <div className="hidden md:flex flex-shrink-0 items-center justify-between px-8 py-4 border-b" style={{ background: T.pageBg, borderColor: T.border }}>
          <h1 className="text-xl font-black" style={{ color: T.text, fontFamily: 'var(--font-display)' }}>Platform Dashboard</h1>
          <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full" style={{ background: T.accentBg, color: T.accent }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Admin
          </div>
        </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 md:px-8 md:py-8">

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: T.accent, borderTopColor: 'transparent' }} />
          </div>
        ) : (
          <>
            {/* Overview */}
            {tab === 'overview' && (
              <div className="flex flex-col gap-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {statCards.map(({ label, value, icon, gradient, iconColor }) => (
                    <div key={label} className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: T.cardBg, borderColor: T.border, boxShadow: T.shadow }}>
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: gradient, color: iconColor }}>{icon}</div>
                      <div>
                        <p className="text-3xl font-black" style={{ color: T.text }}>{value}</p>
                        <p className="text-xs font-medium mt-0.5" style={{ color: T.textMuted }}>{label}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-2xl border p-5" style={{ background: T.cardBg, borderColor: T.border }}>
                  <p className="text-xs font-semibold mb-4 uppercase tracking-wider" style={{ color: T.textFaint }}>Quick Actions</p>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: 'View all teachers', sub: `${newTeachers.length} new`, onClick: () => setTab('teachers'), icon: '👥' },
                      { label: 'Review open feedback', sub: `${openFeedback} awaiting review`, onClick: () => setTab('feedback'), icon: '💬' },
                    ].map(({ label, sub, onClick, icon }) => (
                      <button key={label} onClick={onClick} className="flex items-center gap-3 p-4 rounded-xl border text-left transition hover:opacity-80" style={{ background: T.raisedBg, borderColor: T.border }}>
                        <span className="text-xl">{icon}</span>
                        <div>
                          <p className="text-sm font-semibold" style={{ color: T.text }}>{label}</p>
                          <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{sub}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Teachers */}
            {tab === 'teachers' && (
              <div className="rounded-2xl border overflow-hidden" style={{ borderColor: T.border, boxShadow: T.shadowLg }}>
                <div className="px-5 py-4 border-b flex items-center justify-between" style={{ background: T.raisedBg, borderColor: T.border }}>
                  <p className="text-sm font-semibold" style={{ color: T.text }}>All Teachers</p>
                  <div className="flex items-center gap-3">
                    {newTeachers.length > 0 && (
                      <>
                        <span className="text-xs font-semibold px-2 py-1 rounded-full" style={{ background: T.newBg, color: T.newColor }}>
                          {newTeachers.length} new
                        </span>
                        <button
                          onClick={handleMarkAllSeen}
                          className="text-xs px-2.5 py-1 rounded-lg font-semibold transition hover:opacity-80 flex-shrink-0"
                          style={{ background: T.accentBg, color: T.accent }}
                        >
                          Mark all seen
                        </button>
                      </>
                    )}
                    <p className="text-xs" style={{ color: T.textMuted }}>{teachers.length} total</p>
                  </div>
                </div>
                  {teachers.length === 0 ? (
                  <div className="py-16 text-center"><p className="text-sm" style={{ color: T.textMuted }}>No teachers yet.</p></div>
                ) : (
                  teachers.map((t, i) => {
                    const isNew = !t.admin_seen_at
                    return (
                      <div
                        key={t.id}
                        className="flex flex-wrap items-center gap-4 px-3 md:px-5 py-4 border-b transition"
                        style={{ background: isNew ? (isDark ? 'rgba(251,191,36,0.05)' : 'rgba(251,191,36,0.04)') : (i % 2 === 0 ? T.cardBg : T.raisedBg), borderColor: T.border }}
                      >
                        <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-black flex-shrink-0"
                          style={{ background: isDark ? '#3b2f6e' : '#ede9fe', color: isDark ? '#a78bfa' : '#7c3aed' }}>
                          {t.full_name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold truncate" style={{ color: T.text }}>{t.full_name}</p>
                            {isNew && (
                              <span className="text-xs font-bold px-1.5 py-0.5 rounded-full flex-shrink-0" style={{ background: T.newBg, color: T.newColor }}>NEW</span>
                            )}
                          </div>
                          <p className="text-xs truncate" style={{ color: T.textMuted }}>{t.email}</p>
                        </div>
                        <div className="hidden sm:flex text-xs px-2.5 py-1 rounded-full font-medium flex-shrink-0" style={{ background: T.raisedBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                          {t.classes?.length ?? 0} {(t.classes?.length ?? 0) === 1 ? 'class' : 'classes'}
                        </div>
                        <p className="hidden sm:block text-xs flex-shrink-0" style={{ color: T.textFaint }}>{new Date(t.created_at).toLocaleDateString()}</p>
                        <div className="flex gap-2 ml-auto">
                          {isNew && (
                            <button onClick={() => handleMarkSeen(t.clerk_id)}
                              className="text-xs px-3 py-1.5 rounded-lg font-semibold transition hover:opacity-80 flex-shrink-0"
                              style={{ background: T.newBg, color: T.newColor }}>
                              Mark seen
                            </button>
                          )}
                          <button onClick={() => handleImpersonate(t)}
                            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition hover:opacity-80 flex-shrink-0"
                            style={{ background: T.accentBg, color: T.accent }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                            Impersonate
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            )}

            {/* Feedback */}
            {tab === 'feedback' && (
              <div className="flex flex-col gap-4">
                <div className="flex gap-2 flex-wrap">
                  {['all', 'open', 'reviewed', 'implemented', 'dismissed', 'wont_fix'].map(s => (
                    <button key={s} onClick={() => setFeedbackFilter(s)}
                      className="text-xs px-3 py-1.5 rounded-full font-medium transition"
                      style={{ background: feedbackFilter === s ? T.accentBg : T.raisedBg, color: feedbackFilter === s ? T.accent : T.textMuted, border: `1px solid ${feedbackFilter === s ? T.accent + '40' : T.border}` }}>
                      {STATUS_BADGE[s]?.label ?? s.charAt(0).toUpperCase() + s.slice(1)}
                      {s === 'open' && openFeedback ? ` · ${openFeedback}` : ''}
                    </button>
                  ))}
                </div>

                {filteredFeedback.length === 0 ? (
                  <div className="rounded-2xl border py-16 text-center" style={{ background: T.cardBg, borderColor: T.border }}>
                    <p className="text-sm" style={{ color: T.textMuted }}>No feedback here.</p>
                  </div>
                ) : (
                  filteredFeedback.map(fb => {
                    const cat = CATEGORY_STYLES[fb.category] ?? CATEGORY_STYLES.general
                    const stat = STATUS_BADGE[fb.status] ?? STATUS_BADGE.dismissed
                    const isResolved = fb.status !== 'open' && fb.status !== 'reviewed'
                    return (
                      <div key={fb.id} className="rounded-2xl border p-5" style={{ background: T.cardBg, borderColor: T.border, boxShadow: T.shadow }}>
                        <div className="flex items-start gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                              <span className="text-xs px-2.5 py-1 rounded-full font-semibold" style={{ background: isDark ? cat.darkBg : cat.bg, color: isDark ? cat.darkColor : cat.color }}>{fb.category}</span>
                              <span className="text-xs px-2.5 py-1 rounded-full font-semibold" style={{ background: isDark ? stat.darkBg : stat.bg, color: isDark ? stat.darkColor : stat.color }}>{stat.label}</span>
                              <span className="text-xs" style={{ color: T.textFaint }}>{new Date(fb.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                            </div>
                            <p className="text-sm leading-relaxed" style={{ color: T.text }}>{fb.message}</p>
                          </div>

                          <div className="flex flex-col gap-2 flex-shrink-0">
                            {/* Open feedback: mark reviewed OR close with status picker */}
                            {fb.status === 'open' && (
                              <>
                                <button onClick={() => handleFeedbackStatus(fb.id, 'reviewed')}
                                  className="text-xs px-3 py-1.5 rounded-lg font-semibold transition hover:opacity-80"
                                  style={{ background: T.accentBg, color: T.accent }}>
                                  Mark reviewed
                                </button>
                                <button onClick={() => setClosingId(closingId === fb.id ? null : fb.id)}
                                  className="text-xs px-3 py-1.5 rounded-lg font-medium transition hover:opacity-80"
                                  style={{ background: T.raisedBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                                  Close as…
                                </button>
                              </>
                            )}
                            {/* Reviewed: also offer close options */}
                            {fb.status === 'reviewed' && (
                              <button onClick={() => setClosingId(closingId === fb.id ? null : fb.id)}
                                className="text-xs px-3 py-1.5 rounded-lg font-medium transition hover:opacity-80"
                                style={{ background: T.raisedBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                                Close as…
                              </button>
                            )}
                            {/* Resolved: reopen */}
                            {isResolved && (
                              <button onClick={() => handleFeedbackStatus(fb.id, 'open')}
                                className="text-xs px-3 py-1.5 rounded-lg font-medium transition hover:opacity-80"
                                style={{ background: T.raisedBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                                Reopen
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Close status picker */}
                        {closingId === fb.id && (
                          <div className="mt-3 pt-3 border-t flex items-center gap-2 flex-wrap" style={{ borderColor: T.border }}>
                            <span className="text-xs font-medium" style={{ color: T.textMuted }}>Close as:</span>
                            {CLOSE_STATUSES.map(({ value, label, color, darkColor }) => (
                              <button key={value} onClick={() => handleFeedbackStatus(fb.id, value)}
                                className="text-xs px-3 py-1.5 rounded-lg font-semibold transition hover:opacity-80"
                                style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', color: isDark ? darkColor : color, border: `1px solid currentColor` }}>
                                {label}
                              </button>
                            ))}
                            <button onClick={() => setClosingId(null)} className="text-xs px-2 py-1.5 transition hover:opacity-70" style={{ color: T.textFaint }}>Cancel</button>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
            {tab === 'usage' && (
              <div className="rounded-2xl border p-5" style={{ background: T.cardBg, borderColor: T.border, boxShadow: T.shadow }}>
                <h2 className="text-base font-semibold mb-3" style={{ color: T.text }}>AI Usage</h2>
                {usageSummary.length === 0 ? (
                  <p style={{ color: T.textMuted }}>No usage data yet.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                      <thead>
                        <tr style={{ color: T.textMuted, textAlign: 'left', borderBottom: `1px solid ${T.border}` }}>
                          <th style={{ padding: '8px 12px' }}>Teacher</th>
                          <th style={{ padding: '8px 12px' }}>Calls</th>
                          <th style={{ padding: '8px 12px' }}>Prompt Tokens</th>
                          <th style={{ padding: '8px 12px' }}>Completion Tokens</th>
                          <th style={{ padding: '8px 12px' }}>Total Tokens</th>
                          <th style={{ padding: '8px 12px' }}>Audio (s)</th>
                          <th style={{ padding: '8px 12px' }}>Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageSummary.map(row => (
                          <Fragment key={row.teacher_clerk_id}>
                            <tr
                              onClick={async () => {
                                if (expandedUsageClerkId === row.teacher_clerk_id) {
                                  setExpandedUsageClerkId(null)
                                  setUsageBreakdown([])
                                  return
                                }
                                const token = await getToken()
                                if (!token) return
                                setExpandedUsageClerkId(row.teacher_clerk_id)
                                const bd = await adminApi.usageBreakdown(token, row.teacher_clerk_id)
                                setUsageBreakdown(bd)
                              }}
                              style={{ cursor: 'pointer', borderBottom: `1px solid ${T.border}`, color: T.text }}
                            >
                              <td style={{ padding: '10px 12px' }}>{row.email || row.teacher_clerk_id}</td>
                              <td style={{ padding: '10px 12px' }}>{row.total_calls}</td>
                              <td style={{ padding: '10px 12px' }}>{row.prompt_tokens.toLocaleString()}</td>
                              <td style={{ padding: '10px 12px' }}>{row.completion_tokens.toLocaleString()}</td>
                              <td style={{ padding: '10px 12px' }}>{row.total_tokens.toLocaleString()}</td>
                              <td style={{ padding: '10px 12px' }}>{row.audio_seconds}</td>
                              <td style={{ padding: '10px 12px', fontWeight: 500 }}>{fmtCost(calcCost(row.prompt_tokens, row.completion_tokens, row.audio_seconds))} <span style={{ fontSize: 11, color: T.textMuted }}>est.</span></td>
                            </tr>
                            {expandedUsageClerkId === row.teacher_clerk_id && (
                              <tr>
                                <td colSpan={7} style={{ padding: '0 12px 12px 24px', background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' }}>
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                                    <thead>
                                      <tr style={{ color: T.textMuted }}>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Service</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Feature</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Calls</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Prompt</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Completion</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Audio (s)</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Est. Cost</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {usageBreakdown.map(b => (
                                        <tr key={`${b.service}-${b.feature}`} style={{ color: T.text }}>
                                          <td style={{ padding: '5px 8px', color: T.textMuted, fontSize: 12 }}>{b.service}</td>
                                          <td style={{ padding: '5px 8px' }}>{b.feature}</td>
                                          <td style={{ padding: '5px 8px' }}>{b.total_calls}</td>
                                          <td style={{ padding: '5px 8px' }}>{b.prompt_tokens.toLocaleString()}</td>
                                          <td style={{ padding: '5px 8px' }}>{b.completion_tokens.toLocaleString()}</td>
                                          <td style={{ padding: '5px 8px' }}>{b.audio_seconds}</td>
                                          <td style={{ padding: '5px 8px' }}>{fmtCost(calcCost(b.prompt_tokens, b.completion_tokens, b.audio_seconds, b.feature))}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            {tab === 'whats-new' && (
              <div className="rounded-2xl border p-5" style={{ background: T.cardBg, borderColor: T.border, boxShadow: T.shadow }}>
                <h2 className="text-base font-semibold mb-1" style={{ color: T.text }}>Publish What's New</h2>
                <p className="text-xs mb-5" style={{ color: T.textMuted }}>Paste your release notes in Markdown. Teachers see this modal once on next login.</p>

                <div className="mb-4">
                  <label className="block text-xs font-semibold mb-1" style={{ color: T.textMuted }}>Version (unique, e.g. 2026-04-05-v1)</label>
                  <input
                    type="text"
                    value={wnVersion}
                    onChange={e => setWnVersion(e.target.value)}
                    placeholder="2026-04-05-v1"
                    className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                    style={{ background: T.raisedBg, borderColor: T.border, color: T.text }}
                  />
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-semibold mb-1" style={{ color: T.textMuted }}>Content (Markdown)</label>
                  <div className="grid grid-cols-2 gap-3">
                    {/* Editor */}
                    <textarea
                      rows={14}
                      value={wnContent}
                      onChange={e => setWnContent(e.target.value)}
                      placeholder={"## 📋 Assessment Cards\nPer-category copy cards under each exam...\n\n## 📄 Export PDF\nExport a full student report..."}
                      className="w-full rounded-lg border px-3 py-2 text-sm font-mono resize-none outline-none"
                      style={{ background: T.raisedBg, borderColor: T.border, color: T.text }}
                    />
                    {/* Preview — mirrors WhatsNew modal styling */}
                    <div
                      className="rounded-lg border px-4 py-3 overflow-y-auto text-sm"
                      style={{ background: T.raisedBg, borderColor: T.border, maxHeight: '22rem' }}
                    >
                      {wnContent.trim() ? (
                        <>
                          <style>{`
                            .wn-preview h1, .wn-preview h2, .wn-preview h3 {
                              color: ${T.text}; margin-top: 0.9rem; margin-bottom: 0.2rem; font-weight: 700; font-size: 0.82rem;
                            }
                            .wn-preview h2:first-child { margin-top: 0; }
                            .wn-preview p { color: ${T.textMuted}; margin: 0.2rem 0; line-height: 1.6; font-size: 0.78rem; }
                            .wn-preview ul { padding-left: 1.1rem; margin: 0.2rem 0; }
                            .wn-preview li { color: ${T.textMuted}; font-size: 0.78rem; line-height: 1.6; margin: 0.1rem 0; }
                            .wn-preview strong { color: ${T.text}; }
                            .wn-preview hr { border-color: ${T.border}; margin: 0.6rem 0; }
                          `}</style>
                          <div className="wn-preview">
                            <ReactMarkdown>{wnContent}</ReactMarkdown>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs italic" style={{ color: T.textFaint }}>Preview will appear here…</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 mb-5">
                  <button
                    type="button"
                    onClick={() => setWnPublished(v => !v)}
                    className="relative w-10 h-5 rounded-full transition-colors flex-shrink-0"
                    style={{ background: wnPublished ? '#3a6b4a' : T.border }}
                  >
                    <span
                      className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform"
                      style={{ left: wnPublished ? '1.25rem' : '0.125rem' }}
                    />
                  </button>
                  <span className="text-sm font-semibold" style={{ color: T.text }}>Publish immediately</span>
                </div>

                {wnError && <p className="text-xs text-red-500 mb-3">{wnError}</p>}
                {wnSaved && <p className="text-xs mb-3" style={{ color: '#3a6b4a' }}>Release published successfully!</p>}

                <button
                  type="button"
                  disabled={wnSaving || !wnVersion.trim() || !wnContent.trim()}
                  onClick={async () => {
                    setWnSaving(true)
                    setWnError('')
                    setWnSaved(false)
                    try {
                      const token = await getToken()
                      if (!token) throw new Error('no token')
                      await whatsNewApi.create(token, {
                        version: wnVersion.trim(),
                        content: wnContent.trim(),
                        published: wnPublished,
                      })
                      setWnSaved(true)
                      setWnVersion('')
                      setWnContent('')
                    } catch (e: unknown) {
                      setWnError(e instanceof Error ? e.message : 'Failed to save release')
                    } finally {
                      setWnSaving(false)
                    }
                  }}
                  className="px-5 py-2 rounded-xl text-sm font-semibold text-white transition disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg, #3A6B4A 0%, #2D5A3D 100%)' }}
                >
                  {wnSaving ? 'Saving…' : 'Publish Release'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  )
}
