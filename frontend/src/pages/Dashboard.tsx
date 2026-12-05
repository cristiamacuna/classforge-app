import { useState, useRef, useEffect } from 'react'
import { useUser, useClerk, useAuth } from '@clerk/react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import type { Class, Exam } from '../lib/api'
import CreateClassModal from '../components/CreateClassModal'
import TeacherEnrollmentModal from '../components/TeacherEnrollmentModal'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import { useAdminNotifications } from '../hooks/useAdminNotifications'

// ── Level colours ──────────────────────────────────────────────────────────────
const LEVEL_COLORS: Record<string, { bg: string; text: string }> = {
    A1: { bg: '#5A8A6A', text: '#fff' },
    A2: { bg: '#4A7B8C', text: '#fff' },
    B1: { bg: '#C4694F', text: '#fff' },
    B2: { bg: '#7A6480', text: '#fff' },
    C1: { bg: '#3A6B4A', text: '#fff' },
    C2: { bg: '#8C6A4A', text: '#fff' },
}

// Light-mode pastel card backgrounds per level (very subtle)
const LEVEL_PASTELS: Record<string, string> = {
    A1: '#F0F7F2',
    A2: '#EEF4F7',
    B1: '#FAF0EE',
    B2: '#F5F1F8',
    C1: '#EEF6F1',
    C2: '#F7F2EE',
}

const STATUS_STYLES: Record<string, { bg: string; color: string; label: string }> = {
    pending:    { bg: '#FEF3C7', color: '#92400E', label: 'Pending' },
    processing: { bg: '#DBEAFE', color: '#1E40AF', label: 'Processing' },
    completed:  { bg: '#D1FAE5', color: '#065F46', label: 'Completed' },
    failed:     { bg: '#FEE2E2', color: '#991B1B', label: 'Failed' },
}

const DAILY_TIPS = [
    { emoji: '🎯', tip: 'Try a "3-2-1" wrap-up: students share 3 things learned, 2 things interesting, and 1 question they still have.' },
    { emoji: '🎲', tip: 'Add a dice to speaking practice — roll to pick a topic or grammar structure. A little randomness keeps energy high!' },
    { emoji: '✍️', tip: 'Exit tickets take just 2 minutes and instantly reveal who understood and who needs more support.' },
    { emoji: '🤝', tip: 'Peer teaching is powerful — when a student explains a concept, both sides benefit. Try "teach your partner" for grammar points.' },
    { emoji: '🎵', tip: 'One song a week can significantly boost vocabulary retention. The melody acts as a memory hook outside the classroom.' },
    { emoji: '📸', tip: 'A single interesting photo can fuel 10 minutes of genuine discussion. No preparation needed!' },
    { emoji: '🔄', tip: 'Spaced repetition beats cramming. Spend 5 minutes at the start of each class reviewing last week\'s vocabulary.' },
    { emoji: '🎭', tip: 'Role play builds confidence — low-stakes scenarios like ordering food or asking for directions prepare students for real life.' },
    { emoji: '📝', tip: 'Dictation isn\'t old-fashioned — it sharpens listening, spelling, and grammar all at once.' },
    { emoji: '🌟', tip: 'Celebrate small wins publicly. A genuine "great sentence!" can motivate a quiet student for the rest of the week.' },
    { emoji: '🔊', tip: 'Recording students speaking (with permission) is one of the most powerful self-correction tools.' },
    { emoji: '🃏', tip: 'Flashcard games beat passive review. Try "battle" — highest card wins only if the student uses the word correctly.' },
    { emoji: '🗓️', tip: 'Start with a 2-minute free talk: "What did you do yesterday?" Low pressure, high fluency practice.' },
    { emoji: '💡', tip: 'Teach phrases, not single words. "I was wondering if…" is more useful than learning "wonder" in isolation.' },
]

const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86_400_000
)
const todaysTip = DAILY_TIPS[dayOfYear % DAILY_TIPS.length]

function getGreeting(name: string) {
    const h = new Date().getHours()
    if (h < 12) return `Good morning, ${name}! ☀️`
    if (h < 18) return `Good afternoon, ${name}! 👋`
    return `Good evening, ${name}! 🌙`
}

function formatDate() {
    return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

// navItems is defined inside Dashboard so navigate is accessible — see below

type ExamWithClass = Exam & { className: string }

// ── Decorative SVG for hero banner ────────────────────────────────────────────
function HeroDecoration() {
    return (
        <svg
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 600 160"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
        >
            <circle cx="520" cy="-20" r="140" fill="rgba(255,255,255,0.06)" />
            <circle cx="580" cy="100" r="80" fill="rgba(255,255,255,0.04)" />
            <circle cx="440" cy="140" r="60" fill="rgba(255,255,255,0.05)" />
            <circle cx="380" cy="30" r="8" fill="rgba(255,255,255,0.12)" />
            <circle cx="420" cy="60" r="4" fill="rgba(255,255,255,0.10)" />
            <circle cx="490" cy="45" r="6" fill="rgba(255,255,255,0.08)" />
            <circle cx="530" cy="80" r="10" fill="rgba(255,255,255,0.07)" />
            <path d="M360 20 L362 26 L368 28 L362 30 L360 36 L358 30 L352 28 L358 26 Z" fill="rgba(255,255,255,0.20)" />
            <path d="M460 100 L461.5 104 L466 105.5 L461.5 107 L460 111 L458.5 107 L454 105.5 L458.5 104 Z" fill="rgba(255,255,255,0.15)" />
            <g transform="translate(510, 30) rotate(-20)" opacity="0.18">
                <rect x="0" y="0" width="14" height="80" rx="2" fill="white" />
                <polygon points="0,80 14,80 7,96" fill="white" />
                <rect x="0" y="0" width="14" height="12" rx="2" fill="rgba(255,200,100,0.8)" />
                <rect x="0" y="70" width="14" height="10" fill="rgba(255,180,180,0.6)" />
            </g>
            <g transform="translate(555, 50)" opacity="0.15">
                <rect x="0" y="0" width="30" height="38" rx="2" fill="white" />
                <rect x="3" y="5" width="18" height="2" rx="1" fill="rgba(100,100,200,0.6)" />
                <rect x="3" y="10" width="14" height="2" rx="1" fill="rgba(100,100,200,0.4)" />
                <rect x="3" y="15" width="16" height="2" rx="1" fill="rgba(100,100,200,0.4)" />
                <rect x="0" y="0" width="5" height="38" rx="2" fill="rgba(196,105,79,0.6)" />
            </g>
        </svg>
    )
}

// ── Sun / Moon toggle icon ─────────────────────────────────────────────────────
function SunIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
        </svg>
    )
}
function MoonIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
    )
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
function Dashboard() {
    const { isDark, toggle: toggleTheme } = useTheme()
    const { impersonation } = useImpersonation()
    const { total: adminBadge } = useAdminNotifications()
    const [searchQuery, setSearchQuery] = useState('')
    const [showUserMenu, setShowUserMenu] = useState(false)
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const [classes, setClasses] = useState<Class[]>([])
    const [loadingClasses, setLoadingClasses] = useState(true)
    const [classError, setClassError] = useState('')
    const [recentExams, setRecentExams] = useState<ExamWithClass[]>([])
    const [totalExamCount, setTotalExamCount] = useState(0)
    const [editingTopicId, setEditingTopicId] = useState<string | null>(null)
    const [editingTopicValue, setEditingTopicValue] = useState('')
    const [savingTopicId, setSavingTopicId] = useState<string | null>(null)
    const [enrolled, setEnrolled] = useState(false)
    const [hasPresentations, setHasPresentations] = useState(false)
    const [showEnrollmentModal, setShowEnrollmentModal] = useState(false)
    const userMenuRef = useRef<HTMLDivElement>(null)

    const { user } = useUser()
    const { signOut } = useClerk()
    const { getToken } = useAuth()
    const navigate = useNavigate()

    const navItems = [
        {
            label: 'Dashboard',
            active: true,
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
            active: false,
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
        ...((user?.publicMetadata as { role?: string })?.role === 'admin' && !impersonation ? [{
            label: 'Admin',
            active: false,
            onClick: () => navigate('/admin'),
            badge: adminBadge || undefined,
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
            ),
        }] : []),
    ]

    const fullName = user?.fullName ?? user?.firstName ?? 'Teacher'
    const firstName = user?.firstName ?? 'Teacher'
    const email = user?.primaryEmailAddress?.emailAddress ?? ''
    const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    useEffect(() => {
        const fetchClasses = async () => {
            try {
                const token = await getToken()
                if (!token) return
                const data = await api.classes.list(token)
                setClasses(data)
            } catch {
                setClassError('Failed to load classes')
            } finally {
                setLoadingClasses(false)
            }
        }
        fetchClasses()
    }, [])

    useEffect(() => {
        if (!classes.length) return
        const token_p = getToken()

        const fetchExams = async () => {
            const token = await token_p
            if (!token) return
            const results = await Promise.allSettled(
                classes.map(c =>
                    api.exams.list(token, c.id).then(exams =>
                        exams.map(e => ({ ...e, className: c.name }))
                    )
                )
            )
            const all: ExamWithClass[] = results
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<ExamWithClass[]>).value)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            setTotalExamCount(all.length)
            setRecentExams(all.slice(0, 4))
        }

        const fetchPresentations = async () => {
            const token = await token_p
            if (!token) return
            const results = await Promise.allSettled(
                classes.map(c => api.presentations.list(token, c.id))
            )
            const total = results
                .filter(r => r.status === 'fulfilled')
                .reduce((sum, r) => sum + (r as PromiseFulfilledResult<unknown[]>).value.length, 0)
            setHasPresentations(total > 0)
        }

        fetchExams()
        fetchPresentations()
    }, [classes])

    useEffect(() => {
        getToken().then(token => {
            if (!token) return
            api.enrollment.status(token).then(s => setEnrolled(s.enrolled)).catch(() => {})
        })
    }, [])

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setShowUserMenu(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const handleSignOut = async () => { await signOut(); navigate('/signin') }
    const handleClassCreated = (cls: Class) => { setClasses(prev => [cls, ...prev]); setShowCreateModal(false) }

    const startEditingTopic = (e: React.MouseEvent, cls: Class) => {
        e.stopPropagation()
        setEditingTopicId(cls.id)
        setEditingTopicValue(cls.topic ?? '')
    }

    const saveTopicEdit = async (cls: Class) => {
        const newTopic = editingTopicValue.trim()
        setEditingTopicId(null)
        if (newTopic === (cls.topic ?? '')) return
        setSavingTopicId(cls.id)
        try {
            const token = await getToken()
            if (!token) return
            const updated = await api.classes.update(token, cls.id, { topic: newTopic || undefined })
            setClasses(prev => prev.map(c => c.id === cls.id ? { ...c, topic: updated.topic, updated_at: updated.updated_at } : c))
        } catch { /* silent fail */ } finally {
            setSavingTopicId(null)
        }
    }

    const isTopicStale = (cls: Class): boolean => {
        if (!cls.topic) return false
        const daysSinceUpdate = (Date.now() - new Date(cls.updated_at).getTime()) / (1000 * 60 * 60 * 24)
        return daysSinceUpdate > 7
    }

    const filtered = classes.filter(c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.topic ?? '').toLowerCase().includes(searchQuery.toLowerCase())
    )

    const totalStudents = classes.reduce((sum, c) => sum + (c.students?.length ?? 0), 0)
    const hasClasses = !loadingClasses && classes.length > 0
    const hasStudents = totalStudents > 0

    const gettingStartedSteps = [
        { label: 'Create your first class',   done: hasClasses,          action: () => setShowCreateModal(true) },
        { label: 'Add students to a class',   done: hasStudents,         action: () => hasClasses ? navigate(`/classes/${classes[0].id}`) : setShowCreateModal(true) },
        { label: 'Generate a presentation',   done: hasPresentations,    action: () => hasClasses ? navigate(`/classes/${classes[0].id}`) : setShowCreateModal(true) },
        { label: 'Enroll your voice',         done: enrolled,            action: () => setShowEnrollmentModal(true) },
        { label: 'Run an oral exam',          done: totalExamCount > 0,  action: () => hasClasses ? navigate(`/classes/${classes[0].id}?tab=oral-exams`) : setShowCreateModal(true) },
    ]
    const stepsCompleted = gettingStartedSteps.filter(s => s.done).length

    // ── Theme colour map ───────────────────────────────────────────────────────
    const T = {
        // Layout
        mainBg:           isDark ? '#0F0F1A' : '#F7F6F4',
        // Sidebar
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
        sidebarDeco1:     isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
        sidebarDeco2:     isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.015)',
        sidebarDeco3:     isDark ? 'rgba(107,93,231,0.12)' : 'rgba(58,107,74,0.07)',
        sidebarUserMenuBg:isDark ? '#0D0D1A' : '#F8F7F5',
        sidebarUserMenuBorder: isDark ? 'rgba(255,255,255,0.1)' : '#E8E4DC',
        sidebarUserMenuShadow: isDark ? '0 -8px 24px rgba(0,0,0,0.5)' : '0 -8px 24px rgba(0,0,0,0.1)',
        // Header
        headerBg:     isDark ? 'rgba(15,15,26,0.95)' : 'rgba(247,246,244,0.95)',
        headerBorder: isDark ? '#1E1E30' : '#E0DDD6',
        headerText:   isDark ? '#E8E6F0' : '#1A1714',
        headerHover:  isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)',
        // Cards / surfaces
        cardBg:       isDark ? '#1A1A2E' : '#FFFFFF',
        cardBorder:   isDark ? '#2D2D42' : '#E0DDD6',
        cardBorderLight: isDark ? '#252538' : '#EEF0EB',
        raisedBg:     isDark ? '#252538' : '#F4F1EB',
        raisedHover:  isDark ? '#2D2D45' : '#EAF0EC',
        // Inputs
        inputBg:      isDark ? '#1A1A2E' : '#FFFFFF',
        inputBorder:  isDark ? '#2D2D42' : '#E0DDD6',
        inputBorderF: isDark ? '#7B6EE8' : '#3A6B4A',
        inputText:    isDark ? '#E8E6F0' : '#1A1714',
        // Text
        textPrimary:  isDark ? '#E8E6F0' : '#1A1714',
        textMuted:    isDark ? '#9B99B0' : '#7A756F',
        textError:    isDark ? '#FCA5A5' : '#991B1B',
        // Skeleton
        skeletonBg:   isDark ? '#252538' : '#EAF0EC',
        // Primary action gradient
        primaryGrad:  isDark ? 'linear-gradient(135deg, #6B5DE7 0%, #4A3FBF 100%)' : 'linear-gradient(135deg, #3A6B4A 0%, #1C2B1E 100%)',
        primaryColor: isDark ? '#7B6EE8' : '#3A6B4A',
        // Hero banner
        heroBg: isDark
            ? 'linear-gradient(135deg, #1A0E35 0%, #2D1B5E 50%, #1E3A6E 100%)'
            : 'linear-gradient(135deg, #1C2B1E 0%, #3A6B4A 50%, #5A8A6A 100%)',
        // Progress bar
        progressTrack: isDark ? '#252538' : '#EAF0EC',
        progressFill:  isDark ? 'linear-gradient(90deg, #7B6EE8, #5A4FCF)' : 'linear-gradient(90deg, #5A8A6A, #1C2B1E)',
        // Steps
        stepDoneBg:   isDark ? 'rgba(58,107,74,0.18)' : '#F0FDF4',
        stepDoneBorder: isDark ? '#3A6B4A' : '#A8C9B0',
        stepTodoBg:   isDark ? '#1C1C32' : '#F4F1EB',
        stepTodoBorder: isDark ? '#2D2D42' : '#D5DDD7',
        stepTodoHoverBg: isDark ? '#252545' : '#EAF0EC',
        stepTodoHoverBorder: isDark ? '#7B6EE8' : '#3A6B4A',
        stepCheckBg:  isDark ? '#252538' : '#EAF0EC',
        stepCheckCol: isDark ? '#9B99B0' : '#64748B',
        stepDoneCheck: isDark ? 'linear-gradient(135deg, #7B6EE8, #5A4FCF)' : 'linear-gradient(135deg, #5A8A6A, #3A6B4A)',
        stepDoneText: isDark ? 'rgba(155,153,176,0.8)' : '#2A5040',
        // Daily tip
        tipBg: isDark
            ? 'linear-gradient(135deg, #1A1230, #201440)'
            : 'linear-gradient(135deg, #FFF7ED, #FEF3C7)',
        tipBorder:  isDark ? '#3D2B5A' : '#FED7AA',
        tipLabel:   isDark ? '#A78BFA' : '#C4694F',
        tipText:    isDark ? '#C8B8F8' : '#7C2D12',
        // Student count badge
        badgeBg:    isDark ? '#252538' : '#EEF0EB',
        badgeText:  isDark ? '#9B89F5' : '#3A6B4A',
        // Empty state
        emptyBg:    isDark ? '#1C1C32' : '#F4F1EB',
        emptyIconBg:isDark ? '#252538' : '#EAF0EC',
        emptyIconCol:isDark ? '#7B6EE8' : '#3A6B4A',
        // AI assistant sidebar button
    }

    // ── Stat card gradients (theme-aware) ─────────────────────────────────────
    const statGradients = isDark
        ? [
            'linear-gradient(135deg, #3D2B72 0%, #251B4E 100%)',
            'linear-gradient(135deg, #8B3A28 0%, #5C2018 100%)',
            'linear-gradient(135deg, #1E3A6E 0%, #0F2240 100%)',
          ]
        : [
            'linear-gradient(135deg, #3A6B4A 0%, #1C2B1E 100%)',
            'linear-gradient(135deg, #C4694F 0%, #9E4838 100%)',
            'linear-gradient(135deg, #4A7B8C 0%, #1C2B1E 100%)',
          ]

    // ── Stat cards ────────────────────────────────────────────────────────────
    const stats = [
        {
            label: 'Classes',
            value: loadingClasses ? '—' : classes.length,
            gradient: statGradients[0],
            icon: (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
            ),
        },
        {
            label: 'Students',
            value: loadingClasses ? '—' : totalStudents,
            gradient: statGradients[1],
            icon: (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
            ),
        },
        {
            label: 'Oral Exams',
            value: loadingClasses ? '—' : totalExamCount,
            gradient: statGradients[2],
            icon: (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
                </svg>
            ),
        },
    ]

    // ── Sidebar contents ──────────────────────────────────────────────────────
    const sidebarContents = (
        <div className="relative flex flex-col h-full overflow-hidden">
            {/* Decorative background shapes */}
            <div className="absolute -top-10 -right-10 w-44 h-44 rounded-full pointer-events-none" style={{ background: T.sidebarDeco1 }} />
            <div className="absolute top-1/2 -left-12 w-36 h-36 rounded-full pointer-events-none" style={{ background: T.sidebarDeco2 }} />
            <div className="absolute bottom-24 right-0 w-28 h-28 rounded-full pointer-events-none" style={{ background: T.sidebarDeco3 }} />

            {/* Logo */}
            <div className="relative px-6 py-6 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                <div className="flex items-center gap-3">
                    <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-base flex-shrink-0"
                        style={{ background: 'linear-gradient(135deg, #C4694F, #9E4838)' }}
                    >
                        C
                    </div>
                    <span className="text-lg font-black tracking-tight" style={{ fontFamily: 'var(--font-display)', color: T.sidebarText }}>
                        ClassForge
                    </span>
                </div>
            </div>

            {/* Nav */}
            <nav className="relative flex-1 px-3 py-4 space-y-1">
                {navItems.map(item => {
                    const badgeCount = 'badge' in item ? (item as { badge?: number }).badge ?? 0 : 0
                    return (
                        <button
                            key={item.label}
                            onClick={item.onClick}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
                            style={{
                                color: item.active ? T.sidebarText : T.sidebarTextMuted,
                                backgroundColor: item.active ? T.sidebarActiveBg : 'transparent',
                            }}
                            onMouseEnter={e => { if (!item.active) { e.currentTarget.style.backgroundColor = T.sidebarHoverBg; e.currentTarget.style.color = T.sidebarHoverCol } }}
                            onMouseLeave={e => { if (!item.active) { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.sidebarTextMuted } }}
                        >
                            <span
                                className="relative inline-flex"
                                style={{ color: item.active ? T.sidebarIconAct : 'inherit' }}
                            >
                                {item.icon}
                                {badgeCount > 0 && (
                                    <span
                                        className="absolute"
                                        style={{
                                            top: 0,
                                            right: 0,
                                            width: '8px',
                                            height: '8px',
                                            background: '#ef4444',
                                            borderRadius: '999px',
                                            transform: 'translate(25%, -25%)',
                                            animation: 'navBadgePulse 1.5s infinite ease-in-out',
                                            boxShadow: '0 0 4px rgba(239, 68, 68, 0.5)',
                                        }}
                                    />
                                )}
                            </span>
                            <span className="flex-1 text-left">{item.label}</span>
                            {badgeCount > 0 && (
                                <span className="ml-auto text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#ef4444', color: '#fff', minWidth: '18px', textAlign: 'center' }}>
                                    {badgeCount}
                                </span>
                            )}
                        </button>
                    )
                })}
            </nav>


            {/* User profile */}
            <div className="relative px-3 py-4 border-t" style={{ borderColor: T.sidebarBorderCol }} ref={userMenuRef}>
                {showUserMenu && (
                    <div
                        className="absolute bottom-full left-3 right-3 mb-2 rounded-xl overflow-hidden"
                        style={{
                            backgroundColor: T.sidebarUserMenuBg,
                            border: `1px solid ${T.sidebarUserMenuBorder}`,
                            boxShadow: T.sidebarUserMenuShadow,
                            animation: 'fadeInUp 0.15s ease-out',
                        }}
                    >
                        <div className="px-4 py-3 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                            <p className="text-xs font-bold truncate" style={{ color: T.sidebarText }}>{fullName}</p>
                            <p className="text-xs truncate mt-0.5" style={{ color: T.sidebarTextMuted2 }}>{email}</p>
                        </div>
                        <button
                            onClick={handleSignOut}
                            className="w-full flex items-center gap-2.5 px-4 py-3 text-sm font-semibold transition-all duration-200"
                            style={{ color: '#F87171' }}
                            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(248,113,113,0.08)')}
                            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
                            </svg>
                            Sign out
                        </button>
                    </div>
                )}
                <button
                    onClick={() => setShowUserMenu(v => !v)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200"
                    style={{ color: T.sidebarTextMuted, backgroundColor: showUserMenu ? T.sidebarHoverBg : 'transparent' }}
                    onMouseEnter={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = T.sidebarHoverBg }}
                    onMouseLeave={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = 'transparent' }}
                >
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-black flex-shrink-0"
                        style={{ background: 'linear-gradient(135deg, #C4694F, #9E4838)' }}
                    >
                        {initials}
                    </div>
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
        </div>
    )

    const sidebarStyle = {
        background: T.sidebarBg,
        minHeight: '100vh',
        borderRight: T.sidebarBorderR,
    }

    return (
        <>
            <style>{`
                @keyframes navBadgePulse {
                    0%, 100% { transform: scale(1); opacity: 1; }
                    50% { transform: scale(1.4); opacity: 0.6; }
                }
            `}</style>
            {showCreateModal && (
                <CreateClassModal onClose={() => setShowCreateModal(false)} onCreated={handleClassCreated} />
            )}

            {showEnrollmentModal && (
                <TeacherEnrollmentModal
                    isDark={isDark}
                    onClose={() => setShowEnrollmentModal(false)}
                    onEnrolled={() => {
                        getToken().then(token => {
                            if (!token) return
                            api.enrollment.status(token).then(s => setEnrolled(s.enrolled)).catch(() => {})
                        })
                    }}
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
                <aside className="hidden md:flex w-64 flex-shrink-0 flex-col" style={sidebarStyle}>
                    {sidebarContents}
                </aside>

                {/* Main content */}
                <main className="flex-1 flex flex-col overflow-y-auto">

                    {/* Top bar */}
                    <header
                        className="sticky top-0 z-10 flex items-center justify-between px-4 md:px-8 py-4 border-b"
                        style={{ backgroundColor: T.headerBg, backdropFilter: 'blur(12px)', borderColor: T.headerBorder }}
                    >
                        <div className="flex items-center gap-3">
                            <button
                                className="md:hidden p-2 rounded-lg transition-colors"
                                style={{ color: T.textMuted }}
                                onClick={() => setShowMobileMenu(true)}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.headerHover)}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                            >
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
                                </svg>
                            </button>
                            <h1 className="text-xl md:text-2xl font-black" style={{ fontFamily: 'var(--font-display)', color: T.textPrimary }}>
                                Dashboard
                            </h1>
                        </div>
                        <div className="flex items-center gap-2">
                            {/* Dark / light toggle */}
                            <button
                                onClick={toggleTheme}
                                className="w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200"
                                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                                style={{ color: T.textMuted, backgroundColor: 'transparent' }}
                                onMouseEnter={e => { e.currentTarget.style.backgroundColor = T.headerHover; e.currentTarget.style.color = T.textPrimary }}
                                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                            >
                                {isDark ? <SunIcon /> : <MoonIcon />}
                            </button>
                            <button
                                onClick={() => setShowCreateModal(true)}
                                className="flex items-center gap-2 py-2 md:py-2.5 px-3 md:px-4 rounded-xl text-white text-sm font-bold transition-all duration-200 hover:shadow-lg hover:-translate-y-px active:translate-y-0"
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

                    <div className="flex-1 px-4 md:px-8 py-6" style={{ animation: 'fadeInUp 0.4s ease-out' }}>

                        {/* ── Hero banner ─────────────────────────────────── */}
                        <div className="relative overflow-hidden rounded-2xl mb-6 px-6 py-5"
                            style={{ background: T.heroBg, minHeight: '120px' }}
                        >
                            <HeroDecoration />
                            <div className="relative z-10">
                                <p className="text-sm font-bold mb-1" style={{ color: 'rgba(255,255,255,0.75)' }}>
                                    {formatDate()}
                                </p>
                                <h2 className="text-2xl md:text-3xl font-black text-white leading-tight mb-1" style={{ fontFamily: 'var(--font-display)' }}>
                                    {getGreeting(firstName)}
                                </h2>
                                <p className="text-sm font-semibold" style={{ color: 'rgba(255,255,255,0.65)' }}>
                                    {loadingClasses
                                        ? 'Loading your classes…'
                                        : classes.length === 0
                                            ? 'Ready to set up your first class? 🚀'
                                            : `You have ${classes.length} ${classes.length === 1 ? 'class' : 'classes'} and ${totalStudents} students`
                                    }
                                </p>
                            </div>
                        </div>

                        {/* ── Stats row ───────────────────────────────────── */}
                        <div className="grid grid-cols-3 gap-3 mb-8">
                            {stats.map(s => (
                                <div
                                    key={s.label}
                                    className="rounded-2xl p-3 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-4 text-center sm:text-left"
                                    style={{ background: s.gradient, boxShadow: '0 4px 14px rgba(0,0,0,0.15)' }}
                                >
                                    <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}>
                                        {s.icon}
                                    </div>
                                    <div>
                                        <p className="text-xl sm:text-3xl font-black text-white leading-none">{s.value}</p>
                                        <p className="text-[10px] sm:text-xs font-bold mt-0.5" style={{ color: 'rgba(255,255,255,0.75)' }}>{s.label}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* ── Two-column layout ───────────────────────────── */}
                        <div className="flex gap-6 items-start">

                            {/* Left: Classes */}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between mb-4">
                                    <h2 className="text-base font-black" style={{ color: T.textPrimary, fontFamily: 'var(--font-display)' }}>
                                        Your Classes
                                    </h2>
                                    {classes.length > 0 && (
                                        <div className="relative max-w-[210px] w-full">
                                            <svg className="absolute left-3 top-1/2 -translate-y-1/2" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted }}>
                                                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                                            </svg>
                                            <input
                                                type="text"
                                                placeholder="Search classes…"
                                                value={searchQuery}
                                                onChange={e => setSearchQuery(e.target.value)}
                                                className="w-full pl-8 pr-3 py-2 rounded-xl border text-sm outline-none transition-all font-semibold"
                                                style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.inputText }}
                                                onFocus={e => (e.target.style.borderColor = T.inputBorderF)}
                                                onBlur={e => (e.target.style.borderColor = T.inputBorder)}
                                            />
                                        </div>
                                    )}
                                </div>

                                {loadingClasses ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {[1, 2, 3, 4].map(i => (
                                            <div key={i} className="rounded-2xl border p-5 animate-pulse" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                                <div className="flex items-start justify-between mb-3">
                                                    <div className="w-9 h-9 rounded-xl" style={{ backgroundColor: T.skeletonBg }} />
                                                    <div className="h-5 w-16 rounded-full" style={{ backgroundColor: T.skeletonBg }} />
                                                </div>
                                                <div className="h-4 w-3/4 rounded mb-2" style={{ backgroundColor: T.skeletonBg }} />
                                                <div className="h-3 w-1/2 rounded" style={{ backgroundColor: T.skeletonBg }} />
                                            </div>
                                        ))}
                                    </div>
                                ) : classError ? (
                                    <div className="rounded-2xl border p-8 text-center" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                        <p className="text-sm font-bold" style={{ color: T.textError }}>{classError}</p>
                                        <p className="text-sm mt-1" style={{ color: T.textMuted }}>Make sure the backend is running</p>
                                    </div>
                                ) : classes.length === 0 ? (
                                    /* Getting started checklist */
                                    <div className="rounded-2xl border p-6" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                        <div className="flex items-center justify-between mb-4">
                                            <div>
                                                <p className="text-sm font-black" style={{ color: T.textPrimary }}>Getting started 🚀</p>
                                                <p className="text-xs font-semibold mt-0.5" style={{ color: T.textMuted }}>{stepsCompleted} of {gettingStartedSteps.length} steps complete</p>
                                            </div>
                                        </div>
                                        <div className="w-full h-2 rounded-full overflow-hidden mb-5" style={{ backgroundColor: T.progressTrack }}>
                                            <div
                                                className="h-full rounded-full transition-all duration-700"
                                                style={{ width: `${(stepsCompleted / gettingStartedSteps.length) * 100}%`, background: T.progressFill }}
                                            />
                                        </div>
                                        <div className="space-y-3">
                                            {gettingStartedSteps.map((step, i) => (
                                                <button
                                                    key={i}
                                                    onClick={step.action}
                                                    className="w-full flex items-center gap-3 p-3.5 rounded-xl text-left transition-all duration-200"
                                                    style={{ backgroundColor: step.done ? T.stepDoneBg : T.stepTodoBg, border: `1.5px solid ${step.done ? T.stepDoneBorder : T.stepTodoBorder}` }}
                                                    onMouseEnter={e => { if (!step.done) { e.currentTarget.style.borderColor = T.stepTodoHoverBorder; e.currentTarget.style.backgroundColor = T.stepTodoHoverBg } }}
                                                    onMouseLeave={e => { if (!step.done) { e.currentTarget.style.borderColor = T.stepTodoBorder; e.currentTarget.style.backgroundColor = T.stepTodoBg } }}
                                                >
                                                    <div
                                                        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                                                        style={{ background: step.done ? T.stepDoneCheck : T.stepCheckBg, color: step.done ? 'white' : T.stepCheckCol }}
                                                    >
                                                        {step.done ? (
                                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                                                                <polyline points="20 6 9 17 4 12" />
                                                            </svg>
                                                        ) : <span className="text-xs font-black">{i + 1}</span>}
                                                    </div>
                                                    <span className="flex-1 text-sm font-bold" style={{ color: step.done ? T.stepDoneText : T.textPrimary, textDecoration: step.done ? 'line-through' : 'none', opacity: step.done ? 0.7 : 1 }}>
                                                        {step.label}
                                                    </span>
                                                    {!step.done && (
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.primaryColor }}>
                                                            <path d="M9 18l6-6-6-6" />
                                                        </svg>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {filtered.length === 0 ? (
                                            <div className="col-span-full rounded-2xl border p-8 text-center" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                                <p className="text-sm font-bold" style={{ color: T.textPrimary }}>No classes match your search</p>
                                                <p className="text-sm mt-1 font-semibold" style={{ color: T.textMuted }}>Try a different term</p>
                                            </div>
                                        ) : filtered.map((cls, i) => {
                                            const lc = LEVEL_COLORS[cls.level] ?? { bg: '#3A6B4A', text: '#fff' }
                                            const pastelBg = isDark ? T.cardBg : (LEVEL_PASTELS[cls.level] ?? '#FFFFFF')
                                            return (
                                                <div
                                                    key={cls.id}
                                                    onClick={() => navigate(`/classes/${cls.id}`)}
                                                    className="group rounded-2xl border overflow-hidden cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-1"
                                                    style={{ borderColor: T.cardBorder, backgroundColor: pastelBg, animation: `fadeInUp 0.4s ease-out ${i * 0.05}s both` }}
                                                >
                                                    {/* Coloured top strip */}
                                                    <div className="h-1.5" style={{ backgroundColor: lc.bg }} />
                                                    <div className="p-5">
                                                        <div className="flex items-start justify-between mb-3">
                                                            <div
                                                                className="px-2.5 py-1 rounded-lg text-xs font-black"
                                                                style={{ backgroundColor: lc.bg, color: lc.text }}
                                                            >
                                                                {cls.level}
                                                            </div>
                                                            <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: T.badgeBg, color: T.badgeText }}>
                                                                {cls.students?.length ?? 0} students
                                                            </span>
                                                        </div>
                                                        <h3 className="text-sm font-black mb-1 leading-snug" style={{ color: T.textPrimary }}>
                                                            {cls.name}
                                                        </h3>

                                                        {/* Inline topic editor */}
                                                        {editingTopicId === cls.id ? (
                                                            <input
                                                                autoFocus
                                                                value={editingTopicValue}
                                                                onChange={e => setEditingTopicValue(e.target.value)}
                                                                onBlur={() => saveTopicEdit(cls)}
                                                                onKeyDown={e => {
                                                                    if (e.key === 'Enter') { e.preventDefault(); saveTopicEdit(cls) }
                                                                    if (e.key === 'Escape') setEditingTopicId(null)
                                                                }}
                                                                onClick={e => e.stopPropagation()}
                                                                placeholder="Set this week's topic…"
                                                                className="w-full text-xs outline-none rounded-lg px-2 py-1 mb-3 font-semibold"
                                                                style={{
                                                                    backgroundColor: isDark ? '#252538' : 'rgba(255,255,255,0.8)',
                                                                    border: `1.5px solid ${isDark ? '#7B6EE8' : 'var(--color-brand-teal)'}`,
                                                                    color: T.textPrimary,
                                                                }}
                                                            />
                                                        ) : (
                                                            <div
                                                                className="flex items-center gap-1.5 mb-3 group/topic cursor-text"
                                                                onClick={e => startEditingTopic(e, cls)}
                                                                title="Click to edit topic"
                                                            >
                                                                {savingTopicId === cls.id ? (
                                                                    <p className="text-xs font-semibold leading-relaxed" style={{ color: T.textMuted, fontStyle: 'italic' }}>Saving…</p>
                                                                ) : (
                                                                    <>
                                                                        <p className="text-xs font-semibold leading-relaxed flex-1 min-h-4" style={{ color: cls.topic ? T.textMuted : T.textMuted, fontStyle: cls.topic ? 'normal' : 'italic' }}>
                                                                            {cls.topic ?? 'Set this week\'s topic…'}
                                                                        </p>
                                                                        {isTopicStale(cls) && (
                                                                            <span
                                                                                title="Topic may be outdated — last updated over a week ago"
                                                                                className="flex-shrink-0 w-2 h-2 rounded-full"
                                                                                style={{ backgroundColor: '#F59E0B', boxShadow: '0 0 0 3px rgba(245,158,11,0.2)' }}
                                                                            />
                                                                        )}
                                                                        <svg
                                                                            width="11" height="11" viewBox="0 0 24 24" fill="none"
                                                                            stroke="currentColor" strokeWidth="2.5"
                                                                            strokeLinecap="round" strokeLinejoin="round"
                                                                            className="opacity-0 group-hover/topic:opacity-60 transition-opacity flex-shrink-0"
                                                                            style={{ color: T.textMuted }}
                                                                        >
                                                                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                                                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                                                        </svg>
                                                                    </>
                                                                )}
                                                            </div>
                                                        )}
                                                        <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: T.cardBorderLight }}>
                                                            <span className="text-xs font-semibold" style={{ color: T.textMuted }}>
                                                                {new Date(cls.created_at).toLocaleDateString()}
                                                            </span>
                                                            <button
                                                                onClick={e => { e.stopPropagation(); navigate(`/classes/${cls.id}`) }}
                                                                className="flex items-center gap-1 py-1 px-2.5 rounded-lg text-xs font-black transition-all hover:opacity-90"
                                                                style={{ background: T.primaryGrad, color: 'white' }}
                                                            >
                                                                Open
                                                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                                    <path d="M9 18l6-6-6-6" />
                                                                </svg>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            )
                                        })}

                                        {/* New class card */}
                                        <div
                                            onClick={() => setShowCreateModal(true)}
                                            className="rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all duration-200"
                                            style={{ borderColor: T.cardBorder, minHeight: '160px', backgroundColor: 'transparent' }}
                                            onMouseEnter={e => { e.currentTarget.style.borderColor = T.primaryColor; e.currentTarget.style.backgroundColor = isDark ? 'rgba(107,93,231,0.08)' : '#EAF0EC' }}
                                            onMouseLeave={e => { e.currentTarget.style.borderColor = T.cardBorder; e.currentTarget.style.backgroundColor = 'transparent' }}
                                        >
                                            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: T.primaryGrad }}>
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                                                </svg>
                                            </div>
                                            <p className="text-xs font-black" style={{ color: T.primaryColor }}>New Class</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* ── Right sidebar widgets ────────────────────── */}
                            <div className="hidden lg:flex flex-col gap-4 w-72 flex-shrink-0">

                                {/* Getting started (compact — when has classes but not fully done) */}
                                {hasClasses && stepsCompleted < gettingStartedSteps.length && (
                                    <div className="rounded-2xl border p-4" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                        <div className="flex items-center justify-between mb-2">
                                            <p className="text-sm font-black" style={{ color: T.textPrimary }}>Getting started 🚀</p>
                                            <span className="text-xs font-bold" style={{ color: T.primaryColor }}>{stepsCompleted}/{gettingStartedSteps.length}</span>
                                        </div>
                                        <div className="w-full h-1.5 rounded-full overflow-hidden mb-3" style={{ backgroundColor: T.progressTrack }}>
                                            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(stepsCompleted / gettingStartedSteps.length) * 100}%`, background: T.progressFill }} />
                                        </div>
                                        <div className="space-y-2">
                                            {gettingStartedSteps.map((step, i) => (
                                                <button key={i} onClick={step.action} className="w-full flex items-center gap-2.5 text-left py-1">
                                                    <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0"
                                                        style={{ background: step.done ? T.stepDoneCheck : T.stepCheckBg, color: step.done ? 'white' : T.stepCheckCol }}>
                                                        {step.done
                                                            ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                                                            : <span className="text-[9px] font-black">{i + 1}</span>
                                                        }
                                                    </div>
                                                    <span className="text-xs font-semibold" style={{ color: step.done ? T.textMuted : T.textPrimary, textDecoration: step.done ? 'line-through' : 'none' }}>
                                                        {step.label}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Daily tip */}
                                <div className="rounded-2xl overflow-hidden" style={{ background: T.tipBg, border: `1.5px solid ${T.tipBorder}` }}>
                                    <div className="px-4 pt-4 pb-1 flex items-center gap-2">
                                        <span className="text-xl">{todaysTip.emoji}</span>
                                        <p className="text-xs font-black uppercase tracking-widest" style={{ color: T.tipLabel }}>Tip of the day</p>
                                    </div>
                                    <p className="px-4 pb-4 text-sm font-semibold leading-relaxed" style={{ color: T.tipText }}>
                                        {todaysTip.tip}
                                    </p>
                                </div>

                                {/* Recent exams */}
                                <div className="rounded-2xl border p-4" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                    <p className="text-sm font-black mb-3" style={{ color: T.textPrimary }}>Recent Exams</p>
                                    {recentExams.length === 0 ? (
                                        <div className="text-center py-5 rounded-xl" style={{ backgroundColor: T.emptyBg }}>
                                            <div className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-2" style={{ backgroundColor: T.emptyIconBg }}>
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={T.emptyIconCol} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                                                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
                                                </svg>
                                            </div>
                                            <p className="text-xs font-bold" style={{ color: T.textMuted }}>No exams yet</p>
                                            <p className="text-xs mt-0.5 font-semibold" style={{ color: T.textMuted, opacity: 0.6 }}>Open a class to create one</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {recentExams.map(exam => {
                                                const s = STATUS_STYLES[exam.status] ?? STATUS_STYLES.pending
                                                return (
                                                    <div
                                                        key={exam.id}
                                                        className="flex items-start gap-3 p-2.5 rounded-xl cursor-pointer transition-all"
                                                        style={{ backgroundColor: T.raisedBg }}
                                                        onClick={() => navigate(`/classes/${exam.class_id}?tab=oral-exams`)}
                                                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.raisedHover)}
                                                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = T.raisedBg)}
                                                    >
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-bold truncate" style={{ color: T.textPrimary }}>{exam.title}</p>
                                                            <p className="text-xs font-semibold truncate mt-0.5" style={{ color: T.textMuted }}>{exam.className}</p>
                                                        </div>
                                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.bg, color: s.color }}>
                                                            {s.label}
                                                        </span>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>

                            </div>
                        </div>
                    </div>
                </main>
            </div>
        </>
    )
}

export default Dashboard
