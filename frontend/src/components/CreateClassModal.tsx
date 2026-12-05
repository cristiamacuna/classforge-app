import { useState } from 'react'
import { useAuth } from '@clerk/react'
import { api } from '../lib/api'
import type { Class, CreateClassData } from '../lib/api'
import { useTheme } from '../contexts/ThemeContext'

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

interface Props {
    onClose: () => void
    onCreated: (cls: Class) => void
}

export default function CreateClassModal({ onClose, onCreated }: Props) {
    const [name, setName] = useState('')
    const [level, setLevel] = useState('')
    const [topic, setTopic] = useState('')
    const [description, setDescription] = useState('')
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const { getToken } = useAuth()
    const { isDark } = useTheme()

    const T = {
        modalBg:        isDark ? '#1A1A2E' : 'var(--color-brand-cream)',
        headerBorder:   isDark ? '#2D2D42' : '#E5DDD4',
        text:           isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        muted:          isDark ? '#9B99B0' : 'var(--color-brand-muted)',
        inputBg:        isDark ? '#252538' : 'white',
        inputBorder:    isDark ? '#3D3D58' : '#E5DDD4',
        inputBorderF:   isDark ? '#7B6EE8' : 'var(--color-brand-accent)',
        inputShadowF:   isDark ? '0 0 0 3px rgba(107,93,231,0.18)' : '0 0 0 3px rgba(212,148,58,0.12)',
        levelUnselBg:   isDark ? '#252538' : 'white',
        levelUnselBdr:  isDark ? '#3D3D58' : '#E5DDD4',
        levelUnselText: isDark ? '#E8E6F0' : 'var(--color-brand-text)',
        cancelBg:       isDark ? '#252538' : 'white',
        cancelBgHover:  isDark ? '#2D2D42' : '#F0EAE4',
        cancelBorder:   isDark ? '#3D3D58' : '#E5DDD4',
        closeBtnHover:  isDark ? '#2D2D42' : '#E5DDD4',
        shadow:         isDark ? '0 24px 64px rgba(0,0,0,0.6)' : '0 24px 64px rgba(12,47,47,0.18)',
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!name.trim() || !level) return

        setError('')
        setLoading(true)
        try {
            const token = await getToken()
            if (!token) throw new Error('Not authenticated')

            const data: CreateClassData = {
                name: name.trim(),
                level,
                ...(topic.trim() && { topic: topic.trim() }),
                ...(description.trim() && { description: description.trim() }),
                ...(startDate && { start_date: startDate }),
                ...(endDate && { end_date: endDate }),
            }

            const created = await api.classes.create(token, data)
            onCreated(created)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create class')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(12, 47, 47, 0.5)', backdropFilter: 'blur(4px)' }}
            onClick={e => { if (e.target === e.currentTarget) onClose() }}
        >
            <div
                className="w-full max-w-md rounded-2xl"
                style={{ backgroundColor: T.modalBg, boxShadow: T.shadow, animation: 'fadeInUp 0.2s ease-out' }}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b" style={{ borderColor: T.headerBorder }}>
                    <div>
                        <h2 className="text-xl font-bold" style={{ color: T.text }}>
                            New Class
                        </h2>
                        <p className="text-sm mt-0.5" style={{ color: T.muted }}>
                            Set up a new English class
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
                        style={{ color: T.muted }}
                        onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.closeBtnHover)}
                        onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
                    {error && (
                        <div className="p-3 rounded-xl text-sm" style={{ backgroundColor: isDark ? '#3D1515' : '#FEE2E2', color: isDark ? '#FCA5A5' : '#991B1B' }}>
                            {error}
                        </div>
                    )}

                    {/* Name */}
                    <div>
                        <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                            Class Name <span style={{ color: '#E05A2B' }}>*</span>
                        </label>
                        <input
                            type="text"
                            placeholder="e.g. Advanced Conversation — Morning"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            autoFocus
                            className="w-full py-2.5 px-4 rounded-xl border text-sm outline-none transition-all duration-200"
                            style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.text }}
                            onFocus={e => { e.target.style.borderColor = T.inputBorderF; e.target.style.boxShadow = T.inputShadowF }}
                            onBlur={e => { e.target.style.borderColor = T.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>

                    {/* Level */}
                    <div>
                        <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                            Level <span style={{ color: '#E05A2B' }}>*</span>
                        </label>
                        <div className="grid grid-cols-6 gap-2">
                            {LEVELS.map(l => (
                                <button
                                    key={l}
                                    type="button"
                                    onClick={() => setLevel(l)}
                                    className="py-2 rounded-xl text-sm font-semibold border transition-all duration-200"
                                    style={{
                                        borderColor: level === l ? 'var(--color-brand-teal)' : T.levelUnselBdr,
                                        backgroundColor: level === l ? 'var(--color-brand-teal)' : T.levelUnselBg,
                                        color: level === l ? 'white' : T.levelUnselText,
                                    }}
                                >
                                    {l}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Topic */}
                    <div>
                        <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                            Current Topic <span className="font-normal" style={{ color: T.muted }}>(optional)</span>
                        </label>
                        <input
                            type="text"
                            placeholder="e.g. Present Perfect vs Past Simple"
                            value={topic}
                            onChange={e => setTopic(e.target.value)}
                            className="w-full py-2.5 px-4 rounded-xl border text-sm outline-none transition-all duration-200"
                            style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.text }}
                            onFocus={e => { e.target.style.borderColor = T.inputBorderF; e.target.style.boxShadow = T.inputShadowF }}
                            onBlur={e => { e.target.style.borderColor = T.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>

                    {/* Description */}
                    <div>
                        <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                            Description <span className="font-normal" style={{ color: T.muted }}>(optional)</span>
                        </label>
                        <textarea
                            placeholder="Any notes about this class..."
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            rows={2}
                            className="w-full py-2.5 px-4 rounded-xl border text-sm outline-none transition-all duration-200 resize-none"
                            style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.text }}
                            onFocus={e => { e.target.style.borderColor = T.inputBorderF; e.target.style.boxShadow = T.inputShadowF }}
                            onBlur={e => { e.target.style.borderColor = T.inputBorder; e.target.style.boxShadow = 'none' }}
                        />
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                                Start Date <span className="font-normal text-xs" style={{ color: T.muted }}>(optional)</span>
                            </label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={e => setStartDate(e.target.value)}
                                className="w-full py-2.5 px-3 rounded-xl border text-sm outline-none transition-all duration-200"
                                style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.text }}
                                onFocus={e => { e.target.style.borderColor = T.inputBorderF; e.target.style.boxShadow = T.inputShadowF }}
                                onBlur={e => { e.target.style.borderColor = T.inputBorder; e.target.style.boxShadow = 'none' }}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-semibold mb-1.5" style={{ color: T.text }}>
                                End Date <span className="font-normal text-xs" style={{ color: T.muted }}>(optional)</span>
                            </label>
                            <input
                                type="date"
                                value={endDate}
                                onChange={e => setEndDate(e.target.value)}
                                className="w-full py-2.5 px-3 rounded-xl border text-sm outline-none transition-all duration-200"
                                style={{ borderColor: T.inputBorder, backgroundColor: T.inputBg, color: T.text }}
                                onFocus={e => { e.target.style.borderColor = T.inputBorderF; e.target.style.boxShadow = T.inputShadowF }}
                                onBlur={e => { e.target.style.borderColor = T.inputBorder; e.target.style.boxShadow = 'none' }}
                            />
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-3 pt-1">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all duration-200"
                            style={{ borderColor: T.cancelBorder, color: T.text, backgroundColor: T.cancelBg }}
                            onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.cancelBgHover)}
                            onMouseLeave={e => (e.currentTarget.style.backgroundColor = T.cancelBg)}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading || !name.trim() || !level}
                            className="flex-1 py-2.5 px-4 rounded-xl text-white text-sm font-semibold transition-all duration-200 hover:shadow-md hover:-translate-y-px active:translate-y-0 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
                            style={{ background: isDark ? 'linear-gradient(135deg, #6B5DE7, #4A3FBF)' : 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)' }}
                        >
                            {loading ? 'Creating...' : 'Create Class'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
