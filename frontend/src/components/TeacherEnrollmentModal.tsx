import { useState, useRef, useEffect, useCallback } from 'react'
import { useAuth } from '@clerk/react'
import { api } from '../lib/api'

const PASSAGE = `Welcome to today's oral exam. I'll be evaluating your speaking ability, your vocabulary, and how fluently you express your ideas. Please take your time when answering — there are no right or wrong responses. What matters most is how you communicate, not just what you say. If you don't understand a question, feel free to ask me to repeat it or rephrase it. Try to speak in complete sentences and give as much detail as you can. Let's begin whenever you feel ready.`

type RecState = 'idle' | 'recording' | 'recorded' | 'uploading' | 'done' | 'error'

interface Props {
  isDark: boolean
  onClose: () => void
  onEnrolled?: () => void
}

export default function TeacherEnrollmentModal({ isDark, onClose, onEnrolled }: Props) {
  const { getToken } = useAuth()

  const T = {
    modalBg:      isDark ? '#1A1A2E' : '#FFFFFF',
    border:       isDark ? '#2D2D42' : '#E5DDD4',
    textPrimary:  isDark ? '#E8E6F0' : '#1A1714',
    textMuted:    isDark ? '#9B99B0' : '#6B7280',
    textAccent:   isDark ? '#A78BFA' : '#3A6B4A',
    passageBg:    isDark ? '#252538' : '#F7F5F1',
    inputBg:      isDark ? '#252538' : '#F7F5F1',
  }

  const [enrolled, setEnrolled]   = useState(false)
  const [recState, setRecState]   = useState<RecState>('idle')
  const [error, setError]         = useState('')
  const [seconds, setSeconds]     = useState(0)
  const mediaRef                  = useRef<MediaRecorder | null>(null)
  const chunksRef                 = useRef<Blob[]>([])
  const blobRef                   = useRef<Blob | null>(null)
  const timerRef                  = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    getToken().then(token => {
      if (!token) return
      api.enrollment.status(token).then(s => setEnrolled(s.enrolled)).catch(() => {})
    })
  }, [getToken])

  const startRecording = useCallback(async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      mr.onstop = () => {
        blobRef.current = new Blob(chunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach(t => t.stop())
        setRecState('recorded')
      }
      mr.start(250)
      mediaRef.current = mr
      setRecState('recording')
      setSeconds(0)
      timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000)
    } catch {
      setError('Microphone access denied. Please allow microphone access and try again.')
      setRecState('error')
    }
  }, [])

  const stopRecording = useCallback(() => {
    mediaRef.current?.stop()
    if (timerRef.current) clearInterval(timerRef.current)
  }, [])

  const upload = useCallback(async () => {
    if (!blobRef.current) return
    setRecState('uploading')
    try {
      const token = await getToken()
      if (!token) throw new Error('Not authenticated')
      const file = new File([blobRef.current], 'enrollment.webm', { type: 'audio/webm' })
      await api.enrollment.enroll(token, file)
      setEnrolled(true)
      setRecState('done')
      onEnrolled?.()
    } catch {
      setError('Upload failed. Please try again.')
      setRecState('error')
    }
  }, [getToken, onEnrolled])

  const handleDelete = useCallback(async () => {
    try {
      const token = await getToken()
      if (!token) return
      await api.enrollment.delete(token)
      setEnrolled(false)
      setRecState('idle')
      onEnrolled?.()
    } catch {
      setError('Failed to remove enrollment.')
    }
  }, [getToken, onEnrolled])

  const reset = () => {
    setRecState('idle')
    setSeconds(0)
    blobRef.current = null
    setError('')
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50 p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border shadow-2xl"
        style={{ backgroundColor: T.modalBg, borderColor: T.border }}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b" style={{ borderColor: T.border }}>
          <div>
            <h2
              className="text-base font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: T.textPrimary }}
            >
              Voice Enrollment
            </h2>
            <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>
              Your voice is used to automatically identify and exclude you from student scores
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors flex-shrink-0"
            style={{ color: T.textMuted }}
            onMouseEnter={e => (e.currentTarget.style.color = T.textPrimary)}
            onMouseLeave={e => (e.currentTarget.style.color = T.textMuted)}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {/* Status indicator */}
          <div className="flex items-center gap-2">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: enrolled ? '#10B981' : '#9CA3AF' }}
            />
            <span className="text-sm font-medium" style={{ color: enrolled ? '#10B981' : T.textMuted }}>
              {enrolled ? 'Voice enrolled' : 'Not enrolled'}
            </span>
            {enrolled && (
              <button
                onClick={handleDelete}
                className="ml-auto text-xs transition-colors"
                style={{ color: '#EF4444' }}
                onMouseEnter={e => (e.currentTarget.style.opacity = '0.7')}
                onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
              >
                Remove enrollment
              </button>
            )}
          </div>

          {/* Passage */}
          <div className="rounded-xl px-4 py-3.5 border" style={{ backgroundColor: T.passageBg, borderColor: T.border }}>
            <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: T.textMuted }}>
              Read this passage aloud
            </p>
            <p className="text-sm leading-relaxed" style={{ color: T.textPrimary }}>{PASSAGE}</p>
          </div>

          {/* Recording controls */}
          {(recState === 'idle' || recState === 'error') && (
            <button
              onClick={startRecording}
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-white transition-opacity"
              style={{ background: 'linear-gradient(135deg, #0C2F2F 0%, #145454 100%)' }}
              onMouseEnter={e => (e.currentTarget.style.opacity = '0.9')}
              onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
            >
              {enrolled ? 'Re-enroll Voice' : 'Start Recording'}
            </button>
          )}

          {recState === 'recording' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 px-1">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                <span className="text-sm" style={{ color: T.textPrimary }}>Recording… {seconds}s</span>
                <span className="ml-auto text-xs" style={{ color: T.textMuted }}>aim for ~30s</span>
              </div>
              <button
                onClick={stopRecording}
                className="w-full py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors"
              >
                Stop Recording
              </button>
            </div>
          )}

          {recState === 'recorded' && (
            <div className="flex gap-2.5">
              <button
                onClick={reset}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-colors"
                style={{ borderColor: T.border, color: T.textMuted }}
                onMouseEnter={e => (e.currentTarget.style.color = T.textPrimary)}
                onMouseLeave={e => (e.currentTarget.style.color = T.textMuted)}
              >
                Re-record
              </button>
              <button
                onClick={upload}
                className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-opacity"
                style={{ background: 'linear-gradient(135deg, #0C2F2F 0%, #145454 100%)' }}
                onMouseEnter={e => (e.currentTarget.style.opacity = '0.9')}
                onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
              >
                Save ({seconds}s)
              </button>
            </div>
          )}

          {recState === 'uploading' && (
            <div
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-center flex items-center justify-center gap-2"
              style={{ backgroundColor: isDark ? '#252538' : '#F0F0F0', color: T.textMuted }}
            >
              <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              Saving…
            </div>
          )}

          {recState === 'done' && (
            <div
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-center"
              style={{ backgroundColor: isDark ? '#0D2A1F' : '#D1FAE5', color: '#065F46', border: `1px solid ${isDark ? '#10B981' : '#6EE7B7'}` }}
            >
              Enrollment saved successfully
            </div>
          )}

          {error && <p className="text-xs" style={{ color: '#EF4444' }}>{error}</p>}
        </div>

        <div className="px-6 pb-5">
          <button
            onClick={onClose}
            className="w-full py-2 text-sm transition-colors"
            style={{ color: T.textMuted }}
            onMouseEnter={e => (e.currentTarget.style.color = T.textPrimary)}
            onMouseLeave={e => (e.currentTarget.style.color = T.textMuted)}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
