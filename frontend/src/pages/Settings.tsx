import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUser, useAuth, useClerk } from '@clerk/react'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import { useAdminNotifications } from '../hooks/useAdminNotifications'
import { api } from '../lib/api'
import TeacherEnrollmentModal from '../components/TeacherEnrollmentModal'

type SettingsTab = 'enrollment' | 'oral-exam' | 'presentations' | 'classes' | 'account'

const TABS: { key: SettingsTab; label: string }[] = [
    { key: 'enrollment',    label: 'Voice Enrollment' },
    { key: 'oral-exam',     label: 'Oral Exam' },
    { key: 'presentations', label: 'Presentations' },
    { key: 'classes',       label: 'Classes' },
    { key: 'account',       label: 'Account' },
]

function loadJSON(key: string) {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}') } catch { return {} }
}

export default function Settings() {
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
        headerText:        isDark ? '#E8E6F0' : '#1A1714',
        cardBg:            isDark ? '#1A1A2E' : '#FFFFFF',
        cardBorder:        isDark ? '#2D2D42' : '#E0DDD6',
        cardShadow:        isDark ? '0 1px 4px rgba(0,0,0,0.4), 0 6px 20px rgba(0,0,0,0.3)' : '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.07)',
        raisedBg:          isDark ? '#252538' : '#F0EAE4',
        inputBg:           isDark ? '#1A1A2E' : '#FFFFFF',
        inputBorder:       isDark ? '#2D2D42' : '#E0DDD6',
        inputBorderF:      isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        inputText:         isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textPrimary:       isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted:         isDark ? '#9B99B0' : 'var(--color-brand-muted)',
        tabActiveBorder:   isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        tabActiveText:     isDark ? '#E8E6F0' : '#1A1714',
        tabBorder:         isDark ? '#2D2D42' : '#E0DDD6',
        primaryGrad:       'linear-gradient(135deg, #0C2F2F 0%, #145454 100%)',
    }

    const fullName = user?.fullName ?? user?.firstName ?? 'Teacher'
    const email = user?.primaryEmailAddress?.emailAddress ?? ''
    const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    const [activeTab, setActiveTab] = useState<SettingsTab>('enrollment')
    const [showUserMenu, setShowUserMenu] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const userMenuRef = useRef<HTMLDivElement>(null)

    // Voice enrollment
    const [enrolled, setEnrolled] = useState<boolean | null>(null)
    const [showEnrollmentModal, setShowEnrollmentModal] = useState(false)
    const [removingEnrollment, setRemovingEnrollment] = useState(false)

    // Exam defaults
    const [examSpeakers, setExamSpeakers] = useState<number>(() => loadJSON('cf_prefs_exam').speakers ?? 2)
    const [examTeacherInAudio, setExamTeacherInAudio] = useState<boolean>(() => loadJSON('cf_prefs_exam').teacherInAudio ?? true)
    const [examSaved, setExamSaved] = useState(false)
    const savedExam = useRef({ speakers: loadJSON('cf_prefs_exam').speakers ?? 2, teacherInAudio: loadJSON('cf_prefs_exam').teacherInAudio ?? true })
    const examDirty = examSpeakers !== savedExam.current.speakers || examTeacherInAudio !== savedExam.current.teacherInAudio

    // Presentation defaults
    const [presSlides, setPresSlides] = useState<number>(() => loadJSON('cf_prefs_presentation').slides ?? 10)
    const [presTone, setPresTone] = useState<string>(() => loadJSON('cf_prefs_presentation').tone ?? 'Conversational')
    const [presSaved, setPresSaved] = useState(false)
    const savedPres = useRef({ slides: loadJSON('cf_prefs_presentation').slides ?? 10, tone: loadJSON('cf_prefs_presentation').tone ?? 'Conversational' })
    const presDirty = presSlides !== savedPres.current.slides || presTone !== savedPres.current.tone

    // Class defaults
    const [classLevel, setClassLevel] = useState<string>(() => loadJSON('cf_prefs_class').level ?? 'B1')
    const [classSubject, setClassSubject] = useState<string>(() => loadJSON('cf_prefs_class').subject ?? 'English')
    const [classSaved, setClassSaved] = useState(false)
    const savedClass = useRef({ level: loadJSON('cf_prefs_class').level ?? 'B1', subject: loadJSON('cf_prefs_class').subject ?? 'English' })
    const classDirty = classLevel !== savedClass.current.level || classSubject !== savedClass.current.subject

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
            api.enrollment.status(token).then(s => setEnrolled(s.enrolled)).catch(() => setEnrolled(false))
        })
    }, [])

    const handleSignOut = async () => { await signOut(); navigate('/signin') }

    const handleRemoveEnrollment = async () => {
        const token = await getToken()
        if (!token) return
        setRemovingEnrollment(true)
        try { await api.enrollment.delete(token); setEnrolled(false) }
        catch { /* silent */ } finally { setRemovingEnrollment(false) }
    }

    const handleEnrolled = () => {
        getToken().then(token => {
            if (!token) return
            api.enrollment.status(token).then(s => setEnrolled(s.enrolled)).catch(() => {})
        })
    }

    const saveExamPrefs = () => {
        localStorage.setItem('cf_prefs_exam', JSON.stringify({ speakers: examSpeakers, teacherInAudio: examTeacherInAudio }))
        savedExam.current = { speakers: examSpeakers, teacherInAudio: examTeacherInAudio }
        setExamSaved(true); setTimeout(() => setExamSaved(false), 2000)
    }
    const savePresPrefs = () => {
        localStorage.setItem('cf_prefs_presentation', JSON.stringify({ slides: presSlides, tone: presTone }))
        savedPres.current = { slides: presSlides, tone: presTone }
        setPresSaved(true); setTimeout(() => setPresSaved(false), 2000)
    }
    const saveClassPrefs = () => {
        localStorage.setItem('cf_prefs_class', JSON.stringify({ level: classLevel, subject: classSubject }))
        savedClass.current = { level: classLevel, subject: classSubject }
        setClassSaved(true); setTimeout(() => setClassSaved(false), 2000)
    }

    // ── Shared field helpers ──────────────────────────────────────────────────

    const inputClass = "w-full px-3 py-2.5 rounded-lg text-sm border outline-none transition-all"
    const inputStyle = { backgroundColor: T.inputBg, borderColor: T.inputBorder, color: T.inputText }
    const primaryBtnStyle = { background: T.primaryGrad, color: 'white', border: 'none' }

    function Field({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
        return (
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 px-6 py-5 border-b last:border-0" style={{ borderColor: T.cardBorder }}>
                <div className="sm:w-56 flex-shrink-0">
                    <p className="text-sm font-medium" style={{ color: T.textPrimary }}>{label}</p>
                    {description && <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{description}</p>}
                </div>
                <div className="flex-1">{children}</div>
            </div>
        )
    }

    function SaveButton({ saved, onClick, disabled }: { saved: boolean; onClick: () => void; disabled?: boolean }) {
        return (
            <button
                onClick={onClick}
                disabled={disabled}
                className="mt-4 px-5 py-2 rounded-lg text-sm font-semibold transition-all"
                style={{
                    ...primaryBtnStyle,
                    opacity: disabled ? 0.35 : 1,
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    filter: disabled ? 'saturate(0.4)' : 'none',
                }}
                onMouseEnter={e => { if (!disabled) e.currentTarget.style.opacity = '0.85' }}
                onMouseLeave={e => { if (!disabled) e.currentTarget.style.opacity = '1' }}
            >
                {saved ? '✓ Saved' : 'Save changes'}
            </button>
        )
    }

    // ── Tab panels ────────────────────────────────────────────────────────────

    function TabEnrollment() {
        return (
            <div>
                <div className="mb-6">
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Voice Enrollment</h2>
                    <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>
                        Enroll your voice so it is automatically excluded from oral exam transcripts and scores.
                    </p>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ boxShadow: T.cardShadow, backgroundColor: T.cardBg }}>
                    <Field label="Enrollment status" description="Your current enrollment state">
                        {enrolled === null ? (
                            <p className="text-sm" style={{ color: T.textMuted }}>Checking...</p>
                        ) : enrolled ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full" style={{ backgroundColor: '#D1FAE5', color: '#065F46' }}>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                                Enrolled
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full" style={{ backgroundColor: '#FEF3C7', color: '#92400E' }}>
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" />
                                Not enrolled
                            </span>
                        )}
                    </Field>
                    {enrolled !== null && (
                        <Field label={enrolled ? 'Manage enrollment' : 'Get started'} description={enrolled ? 'Re-record or remove your voice sample' : 'Record a short passage to enroll'}>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowEnrollmentModal(true)}
                                    className="px-4 py-2 rounded-lg text-sm font-semibold transition-opacity"
                                    style={primaryBtnStyle}
                                    onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
                                    onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
                                >
                                    {enrolled ? 'Re-record' : 'Enroll now'}
                                </button>
                                {enrolled && (
                                    <button
                                        onClick={handleRemoveEnrollment}
                                        disabled={removingEnrollment}
                                        className="px-4 py-2 rounded-lg text-sm font-semibold border transition-all"
                                        style={{ backgroundColor: 'transparent', borderColor: '#F87171', color: '#F87171', opacity: removingEnrollment ? 0.6 : 1 }}
                                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(248,113,113,0.08)')}
                                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                    >
                                        {removingEnrollment ? 'Removing...' : 'Remove'}
                                    </button>
                                )}
                            </div>
                        </Field>
                    )}
                </div>
            </div>
        )
    }

    function TabOralExam() {
        return (
            <div>
                <div className="mb-6">
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Oral Exam Defaults</h2>
                    <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>
                        Default values applied when uploading a new oral exam recording.
                    </p>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ boxShadow: T.cardShadow, backgroundColor: T.cardBg }}>
                    <Field label="Default speakers expected" description="How many speakers are typically in the recording">
                        <input
                            type="number" min={1} max={6} value={examSpeakers}
                            onChange={e => setExamSpeakers(Number(e.target.value))}
                            className={inputClass} style={{ ...inputStyle, maxWidth: 100 }}
                            onFocus={e => (e.currentTarget.style.borderColor = T.inputBorderF)}
                            onBlur={e => (e.currentTarget.style.borderColor = T.inputBorder)}
                        />
                    </Field>
                    <Field label="Teacher in audio" description="Whether you are typically present in the recording">
                        <label className="inline-flex items-center gap-3 cursor-pointer">
                            <div
                                className="relative w-10 h-6 rounded-full transition-colors cursor-pointer"
                                style={{ backgroundColor: examTeacherInAudio ? '#145454' : (isDark ? '#2D2D42' : '#D1D5DB') }}
                                onClick={() => setExamTeacherInAudio(v => !v)}
                            >
                                <div
                                    className="absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform"
                                    style={{ transform: examTeacherInAudio ? 'translateX(16px)' : 'translateX(0)' }}
                                />
                            </div>
                            <span className="text-sm" style={{ color: T.textPrimary }}>
                                {examTeacherInAudio ? 'Yes — filter my voice' : 'No — students only'}
                            </span>
                        </label>
                    </Field>
                    <div className="px-6 pb-5 pt-1">
                        <SaveButton saved={examSaved} onClick={saveExamPrefs} disabled={!examDirty} />
                    </div>
                </div>
            </div>
        )
    }

    function TabPresentations() {
        return (
            <div>
                <div className="mb-6">
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Presentation Defaults</h2>
                    <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>
                        Pre-fill these values when generating a new presentation.
                    </p>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ boxShadow: T.cardShadow, backgroundColor: T.cardBg }}>
                    <Field label="Default slide count" description="Number of slides to generate by default">
                        <input
                            type="number" min={5} max={20} value={presSlides}
                            onChange={e => setPresSlides(Number(e.target.value))}
                            className={inputClass} style={{ ...inputStyle, maxWidth: 100 }}
                            onFocus={e => (e.currentTarget.style.borderColor = T.inputBorderF)}
                            onBlur={e => (e.currentTarget.style.borderColor = T.inputBorder)}
                        />
                    </Field>
                    <Field label="Default tone" description="Writing style used across all slides">
                        <select
                            value={presTone} onChange={e => setPresTone(e.target.value)}
                            className={inputClass} style={{ ...inputStyle, maxWidth: 220 }}
                            onFocus={e => (e.currentTarget.style.borderColor = T.inputBorderF)}
                            onBlur={e => (e.currentTarget.style.borderColor = T.inputBorder)}
                        >
                            {['Formal', 'Conversational', 'Academic', 'Fun'].map(t => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </Field>
                    <div className="px-6 pb-5 pt-1">
                        <SaveButton saved={presSaved} onClick={savePresPrefs} disabled={!presDirty} />
                    </div>
                </div>
            </div>
        )
    }

    function TabClasses() {
        return (
            <div>
                <div className="mb-6">
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Class Defaults</h2>
                    <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>
                        Pre-fill these values when creating a new class.
                    </p>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ boxShadow: T.cardShadow, backgroundColor: T.cardBg }}>
                    <Field label="Default level" description="CEFR level applied to new classes">
                        <select
                            value={classLevel} onChange={e => setClassLevel(e.target.value)}
                            className={inputClass} style={{ ...inputStyle, maxWidth: 140 }}
                            onFocus={e => (e.currentTarget.style.borderColor = T.inputBorderF)}
                            onBlur={e => (e.currentTarget.style.borderColor = T.inputBorder)}
                        >
                            {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(l => (
                                <option key={l} value={l}>{l}</option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Default subject" description="Subject pre-filled when creating classes">
                        <input
                            type="text" value={classSubject}
                            onChange={e => setClassSubject(e.target.value)}
                            className={inputClass} style={{ ...inputStyle, maxWidth: 280 }}
                            onFocus={e => (e.currentTarget.style.borderColor = T.inputBorderF)}
                            onBlur={e => (e.currentTarget.style.borderColor = T.inputBorder)}
                        />
                    </Field>
                    <div className="px-6 pb-5 pt-1">
                        <SaveButton saved={classSaved} onClick={saveClassPrefs} disabled={!classDirty} />
                    </div>
                </div>
            </div>
        )
    }

    function TabAccount() {
        return (
            <div>
                <div className="mb-6">
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Account</h2>
                    <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>
                        Manage your account data. These actions are irreversible.
                    </p>
                </div>
                <div
                    className="rounded-2xl overflow-hidden"
                    style={{ boxShadow: T.cardShadow, backgroundColor: isDark ? 'rgba(127,29,29,0.12)' : '#FFF5F5' }}
                >
                    <Field label="Export my data" description="Download a copy of all your classes, students, exams and presentations.">
                        <button
                            disabled
                            className="px-4 py-2 rounded-lg text-sm font-semibold border"
                            style={{ backgroundColor: 'transparent', borderColor: isDark ? 'rgba(248,113,113,0.4)' : '#FECACA', color: '#F87171', opacity: 0.45, cursor: 'not-allowed' }}
                        >
                            Export my data
                        </button>
                    </Field>
                    <Field label="Delete account" description="Permanently remove your account and all associated data. This cannot be undone.">
                        <button
                            disabled
                            className="px-4 py-2 rounded-lg text-sm font-semibold border"
                            style={{ backgroundColor: 'transparent', borderColor: isDark ? 'rgba(248,113,113,0.4)' : '#FECACA', color: '#F87171', opacity: 0.45, cursor: 'not-allowed' }}
                        >
                            Delete account
                        </button>
                    </Field>
                </div>
            </div>
        )
    }

    // ── Sidebar ───────────────────────────────────────────────────────────────

    const navItems = [
        { label: 'Dashboard', active: false, onClick: () => navigate('/'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></svg> },
        { label: 'My Classes', active: false, onClick: () => navigate('/classes'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg> },
        { label: 'Profile', active: false, onClick: () => navigate('/profile'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg> },
        { label: 'Settings', active: true, onClick: () => navigate('/settings'), icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg> },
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

    // ── Render ────────────────────────────────────────────────────────────────

    return (
        <>
            {showEnrollmentModal && (
                <TeacherEnrollmentModal isDark={isDark} onClose={() => setShowEnrollmentModal(false)} onEnrolled={handleEnrolled} />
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
                    <header className="sticky top-0 z-10 px-4 md:px-10 pt-4 md:pt-8 pb-0 border-b" style={{ backgroundColor: T.headerBg, backdropFilter: 'blur(8px)', borderColor: T.tabBorder }}>
                        <div className="flex items-center justify-between mb-4">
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
                                <div>
                                    <h1 className="text-xl font-bold" style={{ color: T.textPrimary }}>Settings</h1>
                                    <p className="text-sm mt-0.5 hidden sm:block" style={{ color: T.textMuted }}>Manage your account settings and preferences.</p>
                                </div>
                            </div>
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
                        </div>

                        {/* Tab bar */}
                        <div className="flex gap-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                            {TABS.map(tab => (
                                <button
                                    key={tab.key}
                                    onClick={() => setActiveTab(tab.key)}
                                    className="px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px"
                                    style={{
                                        color: activeTab === tab.key ? T.tabActiveText : T.textMuted,
                                        borderColor: activeTab === tab.key ? T.tabActiveBorder : 'transparent',
                                    }}
                                    onMouseEnter={e => { if (activeTab !== tab.key) e.currentTarget.style.color = T.textPrimary }}
                                    onMouseLeave={e => { if (activeTab !== tab.key) e.currentTarget.style.color = T.textMuted }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </header>

                    {/* Tab content */}
                    <div className="px-6 md:px-10 py-8 max-w-3xl">
                        {activeTab === 'enrollment'    && <TabEnrollment />}
                        {activeTab === 'oral-exam'     && <TabOralExam />}
                        {activeTab === 'presentations' && <TabPresentations />}
                        {activeTab === 'classes'       && <TabClasses />}
                        {activeTab === 'account'       && <TabAccount />}
                    </div>
                </main>
            </div>
        </>
    )
}
