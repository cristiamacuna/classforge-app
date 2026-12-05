import { useState } from 'react'
import { useAuth } from '@clerk/react'
import { useTheme } from '../contexts/ThemeContext'
import { feedbackApi } from '../lib/api'

export function FeedbackWidget() {
  const { getToken } = useAuth()
  const { isDark } = useTheme()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [category, setCategory] = useState('general')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  const T = {
    bg: isDark ? '#1e1a18' : '#ffffff',
    border: isDark ? '#3a3330' : '#e5ddd4',
    text: isDark ? '#f0e8e0' : '#1a1412',
    textMuted: isDark ? '#9c8e82' : '#6b5e54',
    inputBg: isDark ? '#2a2420' : '#faf6f1',
    accent: isDark ? '#a78bfa' : '#3a6b4a',
    btnBg: isDark ? '#3b2f6e' : '#3a6b4a',
  }

  async function submit() {
    if (!message.trim()) return
    setStatus('sending')
    try {
      const token = await getToken()
      if (!token) throw new Error('no token')
      await feedbackApi.submit(token, { message: message.trim(), category })
      setStatus('sent')
      setMessage('')
      setTimeout(() => { setOpen(false); setStatus('idle') }, 1800)
    } catch {
      setStatus('error')
    }
  }

  return (
    <>
      {/* Floating trigger button */}
      <button
        onClick={() => setOpen(v => !v)}
        title="Send feedback"
        className="fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full shadow-lg flex items-center justify-center transition hover:opacity-90"
        style={{ background: T.btnBg, color: '#fff' }}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-4 4v-4z" />
        </svg>
      </button>

      {/* Panel */}
      {open && (
        <div
          className="fixed bottom-20 right-6 z-40 w-80 rounded-xl shadow-xl border p-4 flex flex-col gap-3"
          style={{ background: T.bg, borderColor: T.border }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm" style={{ color: T.text }}>Send Feedback</span>
            <button onClick={() => setOpen(false)} style={{ color: T.textMuted }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className="text-sm rounded-lg border px-3 py-1.5 outline-none"
            style={{ background: T.inputBg, borderColor: T.border, color: T.text }}
          >
            <option value="general">General</option>
            <option value="bug">Bug Report</option>
            <option value="feature">Feature Request</option>
            <option value="other">Other</option>
          </select>

          <textarea
            rows={4}
            placeholder="What's on your mind?"
            value={message}
            onChange={e => setMessage(e.target.value)}
            className="text-sm rounded-lg border px-3 py-2 resize-none outline-none"
            style={{ background: T.inputBg, borderColor: T.border, color: T.text }}
          />

          {status === 'sent' && (
            <p className="text-xs text-center" style={{ color: T.accent }}>Thanks for your feedback!</p>
          )}
          {status === 'error' && (
            <p className="text-xs text-center text-red-500">Failed to send. Try again.</p>
          )}

          <button
            onClick={submit}
            disabled={status === 'sending' || !message.trim()}
            className="text-sm font-semibold py-2 rounded-lg transition disabled:opacity-50"
            style={{ background: T.btnBg, color: '#fff' }}
          >
            {status === 'sending' ? 'Sending…' : 'Send'}
          </button>
        </div>
      )}
    </>
  )
}
