import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import ReactMarkdown from 'react-markdown'
import { useAuth } from '@clerk/react'
import { useTheme } from '../contexts/ThemeContext'
import { whatsNewApi, type WhatsNewRelease } from '../lib/api'

const STORAGE_KEY_PREFIX = 'classforge_whats_new_dismissed_'

export function WhatsNew() {
  const [release, setRelease] = useState<WhatsNewRelease | null>(null)
  const [visible, setVisible] = useState(false)
  const { isDark } = useTheme()
  const { getToken } = useAuth()

  useEffect(() => {
    async function fetchRelease() {
      try {
        const token = await getToken()
        if (!token) return
        const data = await whatsNewApi.getLatest(token)
        if (!data) return // 204 — no release published yet
        const storageKey = `${STORAGE_KEY_PREFIX}${data.version}`
        if (!localStorage.getItem(storageKey)) {
          setRelease(data)
          setVisible(true)
        }
      } catch {
        // No release published or network error — silently skip
      }
    }
    fetchRelease()
  }, [getToken])

  const dismiss = () => {
    if (release) {
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${release.version}`, '1')
    }
    setVisible(false)
  }

  if (!visible || !release || typeof document === 'undefined') return null

  const bg     = isDark ? '#1A1A2E' : '#FFFFFF'
  const border  = isDark ? '#2D2D4A' : '#E5E7EB'
  const text   = isDark ? '#F1F5F9' : '#0F172A'
  const muted  = isDark ? '#94A3B8' : '#6B7280'

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(2px)' }}
      onClick={dismiss}
    >
      <div
        className="relative w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: bg, border: `1px solid ${border}` }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest mb-1" style={{ color: muted }}>
                What's new
              </p>
              <h2 className="text-xl font-bold" style={{ color: text }}>
                Latest updates to ClassForge
              </h2>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="text-2xl leading-none mt-1 transition-opacity hover:opacity-60"
              style={{ color: muted }}
            >
              ×
            </button>
          </div>
        </div>

        {/* Markdown content */}
        <div className="px-6 pb-4 max-h-[60vh] overflow-y-auto prose prose-sm max-w-none"
          style={{ color: text }}
        >
          <style>{`
            .whats-new-prose h1, .whats-new-prose h2, .whats-new-prose h3 {
              color: ${text}; margin-top: 1rem; margin-bottom: 0.25rem; font-weight: 700;
            }
            .whats-new-prose p { color: ${muted}; margin: 0.25rem 0; line-height: 1.6; font-size: 0.8rem; }
            .whats-new-prose ul { padding-left: 1.25rem; margin: 0.25rem 0; }
            .whats-new-prose li { color: ${muted}; font-size: 0.8rem; line-height: 1.6; margin: 0.1rem 0; }
            .whats-new-prose strong { color: ${text}; }
            .whats-new-prose hr { border-color: ${border}; margin: 0.75rem 0; }
          `}</style>
          <div className="whats-new-prose">
            <ReactMarkdown>{release.content}</ReactMarkdown>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t flex items-center justify-between" style={{ borderColor: border }}>
          <p className="text-[11px]" style={{ color: muted }}>
            We'll let you know when more features arrive.
          </p>
          <button
            type="button"
            onClick={dismiss}
            className="px-5 py-2 rounded-xl text-sm font-semibold text-white"
            style={{ background: 'linear-gradient(135deg, #3A6B4A 0%, #2D5A3D 100%)' }}
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
