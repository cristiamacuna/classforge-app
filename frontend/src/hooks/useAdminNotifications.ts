import { useEffect, useState, useCallback } from 'react'
import { useAuth, useUser } from '@clerk/react'
import { adminApi } from '../lib/api'
import type { AdminNotifications } from '../lib/api'

export function useAdminNotifications() {
  const { getToken } = useAuth()
  const { user } = useUser()
  const [data, setData] = useState<AdminNotifications | null>(null)

  const isAdmin = (user?.publicMetadata as { role?: string })?.role === 'admin'

  const fetch = useCallback(async () => {
    if (!isAdmin) return
    const token = await getToken()
    if (!token) return
    try {
      const n = await adminApi.notifications(token)
      setData(n)
    } catch {
      // fail silently — badge is non-critical
    }
  }, [getToken, isAdmin])

  useEffect(() => {
    fetch()
    const interval = setInterval(fetch, 60_000) // refresh every minute
    return () => clearInterval(interval)
  }, [fetch])

  const total = data ? data.new_teachers + data.open_feedback : 0

  return { notifications: data, total, refetch: fetch }
}
