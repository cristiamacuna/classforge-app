import { useState, useRef, useEffect } from 'react'
import { useUser, useClerk, useAuth } from '@clerk/react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { Class, UpdateClassData, Student, CreateStudentData, UpdateStudentData, GeneratedResource } from '../lib/api'
import { PresentationWorkflow } from '../components/PresentationWorkflow'
import OralExamsTab from '../components/OralExamsTab'
import { RevealPresentation } from '../components/RevealPresentation'
import { PRESET_PALETTES } from '../types/presentation'
import { useAgent } from '../contexts/AgentContext'
import { useTheme } from '../contexts/ThemeContext'
import { useImpersonation } from '../contexts/ImpersonationContext'
import { useAdminNotifications } from '../hooks/useAdminNotifications'

type Tab = 'overview' | 'students' | 'ai-tools' | 'oral-exams'

const LEVEL_COLORS: Record<string, string> = {
    A1: '#6B8F71',
    A2: '#4A7C59',
    B1: '#D4943A',
    B2: '#145454',
    C1: '#0C2F2F',
    C2: '#6B5E54',
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

// ── Edit Modal ─────────────────────────────────────────────────────────────────
interface EditModalProps {
    cls: Class
    onClose: () => void
    onSaved: (updated: Class) => void
}

function EditClassModal({ cls, onClose, onSaved }: EditModalProps) {
    const { getToken } = useAuth()
    const { isDark } = useTheme()
    const TM = {
        modalBg: isDark ? '#1A1A2E' : 'white',
        modalBorder: isDark ? '#2D2D42' : '#E5DDD4',
        modalShadow: isDark ? '0 24px 64px rgba(0,0,0,0.5)' : '0 24px 64px rgba(12,47,47,0.18)',
        headerBorder: isDark ? '#2D2D42' : '#F0EAE4',
        inputBg: isDark ? '#252538' : 'white',
        inputBorder: isDark ? '#2D2D42' : '#E5DDD4',
        cancelBtnBorder: isDark ? '#2D2D42' : '#E5DDD4',
        cancelBtnHoverBg: isDark ? '#252538' : '#F9F5F1',
        textPrimary: isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted: isDark ? '#9B99B0' : 'var(--color-brand-muted)',
    }
    const [name, setName] = useState(cls.name)
    const [level, setLevel] = useState(cls.level)
    const [topic, setTopic] = useState(cls.topic ?? '')
    const [description, setDescription] = useState(cls.description ?? '')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const handleSave = async () => {
        if (!name.trim() || !level) return
        setSaving(true)
        setError('')
        try {
            const token = await getToken()
            if (!token) return
            const data: UpdateClassData = {
                name: name.trim(),
                level,
                topic: topic.trim() || undefined,
                description: description.trim() || undefined,
            }
            const updated = await api.classes.update(token, cls.id, data)
            onSaved(updated)
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to save')
            setSaving(false)
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(12, 47, 47, 0.4)', backdropFilter: 'blur(4px)' }}
            onClick={e => { if (e.target === e.currentTarget) onClose() }}
        >
            <div
                className="rounded-2xl w-full max-w-md"
                style={{ backgroundColor: TM.modalBg, border: `1px solid ${TM.modalBorder}`, boxShadow: TM.modalShadow, animation: 'fadeInUp 0.2s ease-out' }}
            >
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b" style={{ borderColor: TM.headerBorder }}>
                    <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: TM.textPrimary }}>Edit Class</h2>
                    <button
                        onClick={onClose}
                        className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
                        style={{ color: TM.textMuted }}
                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = TM.cancelBtnHoverBg)}
                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                <div className="px-6 py-5 space-y-4">
                    {error && (
                        <div className="text-sm px-4 py-3 rounded-xl" style={{ backgroundColor: '#FEF2F2', color: '#991B1B' }}>{error}</div>
                    )}

                    <div>
                        <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>Class Name</label>
                        <input
                            type="text"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder="e.g. English B2 — Morning Group"
                            className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all"
                            style={{ borderColor: TM.inputBorder, color: TM.textPrimary, backgroundColor: TM.inputBg }}
                            onFocus={e => { e.target.style.borderColor = 'var(--color-brand-accent)'; e.target.style.boxShadow = '0 0 0 3px rgba(212,148,58,0.12)' }}
                            onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>Level</label>
                        <div className="flex gap-2 flex-wrap">
                            {LEVELS.map(l => (
                                <button
                                    key={l}
                                    onClick={() => setLevel(l)}
                                    className="px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all"
                                    style={{
                                        borderColor: level === l ? (LEVEL_COLORS[l] ?? '#145454') : TM.inputBorder,
                                        backgroundColor: level === l ? (LEVEL_COLORS[l] ?? '#145454') : 'transparent',
                                        color: level === l ? 'white' : TM.textMuted,
                                    }}
                                >
                                    {l}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>
                            Current Topic <span style={{ color: TM.textMuted, fontWeight: 400 }}>(optional)</span>
                        </label>
                        <input
                            type="text"
                            value={topic}
                            onChange={e => setTopic(e.target.value)}
                            placeholder="e.g. Present Perfect vs Past Simple"
                            className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all"
                            style={{ borderColor: TM.inputBorder, color: TM.textPrimary, backgroundColor: TM.inputBg }}
                            onFocus={e => { e.target.style.borderColor = 'var(--color-brand-accent)'; e.target.style.boxShadow = '0 0 0 3px rgba(212,148,58,0.12)' }}
                            onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>
                            Description <span style={{ color: TM.textMuted, fontWeight: 400 }}>(optional)</span>
                        </label>
                        <textarea
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            rows={3}
                            placeholder="Brief description of this class..."
                            className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all resize-none"
                            style={{ borderColor: TM.inputBorder, color: TM.textPrimary, backgroundColor: TM.inputBg }}
                            onFocus={e => { e.target.style.borderColor = 'var(--color-brand-accent)'; e.target.style.boxShadow = '0 0 0 3px rgba(212,148,58,0.12)' }}
                            onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>
                </div>

                <div className="flex gap-3 px-6 pb-6">
                    <button
                        onClick={onClose}
                        className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-all"
                        style={{ borderColor: TM.cancelBtnBorder, color: TM.textMuted }}
                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = TM.cancelBtnHoverBg)}
                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={!name.trim() || !level || saving}
                        className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-all"
                        style={{
                            background: (!name.trim() || !level || saving)
                                ? '#C5C0BB'
                                : 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)',
                            cursor: (!name.trim() || !level || saving) ? 'not-allowed' : 'pointer',
                        }}
                    >
                        {saving ? 'Saving…' : 'Save Changes'}
                    </button>
                </div>
            </div>
        </div>
    )
}

// ── Student Form Modal (add + edit) ────────────────────────────────────────────
interface StudentFormModalProps {
    classId: string
    student?: Student | null   // null/undefined = add mode, Student = edit mode
    onClose: () => void
    onSaved: (student: Student, isEdit: boolean) => void
}

function StudentFormModal({ classId, student, onClose, onSaved }: StudentFormModalProps) {
    const { getToken } = useAuth()
    const { isDark } = useTheme()
    const TM = {
        modalBg: isDark ? '#1A1A2E' : 'white',
        modalBorder: isDark ? '#2D2D42' : '#E5DDD4',
        modalShadow: isDark ? '0 24px 64px rgba(0,0,0,0.5)' : '0 24px 64px rgba(12,47,47,0.18)',
        headerBorder: isDark ? '#2D2D42' : '#F0EAE4',
        inputBg: isDark ? '#252538' : 'white',
        inputBorder: isDark ? '#2D2D42' : '#E5DDD4',
        cancelBtnBorder: isDark ? '#2D2D42' : '#E5DDD4',
        cancelBtnHoverBg: isDark ? '#252538' : '#F9F5F1',
        textPrimary: isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted: isDark ? '#9B99B0' : 'var(--color-brand-muted)',
    }
    const isEdit = !!student
    const [firstName, setFirstName] = useState(student?.first_name ?? '')
    const [lastName, setLastName] = useState(student?.last_name ?? '')
    const [email, setEmail] = useState(student?.email ?? '')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const handleSave = async () => {
        if (!firstName.trim() || !lastName.trim()) return
        setSaving(true)
        setError('')
        try {
            const token = await getToken()
            if (!token) return
            let result: Student
            if (isEdit && student) {
                const data: UpdateStudentData = {
                    first_name: firstName.trim(),
                    last_name: lastName.trim(),
                    email: email.trim() || undefined,
                }
                result = await api.students.update(token, student.id, data)
            } else {
                const data: CreateStudentData = {
                    class_id: classId,
                    first_name: firstName.trim(),
                    last_name: lastName.trim(),
                    email: email.trim() || undefined,
                }
                result = await api.students.create(token, data)
            }
            onSaved(result, isEdit)
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to save')
            setSaving(false)
        }
    }

    const inputStyle = {
        borderColor: TM.inputBorder,
        color: TM.textPrimary,
        backgroundColor: TM.inputBg,
    }
    const focusStyle = {
        borderColor: 'var(--color-brand-accent)',
        boxShadow: '0 0 0 3px rgba(212,148,58,0.12)',
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(12, 47, 47, 0.4)', backdropFilter: 'blur(4px)' }}
            onClick={e => { if (e.target === e.currentTarget) onClose() }}
        >
            <div
                className="rounded-2xl w-full max-w-md"
                style={{ backgroundColor: TM.modalBg, border: `1px solid ${TM.modalBorder}`, boxShadow: TM.modalShadow, animation: 'fadeInUp 0.2s ease-out' }}
            >
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b" style={{ borderColor: TM.headerBorder }}>
                    <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: TM.textPrimary }}>
                        {isEdit ? 'Edit Student' : 'Add Student'}
                    </h2>
                    <button
                        onClick={onClose}
                        className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
                        style={{ color: TM.textMuted }}
                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = TM.cancelBtnHoverBg)}
                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                <div className="px-6 py-5 space-y-4">
                    {error && (
                        <div className="text-sm px-4 py-3 rounded-xl" style={{ backgroundColor: '#FEF2F2', color: '#991B1B' }}>{error}</div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>First Name</label>
                            <input
                                type="text"
                                value={firstName}
                                onChange={e => setFirstName(e.target.value)}
                                placeholder="María"
                                autoFocus
                                className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all"
                                style={inputStyle}
                                onFocus={e => Object.assign(e.target.style, focusStyle)}
                                onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>Last Name</label>
                            <input
                                type="text"
                                value={lastName}
                                onChange={e => setLastName(e.target.value)}
                                placeholder="García"
                                className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all"
                                style={inputStyle}
                                onFocus={e => Object.assign(e.target.style, focusStyle)}
                                onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1.5" style={{ color: TM.textPrimary }}>
                            Email <span style={{ color: TM.textMuted, fontWeight: 400 }}>(optional)</span>
                        </label>
                        <input
                            type="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all"
                            style={inputStyle}
                            onFocus={e => Object.assign(e.target.style, focusStyle)}
                            onBlur={e => { e.target.style.borderColor = TM.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>
                </div>

                <div className="flex gap-3 px-6 pb-6">
                    <button
                        onClick={onClose}
                        className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-all"
                        style={{ borderColor: TM.cancelBtnBorder, color: TM.textMuted }}
                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = TM.cancelBtnHoverBg)}
                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={!firstName.trim() || !lastName.trim() || saving}
                        className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-all"
                        style={{
                            background: (!firstName.trim() || !lastName.trim() || saving)
                                ? '#C5C0BB'
                                : 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)',
                            cursor: (!firstName.trim() || !lastName.trim() || saving) ? 'not-allowed' : 'pointer',
                        }}
                    >
                        {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Student'}
                    </button>
                </div>
            </div>
        </div>
    )
}

// ── Main component ─────────────────────────────────────────────────────────────
function ClassDetail() {
    const { isOpen: agentOpen, toggle: toggleAgent } = useAgent()
    const { isDark, toggle: toggleTheme } = useTheme()
    const { impersonation } = useImpersonation()
    const { total: adminBadge } = useAdminNotifications()
    const T = {
        mainBg:          isDark ? '#0F0F1A' : 'var(--color-brand-cream)',
        sidebarBg:       isDark ? 'linear-gradient(160deg, #0A0A14 0%, #10101E 100%)' : '#FFFFFF',
        sidebarBorderR:  isDark ? 'none' : '1px solid #E8E4DC',
        sidebarText:     isDark ? 'rgba(255,255,255,0.9)' : '#1A1714',
        sidebarTextMuted:isDark ? 'rgba(255,255,255,0.45)' : 'rgba(26,23,20,0.42)',
        sidebarTextMuted2:isDark ? 'rgba(255,255,255,0.35)' : 'rgba(26,23,20,0.32)',
        sidebarActiveBg: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(58,107,74,0.1)',
        sidebarHoverBg:  isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)',
        sidebarHoverCol: isDark ? 'rgba(255,255,255,0.85)' : '#1A1714',
        sidebarBorderCol:isDark ? 'rgba(255,255,255,0.08)' : '#E8E4DC',
        sidebarIconAct:  isDark ? '#A78BFA' : '#3A6B4A',
        sidebarUserMenuBg:isDark ? '#0D0D1A' : '#F8F7F5',
        sidebarUserMenuBorder:isDark ? 'rgba(255,255,255,0.1)' : '#E8E4DC',
        sidebarUserMenuShadow:isDark ? '0 -8px 24px rgba(0,0,0,0.5)' : '0 -8px 24px rgba(0,0,0,0.1)',
        headerBg:        isDark ? 'rgba(15,15,26,0.95)' : 'rgba(247,246,244,0.95)',
        headerBorder:    isDark ? '#1E1E30' : '#E0DDD6',
        headerText:      isDark ? '#E8E6F0' : '#1A1714',
        headerHover:     isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)',
        cardBg:          isDark ? '#1A1A2E' : '#FFFFFF',
        cardBorder:      isDark ? '#2D2D42' : '#E0DDD6',
        cardBorderLight: isDark ? '#252538' : '#EEF0EB',
        inputBg:         isDark ? '#1A1A2E' : '#FFFFFF',
        inputBorder:     isDark ? '#2D2D42' : '#E0DDD6',
        inputBorderF:    isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        inputText:       isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textPrimary:     isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        textMuted:       isDark ? '#9B99B0' : 'var(--color-brand-muted)',
        textAccent:      isDark ? '#A78BFA' : 'var(--color-brand-accent)',
        raisedBg:        isDark ? '#252538' : '#F0EAE4',
        raisedHover:     isDark ? '#2D2D42' : '#E8E0D6',
        primaryGrad:     isDark ? 'linear-gradient(135deg, #6B5DE7 0%, #4A3FBF 100%)' : 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)',
        tabBorder:       isDark ? '#2D2D42' : '#E0DDD6',
        tabActiveBorder: isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        tabActiveText:   isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        editBtnBg:       isDark ? '#1A1A2E' : 'white',
        editBtnBorder:   isDark ? '#2D2D42' : '#E0DDD6',
        editBtnHoverBorder: isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        editBtnHoverBg:  isDark ? '#252538' : '#FDF9F4',
        emptyIconBg:     isDark ? '#252538' : '#F0EAE4',
        modalBg:         isDark ? '#1A1A2E' : 'white',
        modalBorder:     isDark ? '#2D2D42' : '#E5DDD4',
        modalShadow:     isDark ? '0 24px 64px rgba(0,0,0,0.5)' : '0 24px 64px rgba(12,47,47,0.18)',
        modalHeaderBorder: isDark ? '#2D2D42' : '#F0EAE4',
        cancelBtnBorder: isDark ? '#2D2D42' : '#E5DDD4',
        cancelBtnHoverBg:isDark ? '#252538' : '#F9F5F1',
        studentRowBorder:isDark ? '#252538' : '#F0EAE4',
        studentEditHoverBg:isDark ? '#252538' : '#F0EAE4',
        toolCardBg:      isDark ? '#1A1A2E' : 'white',
        toolCardBorder:  isDark ? '#2D2D42' : '#E5DDD4',
        toolIconBg:      isDark ? '#2D2D42' : 'var(--color-brand-deep)',
        disabledBtnBg:   isDark ? '#252538' : '#FAFAFA',
        disabledBtnBorder:isDark ? '#2D2D42' : '#E5DDD4',
    }

    const { id } = useParams<{ id: string }>()
    const navigate = useNavigate()
    const { user } = useUser()
    const { signOut } = useClerk()
    const { getToken } = useAuth()

    const [cls, setCls] = useState<Class | null>(null)
    const [students, setStudents] = useState<Student[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [searchParams, setSearchParams] = useSearchParams()
    const VALID_TABS: Tab[] = ['overview', 'students', 'ai-tools', 'oral-exams']
    const tabParam = searchParams.get('tab') as Tab | null
    const activeTab: Tab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'overview'
    const setActiveTab = (tab: Tab) => setSearchParams(tab === 'overview' ? {} : { tab }, { replace: true })
    const [activeTool, setActiveTool] = useState<'presentation' | null>(null)
    const [showUserMenu, setShowUserMenu] = useState(false)
    const [showEditModal, setShowEditModal] = useState(false)
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [endingClass, setEndingClass] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const [showStudentModal, setShowStudentModal] = useState(false)
    const [editingStudent, setEditingStudent] = useState<Student | null>(null)
    const [removingStudentId, setRemovingStudentId] = useState<string | null>(null)
    const [pastPresentations, setPastPresentations] = useState<GeneratedResource[]>([])
    const [presentationsLoaded, setPresentationsLoaded] = useState(false)
    const [viewingPresentation, setViewingPresentation] = useState<GeneratedResource | null>(null)
    const [_viewSlideIndex, setViewSlideIndex] = useState<number>(0)
    const [deletingResourceId, setDeletingResourceId] = useState<string | null>(null)

    const userMenuRef = useRef<HTMLDivElement>(null)

    const fullName = user?.fullName ?? user?.firstName ?? 'Teacher'
    const email = user?.primaryEmailAddress?.emailAddress ?? ''
    const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    useEffect(() => {
        const fetchClass = async () => {
            if (!id) return
            try {
                const token = await getToken()
                if (!token) return
                const data = await api.classes.get(token, id)
                setCls(data)
                setStudents(data.students ?? [])
            } catch {
                setError('Class not found')
            } finally {
                setLoading(false)
            }
        }
        fetchClass()
    }, [id])

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setShowUserMenu(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    // Fetch past presentations when the Overview or AI-tools tab is opened
    useEffect(() => {
        if ((activeTab !== 'overview' && activeTab !== 'ai-tools') || !id || presentationsLoaded) return
        getToken().then(token => {
            if (!token) return
            api.presentations.list(token, id)
                .then(list => { setPastPresentations(list); setPresentationsLoaded(true) })
                .catch(() => setPresentationsLoaded(true))
        })
    }, [activeTab, id, presentationsLoaded, getToken])

    const handleSignOut = async () => {
        await signOut()
        navigate('/signin')
    }

    const handleDelete = async () => {
        if (!id) return
        setDeleting(true)
        try {
            const token = await getToken()
            if (!token) return
            await api.classes.delete(token, id)
            navigate('/classes')
        } catch {
            setDeleting(false)
        }
    }

    const handleEndClass = async () => {
        if (!id || !cls) return
        setEndingClass(true)
        try {
            const token = await getToken()
            if (!token) return
            const now = new Date().toISOString()
            const updated = await api.classes.update(token, id, { ended_at: now })
            setCls(updated)
        } catch { /* silent */ } finally { setEndingClass(false) }
    }

    const handleReactivateClass = async () => {
        if (!id || !cls) return
        setEndingClass(true)
        try {
            const token = await getToken()
            if (!token) return
            const updated = await api.classes.update(token, id, { ended_at: '', clear_ended_at: true })
            setCls(updated)
        } catch { /* silent */ } finally { setEndingClass(false) }
    }

    const handleDeleteResource = async (resourceId: string) => {
        const token = await getToken()
        if (!token) return
        setDeletingResourceId(resourceId)
        try {
            await api.presentations.deleteResource(token, resourceId)
            setPastPresentations(prev => prev.filter(p => p.id !== resourceId))
            if (viewingPresentation?.id === resourceId) setViewingPresentation(null)
        } catch { // ignore
        } finally {
            setDeletingResourceId(null)
        }
    }

    const tabs: { key: Tab; label: string }[] = [
        { key: 'overview', label: 'Overview' },
        { key: 'students', label: 'Students' },
        { key: 'ai-tools', label: 'AI Tools' },
        { key: 'oral-exams', label: 'Oral Exams' },
    ]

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
            active: true,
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
        ...((user?.publicMetadata as { role?: string })?.role === 'admin' && !impersonation ? [{ label: 'Admin', active: false, onClick: () => navigate('/admin'), badge: adminBadge || undefined, icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg> }] : []),
    ]

    const sidebarStyle = { background: T.sidebarBg, borderRight: T.sidebarBorderR }

    const sidebar = (
        <aside
            className="hidden md:flex w-64 flex-shrink-0 flex-col h-full"
            style={sidebarStyle}
        >
            <div className="px-6 py-6 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                <div className="flex items-center gap-3">
                    <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-base flex-shrink-0"
                        style={{ backgroundColor: 'var(--color-brand-accent)' }}
                    >
                        C
                    </div>
                    <span className="text-lg font-black tracking-tight" style={{ fontFamily: 'var(--font-display)', color: T.sidebarText }}>
                        ClassForge
                    </span>
                </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {navItems.map(item => (
                    <button
                        key={item.label}
                        onClick={item.onClick}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
                        style={{
                            color: item.active ? T.sidebarText : T.sidebarTextMuted,
                            backgroundColor: item.active ? T.sidebarActiveBg : 'transparent',
                        }}
                        onMouseEnter={e => {
                            if (!item.active) {
                                e.currentTarget.style.backgroundColor = T.sidebarHoverBg
                                e.currentTarget.style.color = T.sidebarHoverCol
                            }
                        }}
                        onMouseLeave={e => {
                            if (!item.active) {
                                e.currentTarget.style.backgroundColor = 'transparent'
                                e.currentTarget.style.color = T.sidebarTextMuted
                            }
                        }}
                    >
                        <span style={{ color: item.active ? T.sidebarIconAct : 'inherit' }}>
                            {item.icon}
                        </span>
                        <span className="flex-1 text-left">{item.label}</span>
                        {(item as any).badge > 0 && (
                          <span className="ml-auto text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#e53e3e', color: 'white', minWidth: '1.25rem', textAlign: 'center' }}>{(item as any).badge}</span>
                        )}
                    </button>
                ))}
            </nav>

            {/* AI Assistant */}
            <div className="px-3 pb-3">
                <button
                    onClick={toggleAgent}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-200"
                    style={{
                        background: isDark
                            ? agentOpen
                                ? 'linear-gradient(135deg, rgba(255,255,255,0.18), rgba(255,255,255,0.10))'
                                : 'linear-gradient(135deg, rgba(100,200,180,0.18), rgba(80,160,200,0.10))'
                            : agentOpen
                                ? 'linear-gradient(135deg, #D6EDE3, #C8E6DB)'
                                : 'linear-gradient(135deg, #EAF5EF, #D6EDE3)',
                        border: isDark
                            ? `1px solid ${agentOpen ? 'rgba(255,255,255,0.2)' : 'rgba(100,220,190,0.3)'}`
                            : `1px solid ${agentOpen ? '#3A6B4A' : '#A8D5BF'}`,
                        color: isDark ? 'white' : '#1C2B1E',
                        boxShadow: isDark && !agentOpen ? '0 0 12px rgba(80,200,170,0.15)' : 'none',
                    }}
                    onMouseEnter={e => {
                        if (!agentOpen) {
                            if (isDark) {
                                e.currentTarget.style.boxShadow = '0 0 18px rgba(80,200,170,0.3)'
                                e.currentTarget.style.borderColor = 'rgba(100,220,190,0.5)'
                            } else {
                                e.currentTarget.style.backgroundColor = '#C8E6DB'
                                e.currentTarget.style.borderColor = '#3A6B4A'
                            }
                        }
                    }}
                    onMouseLeave={e => {
                        if (!agentOpen) {
                            if (isDark) {
                                e.currentTarget.style.boxShadow = '0 0 12px rgba(80,200,170,0.15)'
                                e.currentTarget.style.borderColor = 'rgba(100,220,190,0.3)'
                            } else {
                                e.currentTarget.style.backgroundColor = ''
                                e.currentTarget.style.borderColor = '#A8D5BF'
                            }
                        }
                    }}
                >
                    <span style={{ animation: agentOpen ? 'none' : 'agentPulse 2.5s ease-in-out infinite' }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isDark ? 'rgba(100,230,200,1)' : '#3A6B4A'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                    </span>
                    <span className="flex-1 text-left">AI Assistant</span>
                    {!agentOpen && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full" style={{
                            background: isDark ? 'rgba(100,220,190,0.2)' : 'rgba(58,107,74,0.15)',
                            color: isDark ? 'rgba(100,230,200,1)' : '#3A6B4A',
                        }}>
                            NEW
                        </span>
                    )}
                </button>
                <style>{`
                    @keyframes agentPulse {
                        0%, 100% { opacity: 1; filter: drop-shadow(0 0 0px rgba(100,230,200,0)); }
                        50% { opacity: 0.8; filter: drop-shadow(0 0 4px rgba(100,230,200,0.8)); }
                    }
                `}</style>
            </div>

            <div className="px-3 py-4 border-t relative" style={{ borderColor: T.sidebarBorderCol }} ref={userMenuRef}>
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
                            className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-all"
                            style={{ color: '#F87171' }}
                            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(248,113,113,0.08)')}
                            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                                <polyline points="16 17 21 12 16 7" />
                                <line x1="21" y1="12" x2="9" y2="12" />
                            </svg>
                            Sign out
                        </button>
                    </div>
                )}
                <button
                    onClick={() => setShowUserMenu(v => !v)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all"
                    style={{
                        color: T.sidebarTextMuted,
                        backgroundColor: showUserMenu ? T.sidebarHoverBg : 'transparent',
                    }}
                    onMouseEnter={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = T.sidebarHoverBg }}
                    onMouseLeave={e => { if (!showUserMenu) e.currentTarget.style.backgroundColor = 'transparent' }}
                >
                    <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0"
                        style={{ backgroundColor: 'var(--color-brand-accent)' }}
                    >
                        {initials}
                    </div>
                    <div className="flex-1 min-w-0 text-left">
                        <p className="text-sm font-bold truncate" style={{ color: T.sidebarText }}>{fullName}</p>
                        <p className="text-xs truncate" style={{ color: T.sidebarTextMuted2 }}>{email}</p>
                    </div>
                    <svg
                        width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                        style={{ opacity: 0.4, transform: showUserMenu ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}
                    >
                        <path d="M9 18l6-6-6-6" />
                    </svg>
                </button>
            </div>
        </aside>
    )

    if (loading) {
        return (
            <div className="flex h-screen overflow-hidden" style={{ backgroundColor: T.mainBg, fontFamily: 'var(--font-body)' }}>
                {sidebar}
                <main className="flex-1 flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: T.textAccent, borderTopColor: 'transparent' }} />
                    <p className="text-sm" style={{ color: T.textMuted }}>Loading class…</p>
                </main>
            </div>
        )
    }

    if (error || !cls) {
        return (
            <div className="flex h-screen overflow-hidden" style={{ backgroundColor: T.mainBg, fontFamily: 'var(--font-body)' }}>
                {sidebar}
                <main className="flex-1 flex flex-col items-center justify-center gap-3">
                    <p className="text-sm font-medium" style={{ color: '#991B1B' }}>{error || 'Class not found'}</p>
                    <button onClick={() => navigate('/classes')} className="text-sm underline" style={{ color: T.textMuted }}>
                        Back to classes
                    </button>
                </main>
            </div>
        )
    }

    const levelColor = LEVEL_COLORS[cls.level] ?? '#145454'
    const studentCount = students.length

    return (
        <>
            {showEditModal && (
                <EditClassModal
                    cls={cls}
                    onClose={() => setShowEditModal(false)}
                    onSaved={(updated) => { setCls(updated); setShowEditModal(false) }}
                />
            )}

            {showStudentModal && id && (
                <StudentFormModal
                    classId={id}
                    student={editingStudent}
                    onClose={() => { setShowStudentModal(false); setEditingStudent(null) }}
                    onSaved={(saved, isEdit) => {
                        if (isEdit) {
                            setStudents(prev => prev.map(s => s.id === saved.id ? saved : s))
                        } else {
                            setStudents(prev => [...prev, saved])
                        }
                        setShowStudentModal(false)
                        setEditingStudent(null)
                    }}
                />
            )}

            {showDeleteConfirm && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4"
                    style={{ backgroundColor: 'rgba(12, 47, 47, 0.4)', backdropFilter: 'blur(4px)' }}
                >
                    <div
                        className="rounded-2xl w-full max-w-sm p-6 text-center"
                        style={{ backgroundColor: T.modalBg, border: `1px solid ${T.modalBorder}`, boxShadow: T.modalShadow, animation: 'fadeInUp 0.2s ease-out' }}
                    >
                        <div className="w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: '#FEF2F2' }}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M10 11v6" /><path d="M14 11v6" />
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                            </svg>
                        </div>
                        <h3 className="text-base font-semibold mb-1" style={{ fontFamily: 'var(--font-display)', color: T.textPrimary }}>
                            Delete Class?
                        </h3>
                        <p className="text-sm mb-6" style={{ color: T.textMuted }}>
                            <strong style={{ color: T.textPrimary }}>{cls.name}</strong> and all its data will be permanently removed. This can't be undone.
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowDeleteConfirm(false)}
                                className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-all"
                                style={{ borderColor: T.cancelBtnBorder, color: T.textMuted }}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.cancelBtnHoverBg)}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDelete}
                                disabled={deleting}
                                className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-all"
                                style={{ backgroundColor: '#DC2626', opacity: deleting ? 0.7 : 1 }}
                            >
                                {deleting ? 'Deleting…' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile sidebar overlay */}
            {showMobileMenu && (
                <div className="fixed inset-0 z-50 md:hidden">
                    {/* Full-screen backdrop */}
                    <div
                        className="absolute inset-0"
                        style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
                        onClick={() => setShowMobileMenu(false)}
                    />
                    {/* Sliding drawer */}
                    <aside
                        className="absolute top-0 left-0 h-full w-64 flex flex-col"
                        style={{ ...sidebarStyle, animation: 'drawerSlideIn 0.25s ease-out' }}
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Logo */}
                        <div className="px-6 py-6 border-b" style={{ borderColor: T.sidebarBorderCol }}>
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-base flex-shrink-0" style={{ backgroundColor: 'var(--color-brand-accent)' }}>C</div>
                                <span className="text-lg tracking-tight" style={{ fontFamily: 'var(--font-display)', color: T.sidebarText }}>ClassForge</span>
                            </div>
                        </div>
                        <nav className="flex-1 px-3 py-4 space-y-1">
                            {navItems.map(item => (
                                <button key={item.label} onClick={item.onClick}
                                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium"
                                    style={{ color: item.active ? T.sidebarText : T.sidebarTextMuted, backgroundColor: item.active ? T.sidebarActiveBg : 'transparent' }}
                                >
                                    <span style={{ color: item.active ? 'var(--color-brand-accent-light)' : 'inherit' }}>{item.icon}</span>
                                    <span className="flex-1 text-left">{item.label}</span>
                                    {(item as any).badge > 0 && (
                                      <span className="ml-auto text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#e53e3e', color: 'white', minWidth: '1.25rem', textAlign: 'center' }}>{(item as any).badge}</span>
                                    )}
                                </button>
                            ))}
                        </nav>
                        {/* AI Assistant - mobile */}
                        <div className="px-3 pb-3">
                            <button
                                onClick={() => { setShowMobileMenu(false); toggleAgent(); }}
                                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-200"
                                style={{
                                    background: isDark
                                        ? agentOpen
                                            ? 'linear-gradient(135deg, rgba(255,255,255,0.18), rgba(255,255,255,0.10))'
                                            : 'linear-gradient(135deg, rgba(100,200,180,0.18), rgba(80,160,200,0.10))'
                                        : agentOpen
                                            ? 'linear-gradient(135deg, #D6EDE3, #C8E6DB)'
                                            : 'linear-gradient(135deg, #EAF5EF, #D6EDE3)',
                                    border: isDark
                                        ? `1px solid ${agentOpen ? 'rgba(255,255,255,0.2)' : 'rgba(100,220,190,0.3)'}`
                                        : `1px solid ${agentOpen ? '#3A6B4A' : '#A8D5BF'}`,
                                    color: isDark ? 'white' : '#1C2B1E',
                                }}
                            >
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isDark ? 'rgba(100,230,200,1)' : '#3A6B4A'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                </svg>
                                {agentOpen ? 'Close Assistant' : 'AI Assistant'}
                            </button>
                        </div>
                    </aside>
                </div>
            )}

            <div className="flex h-screen overflow-hidden" style={{ backgroundColor: T.mainBg, fontFamily: 'var(--font-body)' }}>
                {sidebar}

                <main className="flex-1 flex flex-col overflow-y-auto">
                    {/* Top bar */}
                    <header
                        className="sticky top-0 z-10 flex items-center justify-between px-4 md:px-8 py-4 border-b"
                        style={{
                            backgroundColor: T.headerBg,
                            backdropFilter: 'blur(8px)',
                            borderColor: T.headerBorder,
                        }}
                    >
                        {/* Breadcrumb */}
                        <div className="flex items-center gap-2 text-sm min-w-0">
                            <button
                                className="md:hidden p-2 rounded-lg flex-shrink-0 transition-colors"
                                style={{ color: T.textMuted }}
                                onClick={() => setShowMobileMenu(true)}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.raisedBg)}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                            >
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
                                </svg>
                            </button>
                            <button
                                onClick={() => navigate('/classes')}
                                className="hidden sm:block flex-shrink-0 transition-colors"
                                style={{ color: T.textMuted }}
                                onMouseEnter={e => (e.currentTarget.style.color = T.textPrimary)}
                                onMouseLeave={e => (e.currentTarget.style.color = T.textMuted)}
                            >
                                My Classes
                            </button>
                            <svg className="hidden sm:block flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                                style={{ color: T.textMuted, opacity: 0.5 }}>
                                <path d="M9 18l6-6-6-6" />
                            </svg>
                            <span className="font-medium truncate" style={{ color: T.textPrimary }}>{cls.name}</span>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2">
                            {/* Theme toggle */}
                            <button
                                onClick={toggleTheme}
                                className="w-9 h-9 rounded-xl flex items-center justify-center transition-all"
                                style={{ color: T.textMuted, backgroundColor: 'transparent' }}
                                onMouseEnter={e => { e.currentTarget.style.backgroundColor = T.raisedBg; e.currentTarget.style.color = T.textPrimary }}
                                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                            >
                                {isDark
                                    ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
                                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
                                }
                            </button>
                            <button
                                onClick={() => setShowEditModal(true)}
                                className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl text-sm font-semibold border transition-all"
                                style={{ borderColor: T.editBtnBorder, color: T.textPrimary, backgroundColor: T.editBtnBg }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.editBtnHoverBorder; e.currentTarget.style.backgroundColor = T.editBtnHoverBg }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.editBtnBorder; e.currentTarget.style.backgroundColor = T.editBtnBg }}
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                                Edit
                            </button>
                            <button
                                onClick={() => setShowDeleteConfirm(true)}
                                className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl text-sm font-semibold border transition-all"
                                style={{ borderColor: '#FECACA', color: '#DC2626', backgroundColor: '#FEF2F2' }}
                                onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#FEE2E2')}
                                onMouseLeave={e => (e.currentTarget.style.backgroundColor = '#FEF2F2')}
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                    <path d="M10 11v6" /><path d="M14 11v6" />
                                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                </svg>
                                Delete
                            </button>
                        </div>
                    </header>

                    {/* Content */}
                    <div className="flex-1 px-4 md:px-8 py-6" style={{ animation: 'fadeInUp 0.4s ease-out' }}>

                        {/* Hero card */}
                        <div
                            className="rounded-2xl p-6 mb-6"
                            style={{
                                background: 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 60%, #1A6060 100%)',
                                position: 'relative',
                                overflow: 'hidden',
                            }}
                        >
                            <div style={{ position: 'absolute', top: -40, right: -40, width: 200, height: 200, borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.04)' }} />
                            <div style={{ position: 'absolute', bottom: -20, right: 80, width: 120, height: 120, borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.03)' }} />

                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 relative">
                                <div className="flex items-start gap-4">
                                    <div
                                        className="w-12 h-12 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
                                        style={{ backgroundColor: levelColor, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}
                                    >
                                        {cls.level}
                                    </div>
                                    <div>
                                        <h1 className="text-2xl text-white mb-1" style={{ fontFamily: 'var(--font-display)' }}>
                                            {cls.name}
                                        </h1>
                                        {cls.topic ? (
                                            <p className="text-sm" style={{ color: 'rgba(255,255,255,0.65)' }}>
                                                Current topic: <span style={{ color: 'var(--color-brand-accent-light)' }}>{cls.topic}</span>
                                            </p>
                                        ) : (
                                            <button
                                                onClick={() => setShowEditModal(true)}
                                                className="text-sm transition-colors"
                                                style={{ color: 'rgba(255,255,255,0.4)' }}
                                                onMouseEnter={e => (e.currentTarget.style.color = 'var(--color-brand-accent-light)')}
                                                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.4)')}
                                            >
                                                + Set current topic
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Stats */}
                                <div className="flex items-center gap-4 sm:gap-6">
                                    <div className="text-center">
                                        <p className="text-2xl font-bold text-white">{studentCount}</p>
                                        <p className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>Students</p>
                                    </div>
                                    <div style={{ width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.15)' }} />
                                    <div className="text-center">
                                        <p className="text-2xl font-bold text-white">0</p>
                                        <p className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>Oral Exams</p>
                                    </div>
                                    <div style={{ width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.15)' }} />
                                    <div className="text-center">
                                        <p className="text-xs font-medium text-white">
                                            {new Date(cls.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                        </p>
                                        <p className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>Created</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Tabs */}
                        <div className="flex items-center gap-0 mb-6 border-b overflow-x-auto" style={{ borderColor: T.tabBorder }}>
                            {tabs.map(tab => (
                                <button
                                    key={tab.key}
                                    onClick={() => setActiveTab(tab.key)}
                                    className="px-4 py-3 text-sm font-medium transition-all duration-200"
                                    style={{
                                        color: activeTab === tab.key ? T.tabActiveText : T.textMuted,
                                        borderBottom: activeTab === tab.key ? `2px solid ${T.tabActiveBorder}` : '2px solid transparent',
                                        marginBottom: '-1px',
                                    }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Tab content */}
                        <div key={activeTab} style={{ animation: 'fadeIn 0.2s ease-out' }}>

                            {/* Overview */}
                            {activeTab === 'overview' && (
                                <>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="md:col-span-2 rounded-2xl p-6 border" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                        <h3 className="text-sm font-semibold mb-3" style={{ color: T.textPrimary }}>Description</h3>
                                        {cls.description ? (
                                            <p className="text-sm leading-relaxed" style={{ color: T.textMuted }}>{cls.description}</p>
                                        ) : (
                                            <div className="flex flex-col items-start gap-3">
                                                <p className="text-sm" style={{ color: T.textMuted, fontStyle: 'italic' }}>No description yet.</p>
                                                <button
                                                    onClick={() => setShowEditModal(true)}
                                                    className="text-xs font-semibold flex items-center gap-1"
                                                    style={{ color: T.textAccent }}
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                        <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                                                    </svg>
                                                    Add description
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="rounded-2xl p-6 border" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                        <h3 className="text-sm font-semibold mb-4" style={{ color: T.textPrimary }}>Details</h3>
                                        <div className="space-y-3">
                                            <div>
                                                <p className="text-xs mb-1" style={{ color: T.textMuted }}>Level</p>
                                                <span
                                                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold text-white"
                                                    style={{ backgroundColor: levelColor }}
                                                >
                                                    {cls.level}
                                                </span>
                                            </div>
                                            {cls.topic && (
                                                <div>
                                                    <p className="text-xs mb-1" style={{ color: T.textMuted }}>Current Topic</p>
                                                    <p className="text-sm font-medium" style={{ color: T.textAccent }}>{cls.topic}</p>
                                                </div>
                                            )}
                                            <div>
                                                <p className="text-xs mb-1" style={{ color: T.textMuted }}>Created</p>
                                                <p className="text-sm" style={{ color: T.textPrimary }}>
                                                    {new Date(cls.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-xs mb-1" style={{ color: T.textMuted }}>Last Updated</p>
                                                <p className="text-sm" style={{ color: T.textPrimary }}>
                                                    {new Date(cls.updated_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                                </p>
                                            </div>
                                            {cls.start_date && (
                                                <div>
                                                    <p className="text-xs mb-1" style={{ color: T.textMuted }}>Start Date</p>
                                                    <p className="text-sm" style={{ color: T.textPrimary }}>
                                                        {new Date(cls.start_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                                    </p>
                                                </div>
                                            )}
                                            {cls.end_date && (
                                                <div>
                                                    <p className="text-xs mb-1" style={{ color: T.textMuted }}>Scheduled End</p>
                                                    <p className="text-sm" style={{ color: T.textPrimary }}>
                                                        {new Date(cls.end_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Class Lifecycle */}
                                {cls.ended_at ? (
                                    <div className="mt-4 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4" style={{ backgroundColor: isDark ? '#2A1F10' : '#FEF9EC', border: `1px solid ${isDark ? '#4A3010' : '#FDE68A'}` }}>
                                        <div className="flex items-center gap-3 flex-1">
                                            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: isDark ? '#3D2910' : '#FEF3C7' }}>
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                                                </svg>
                                            </div>
                                            <div>
                                                <p className="text-sm font-bold" style={{ color: isDark ? '#FDE68A' : '#92400E' }}>This class has ended</p>
                                                <p className="text-xs mt-0.5" style={{ color: isDark ? '#CA8A04' : '#B45309' }}>
                                                    Ended on {new Date(cls.ended_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            onClick={handleReactivateClass}
                                            disabled={endingClass}
                                            className="flex-shrink-0 px-4 py-2 rounded-xl text-sm font-bold border transition-all"
                                            style={{ borderColor: isDark ? '#CA8A04' : '#F59E0B', color: isDark ? '#FDE68A' : '#92400E', backgroundColor: isDark ? 'rgba(202,138,4,0.12)' : 'rgba(245,158,11,0.08)', opacity: endingClass ? 0.5 : 1 }}
                                        >
                                            {endingClass ? 'Reactivating…' : 'Reactivate class'}
                                        </button>
                                    </div>
                                ) : (
                                    <div className="mt-4 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4" style={{ backgroundColor: isDark ? '#1A0F0F' : '#FFF8F8', border: `1px solid ${isDark ? '#3D1515' : '#FECACA'}` }}>
                                        <div className="flex items-center gap-3 flex-1">
                                            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: isDark ? '#2A1010' : '#FEE2E2' }}>
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                                                    <line x1="9" y1="15" x2="15" y2="15" />
                                                </svg>
                                            </div>
                                            <div>
                                                <p className="text-sm font-bold" style={{ color: isDark ? '#FCA5A5' : '#991B1B' }}>End this class</p>
                                                <p className="text-xs mt-0.5" style={{ color: isDark ? '#F87171' : '#B91C1C', opacity: 0.75 }}>
                                                    Marks the class as finished. Students and data are preserved.
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            onClick={handleEndClass}
                                            disabled={endingClass}
                                            className="flex-shrink-0 px-4 py-2 rounded-xl text-sm font-bold border transition-all"
                                            style={{ borderColor: '#EF4444', color: '#EF4444', backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : 'rgba(239,68,68,0.06)', opacity: endingClass ? 0.5 : 1 }}
                                            onMouseEnter={e => { e.currentTarget.style.backgroundColor = isDark ? 'rgba(239,68,68,0.18)' : 'rgba(239,68,68,0.12)' }}
                                            onMouseLeave={e => { e.currentTarget.style.backgroundColor = isDark ? 'rgba(239,68,68,0.1)' : 'rgba(239,68,68,0.06)' }}
                                        >
                                            {endingClass ? 'Ending…' : 'End class'}
                                        </button>
                                    </div>
                                )}

                                {/* Past Presentations */}
                                {pastPresentations.length > 0 && (
                                    <div className="mt-4">
                                        <div className="flex items-center gap-2 mb-3">
                                            <h3 className="text-sm font-semibold" style={{ color: T.textPrimary }}>Past Presentations</h3>
                                            <span
                                                className="text-xs px-2 py-0.5 rounded-full font-semibold"
                                                style={{ backgroundColor: isDark ? '#252538' : '#EAF0EC', color: isDark ? '#A78BFA' : '#3A6B4A' }}
                                            >
                                                {pastPresentations.length}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                            {pastPresentations.map(p => {
                                                const slides = (p.content?.slides as unknown[]) ?? []
                                                const date = new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                                return (
                                                    <div
                                                        key={p.id}
                                                        className="rounded-2xl p-4 border relative group"
                                                        style={{ backgroundColor: T.cardBg, borderColor: T.cardBorder }}
                                                    >
                                                        <div className="flex items-start justify-between gap-2 mb-2">
                                                            <p className="text-sm font-semibold leading-snug" style={{ color: T.textPrimary }}>{p.topic}</p>
                                                            <span
                                                                className="text-xs px-2 py-0.5 rounded-full shrink-0 font-semibold"
                                                                style={{ backgroundColor: isDark ? '#1A1A2E' : '#EAF0EC', color: T.textMuted }}
                                                            >
                                                                {slides.length} slides
                                                            </span>
                                                        </div>
                                                        <p className="text-xs mb-3" style={{ color: T.textMuted }}>{date}</p>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                onClick={() => { setViewingPresentation(p); setViewSlideIndex(0) }}
                                                                className="text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                                                                style={{ backgroundColor: isDark ? '#252538' : '#EAF0EC', color: isDark ? '#A78BFA' : '#3A6B4A' }}
                                                                onMouseEnter={e => { e.currentTarget.style.opacity = '0.8' }}
                                                                onMouseLeave={e => { e.currentTarget.style.opacity = '1' }}
                                                            >
                                                                View slides
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteResource(p.id)}
                                                                disabled={deletingResourceId === p.id}
                                                                className="text-xs font-semibold px-3 py-1.5 rounded-lg transition opacity-0 group-hover:opacity-100 disabled:opacity-50"
                                                                style={{ backgroundColor: isDark ? '#2D1111' : '#FEE2E2', color: '#DC2626' }}
                                                                onMouseEnter={e => { e.currentTarget.style.opacity = '0.8' }}
                                                                onMouseLeave={e => { e.currentTarget.style.opacity = '1' }}
                                                            >
                                                                {deletingResourceId === p.id ? '…' : 'Delete'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )}
                                </>
                            )}

                            {/* Students */}
                            {activeTab === 'students' && (
                                <div className="rounded-2xl border" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                    <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: T.studentRowBorder }}>
                                        <div>
                                            <h3 className="text-sm font-semibold" style={{ color: T.textPrimary }}>Students</h3>
                                            <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{studentCount} enrolled</p>
                                        </div>
                                        <button
                                            onClick={() => { setEditingStudent(null); setShowStudentModal(true) }}
                                            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl text-sm font-semibold transition-all"
                                            style={{
                                                background: T.primaryGrad,
                                                color: 'white',
                                            }}
                                            onMouseEnter={e => (e.currentTarget.style.opacity = '0.88')}
                                            onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
                                        >
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                                            </svg>
                                            Add Student
                                        </button>
                                    </div>

                                    {studentCount === 0 ? (
                                        <div className="py-16 text-center">
                                            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: T.emptyIconBg }}>
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted }}>
                                                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                                                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                                                </svg>
                                            </div>
                                            <p className="text-sm font-medium" style={{ color: T.textPrimary }}>No students yet</p>
                                            <p className="text-xs mt-1" style={{ color: T.textMuted }}>Add your first student to get started</p>
                                        </div>
                                    ) : (
                                        <ul>
                                            {students.map((student, i) => {
                                                const sInitials = `${student.first_name[0]}${student.last_name[0]}`.toUpperCase()
                                                const colors = ['#6B8F71', '#4A7C59', '#D4943A', '#145454', '#0C2F2F', '#6B5E54']
                                                const color = colors[i % colors.length]
                                                const isRemoving = removingStudentId === student.id
                                                return (
                                                    <li
                                                        key={student.id}
                                                        className="flex items-center gap-3 px-6 py-3 border-b last:border-b-0 group"
                                                        style={{ borderColor: T.studentRowBorder }}
                                                    >
                                                        <div
                                                            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0"
                                                            style={{ backgroundColor: color }}
                                                        >
                                                            {sInitials}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-sm font-medium truncate" style={{ color: T.textPrimary }}>
                                                                {student.first_name} {student.last_name}
                                                            </p>
                                                            {student.email && (
                                                                <p className="text-xs truncate" style={{ color: T.textMuted }}>{student.email}</p>
                                                            )}
                                                        </div>

                                                        {/* Actions */}
                                                        {isRemoving ? (
                                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                                <span className="text-xs" style={{ color: T.textMuted }}>Remove?</span>
                                                                <button
                                                                    onClick={async () => {
                                                                        const token = await getToken()
                                                                        if (!token) return
                                                                        try {
                                                                            await api.students.delete(token, student.id)
                                                                            setStudents(prev => prev.filter(s => s.id !== student.id))
                                                                        } catch { /* ignore */ }
                                                                        setRemovingStudentId(null)
                                                                    }}
                                                                    className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                                                                    style={{ backgroundColor: '#FEF2F2', color: '#991B1B' }}
                                                                >
                                                                    Yes
                                                                </button>
                                                                <button
                                                                    onClick={() => setRemovingStudentId(null)}
                                                                    className="text-xs px-2.5 py-1 rounded-lg border"
                                                                    style={{ borderColor: T.cardBorder, color: T.textMuted }}
                                                                >
                                                                    No
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                                                                {/* Edit */}
                                                                <button
                                                                    onClick={() => { setEditingStudent(student); setShowStudentModal(true) }}
                                                                    className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors"
                                                                    style={{ color: T.textMuted }}
                                                                    onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.studentEditHoverBg)}
                                                                    onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                                                                    title="Edit student"
                                                                >
                                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                                                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                                                    </svg>
                                                                </button>
                                                                {/* Remove */}
                                                                <button
                                                                    onClick={() => setRemovingStudentId(student.id)}
                                                                    className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors"
                                                                    style={{ color: T.textMuted }}
                                                                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#FEF2F2'; e.currentTarget.style.color = '#991B1B' }}
                                                                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                                                                    title="Remove student"
                                                                >
                                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                        <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                                        <path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                                                    </svg>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </li>
                                                )
                                            })}
                                        </ul>
                                    )}
                                </div>
                            )}

                            {/* AI Tools */}
                            {activeTab === 'ai-tools' && (
                                <div>
                                    {activeTool === 'presentation' ? (
                                        <div className="max-w-lg mx-auto">
                                            <PresentationWorkflow
                                                classId={id ?? ''}
                                                defaultTopic={cls?.topic ?? ''}
                                                defaultLevel={cls?.level ?? 'B1'}
                                                onClose={() => { setActiveTool(null); setPresentationsLoaded(false) }}
                                            />
                                        </div>
                                    ) : (
                                        <>
                                            <p className="text-sm mb-5" style={{ color: T.textMuted }}>
                                                AI tools are context-aware — they use your class level, topic, and student data to generate better content.
                                            </p>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                                                {[
                                                    {
                                                        label: 'Presentation Generator',
                                                        description: 'AI builds a structured slide deck for your class topic.',
                                                        badge: 'AI',
                                                        badgeColor: 'var(--color-brand-accent)',
                                                        active: true,
                                                        icon: (
                                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <rect x="2" y="3" width="20" height="14" rx="2" />
                                                                <line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
                                                            </svg>
                                                        ),
                                                    },
                                                    {
                                                        label: 'Live Transcription',
                                                        description: 'Record class audio — Azure transcribes with speaker labels in real-time.',
                                                        badge: 'Azure Speech',
                                                        badgeColor: '#0078D4',
                                                        active: false,
                                                        icon: (
                                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                                                                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                                                                <line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
                                                            </svg>
                                                        ),
                                                    },
                                                ].map(tool => tool.active ? (
                                                    <button
                                                        key={tool.label}
                                                        onClick={() => setActiveTool('presentation')}
                                                        className="rounded-2xl p-5 border relative text-left transition hover:shadow-md hover:-translate-y-0.5"
                                                        style={{ backgroundColor: T.toolCardBg, borderColor: T.toolCardBorder }}
                                                    >
                                                        <span
                                                            className="absolute top-4 right-4 text-white font-semibold px-2 py-0.5 rounded-full"
                                                            style={{ backgroundColor: tool.badgeColor, fontSize: '0.65rem' }}
                                                        >
                                                            {tool.badge}
                                                        </span>
                                                        <div
                                                            className="w-10 h-10 rounded-xl flex items-center justify-center mb-4 text-white"
                                                            style={{ backgroundColor: T.toolIconBg }}
                                                        >
                                                            {tool.icon}
                                                        </div>
                                                        <h4 className="text-sm font-semibold mb-1" style={{ color: T.textPrimary }}>{tool.label}</h4>
                                                        <p className="text-xs leading-relaxed mb-4" style={{ color: T.textMuted }}>{tool.description}</p>
                                                        <span className="text-xs font-medium" style={{ color: T.textAccent }}>Open →</span>
                                                    </button>
                                                ) : (
                                                    <div
                                                        key={tool.label}
                                                        className="rounded-2xl p-5 border relative"
                                                        style={{ backgroundColor: T.toolCardBg, borderColor: T.toolCardBorder }}
                                                    >
                                                        <span
                                                            className="absolute top-4 right-4 text-white font-semibold px-2 py-0.5 rounded-full"
                                                            style={{ backgroundColor: tool.badgeColor, fontSize: '0.65rem' }}
                                                        >
                                                            {tool.badge}
                                                        </span>
                                                        <div
                                                            className="w-10 h-10 rounded-xl flex items-center justify-center mb-4 text-white"
                                                            style={{ backgroundColor: T.toolIconBg }}
                                                        >
                                                            {tool.icon}
                                                        </div>
                                                        <h4 className="text-sm font-semibold mb-1" style={{ color: T.textPrimary }}>{tool.label}</h4>
                                                        <p className="text-xs leading-relaxed mb-4" style={{ color: T.textMuted }}>{tool.description}</p>
                                                        <span className="text-xs font-medium" style={{ color: T.textMuted }}>Coming soon</span>
                                                    </div>
                                                ))}
                                            </div>

                                        </>
                                    )}
                                </div>
                            )}

                            {/* Oral Exams */}
                            {activeTab === 'oral-exams' && cls && (
                                <OralExamsTab classId={cls.id} isDark={isDark} />
                            )}
                        </div>
                    </div>
                </main>
            </div>

            {viewingPresentation && (
                <RevealPresentation
                    presentation={{
                        title: (viewingPresentation.content?.title as string) ?? viewingPresentation.topic,
                        slides: (viewingPresentation.content?.slides as any[]) ?? [],
                    }}
                    palette={PRESET_PALETTES[0]}
                    onClose={() => setViewingPresentation(null)}
                />
            )}
        </>
    )
}

export default ClassDetail
