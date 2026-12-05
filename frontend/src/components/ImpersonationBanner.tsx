import { useImpersonation } from '../contexts/ImpersonationContext'
import { useTheme } from '../contexts/ThemeContext'
import { useNavigate } from 'react-router-dom'

export function ImpersonationBanner() {
  const { impersonation, end } = useImpersonation()
  const { isDark } = useTheme()
  const navigate = useNavigate()

  if (!impersonation) return null

  async function handleExit() {
    await end()
    navigate('/admin')
    window.location.reload()
  }

  return (
    <div
      className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2 text-sm font-medium"
      style={{
        background: isDark ? '#7c3aed' : '#6d28d9',
        color: '#fff',
      }}
    >
      <span>
        Impersonating <strong>{impersonation.targetName}</strong> — changes affect their account
      </span>
      <button
        onClick={handleExit}
        className="ml-4 rounded px-3 py-1 text-xs font-semibold transition hover:opacity-80"
        style={{ background: 'rgba(255,255,255,0.2)' }}
      >
        Exit Impersonation
      </button>
    </div>
  )
}
