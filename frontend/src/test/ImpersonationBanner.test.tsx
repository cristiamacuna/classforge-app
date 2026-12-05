let impersonationState: any = null
const navigateMock = vi.fn()
const mockEnd = vi.fn().mockResolvedValue(undefined)
vi.mock('@clerk/react', () => ({
  useUser: () => ({ user: null }),
  useAuth: () => ({ getToken: async () => 'token', isSignedIn: true }),
  useClerk: () => ({ signOut: vi.fn() }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}))
vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ isDark: false }),
}))
vi.mock('../contexts/ImpersonationContext', () => ({
  useImpersonation: () => ({
    impersonation: impersonationState,
    start: vi.fn(),
    end: mockEnd,
  }),
}))

import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import { ImpersonationBanner } from '../components/ImpersonationBanner'

describe('ImpersonationBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    impersonationState = null
    mockEnd.mockReset()
    mockEnd.mockResolvedValue(undefined)
    navigateMock.mockReset()
  })

  test('does not render when not impersonating', () => {
    render(<ImpersonationBanner />)
    expect(screen.queryByText(/Impersonating/i)).toBeNull()
  })

  test('renders banner text when impersonating', () => {
    impersonationState = {
      active: true,
      targetName: 'Lina Vega',
      targetClerkId: 'clerk-1',
      sessionId: 'sess-1',
      impersonationToken: 'token-1',
    }

    render(<ImpersonationBanner />)
    expect(screen.getByText(/Impersonating/i)).toBeInTheDocument()
    expect(screen.getByText('Lina Vega')).toBeInTheDocument()
  })

  test('Exit button calls context endImpersonation', async () => {
    impersonationState = {
      active: true,
      targetName: 'Lina Vega',
      targetClerkId: 'clerk-1',
      sessionId: 'sess-1',
      impersonationToken: 'token-1',
    }

    render(<ImpersonationBanner />)
    fireEvent.click(screen.getByText(/Exit Impersonation/i))

    await waitFor(() => expect(mockEnd).toHaveBeenCalled())
    expect(navigateMock).toHaveBeenCalledWith('/admin')
  })
})
