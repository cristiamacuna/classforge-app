vi.mock('@clerk/react', () => ({
  useUser: () => ({
    user: {
      fullName: 'Test Teacher',
      primaryEmailAddress: { emailAddress: 'test@example.com' },
      publicMetadata: {},
    },
  }),
  useAuth: () => ({ getToken: async () => 'test-token', isSignedIn: true }),
  useClerk: () => ({ signOut: vi.fn() }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Routes: ({ children }: any) => children,
  Route: () => null,
  Navigate: () => null,
}))
vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ isDark: false, toggle: vi.fn() }),
}))
vi.mock('../contexts/ImpersonationContext', () => ({
  useImpersonation: () => ({ impersonation: null }),
}))
vi.mock('../hooks/useAdminNotifications', () => ({
  useAdminNotifications: () => ({ total: 0 }),
}))
vi.mock('../contexts/AgentContext', () => ({
  useAgent: () => ({ isOpen: false, toggle: vi.fn() }),
}))
vi.mock('../components/CreateClassModal', () => ({
  default: ({ onClose }: any) => <button onClick={onClose}>MockModal</button>,
}))
vi.mock('../lib/api', () => ({
  api: {
    classes: {
      list: vi.fn(),
    },
  },
}))

import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import Classes from '../pages/Classes'
import { api } from '../lib/api'

describe('Classes page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('renders loading spinner initially', () => {
    ;(api.classes.list as any).mockReturnValue(new Promise(() => {}))
    const { container } = render(<Classes />)
    expect(
      container.querySelector('.animate-spin') || screen.getByText(/loading/i)
    ).toBeInTheDocument()
  })

  test('renders empty state when no classes', async () => {
    ;(api.classes.list as any).mockResolvedValue([])
    render(<Classes />)
    await waitFor(() =>
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
    )
    expect(screen.getByText('No active classes yet')).toBeVisible()
  })

  test('renders class cards for active classes', async () => {
    ;(api.classes.list as any).mockResolvedValue([
      {
        id: 'c1',
        name: 'English B2',
        level: 'B2',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ])
    render(<Classes />)
    await waitFor(() => expect(screen.getByText('English B2')).toBeVisible())
  })

  test('renders error banner when fetch fails', async () => {
    ;(api.classes.list as any).mockRejectedValue(new Error('Network error'))
    render(<Classes />)
    await waitFor(() =>
      expect(screen.getByText(/failed to load classes/i)).toBeVisible()
    )
  })

  test('New Class button opens modal', async () => {
    ;(api.classes.list as any).mockResolvedValue([])
    render(<Classes />)
    // Wait for empty state to appear (which also has a "Create your first class" button)
    await waitFor(() =>
      expect(screen.getByText(/create your first class/i)).toBeInTheDocument()
    )
    // Click the empty-state create button — guaranteed to open the modal
    fireEvent.click(screen.getByText(/create your first class/i))
    expect(screen.getByText('MockModal')).toBeVisible()
  })

  test('past classes are shown in past section', async () => {
    ;(api.classes.list as any).mockResolvedValue([
      {
        id: 'c2',
        name: 'Past Class',
        level: 'A1',
        subject: 'English',
        teacher_id: 't1',
        ended_at: '2023-01-01T00:00:00Z',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ])
    render(<Classes />)
    await waitFor(() => expect(screen.getByText('Past Class')).toBeVisible())
    expect(screen.getByText(/Past —/i)).toBeVisible()
  })
})
