import { createContext, useContext, useState, useCallback } from 'react'
import { adminApi, setImpersonateToken } from '../lib/api'
import { useAuth } from '@clerk/react'

interface ImpersonationState {
  active: boolean
  targetName: string
  targetClerkId: string
  sessionId: string
  impersonationToken: string
}

interface ImpersonationCtx {
  impersonation: ImpersonationState | null
  start: (clerkId: string, name: string) => Promise<void>
  end: () => Promise<void>
}

const Ctx = createContext<ImpersonationCtx>({
  impersonation: null,
  start: async () => {},
  end: async () => {},
})

export function ImpersonationProvider({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuth()
  const [impersonation, setImpersonation] = useState<ImpersonationState | null>(() => {
    // Restore from sessionStorage so impersonation survives F5
    try {
      const saved = sessionStorage.getItem('cf_impersonate_state')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const start = useCallback(async (clerkId: string, name: string) => {
    const token = await getToken()
    if (!token) return
    const sess = await adminApi.impersonate.start(token, clerkId)
    const newState = {
      active: true,
      targetName: name,
      targetClerkId: clerkId,
      sessionId: sess.session_id,
      impersonationToken: sess.token,
    }
    setImpersonateToken(sess.token)
    sessionStorage.setItem('cf_impersonate_state', JSON.stringify(newState))
    setImpersonation(newState)
  }, [getToken])

  const end = useCallback(async () => {
    if (!impersonation) return
    const token = await getToken()
    if (!token) return
    await adminApi.impersonate.end(token, impersonation.sessionId)
    setImpersonateToken(null)
    sessionStorage.removeItem('cf_impersonate_state')
    setImpersonation(null)
  }, [getToken, impersonation])

  return (
    <Ctx.Provider value={{ impersonation, start, end }}>
      {children}
    </Ctx.Provider>
  )
}

export const useImpersonation = () => useContext(Ctx)
