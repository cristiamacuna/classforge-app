vi.mock('@clerk/react', () => ({
  useUser: () => ({
    user: {
      fullName: 'Test Teacher',
      firstName: 'Test',
      primaryEmailAddress: { emailAddress: 'test@example.com' },
      publicMetadata: {},
    },
  }),
  useAuth: () => ({ getToken: async () => 'test-token', isSignedIn: true }),
  useClerk: () => ({ signOut: vi.fn() }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))
vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ isDark: false, toggle: vi.fn() }),
}))
vi.mock('../contexts/ImpersonationContext', () => ({
  useImpersonation: () => ({ impersonation: null, start: vi.fn(), end: vi.fn() }),
}))
vi.mock('../hooks/useAdminNotifications', () => ({
  useAdminNotifications: () => ({ total: 0 }),
}))
vi.mock('../contexts/AgentContext', () => ({
  useAgent: () => ({ isOpen: false, toggle: vi.fn(), close: vi.fn() }),
}))
vi.mock('../components/CreateClassModal', () => ({
  default: () => null,
}))
vi.mock('../components/TeacherEnrollmentModal', () => ({
  default: () => null,
}))
vi.mock('../lib/api', () => ({
  api: {
    classes: { list: vi.fn() },
    exams: { list: vi.fn() },
    presentations: { list: vi.fn() },
    enrollment: { status: vi.fn() },
  },
}))

import { render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import Dashboard from '../pages/Dashboard'
import { api } from '../lib/api'

describe('Dashboard page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(api.classes.list as any).mockResolvedValue([])
    ;(api.exams.list as any).mockResolvedValue([])
    ;(api.presentations.list as any).mockResolvedValue([])
    ;(api.enrollment.status as any).mockResolvedValue({ enrolled: false })
  })

  test('shows loading state initially', () => {
    ;(api.classes.list as any).mockReturnValue(new Promise(() => {}))
    render(<Dashboard />)
    expect(screen.getByText(/Loading your classes/i)).toBeInTheDocument()
  })

  test('renders class stats after load', async () => {
    ;(api.classes.list as any).mockResolvedValue([
      {
        id: 'c1',
        name: 'Morning English',
        level: 'B1',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: [
          { id: 's1', first_name: 'Anna', last_name: 'Lopez', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          { id: 's2', first_name: 'Luis', last_name: 'Mendez', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        ],
      },
      {
        id: 'c2',
        name: 'Evening Conversation',
        level: 'B2',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: [
          { id: 's3', first_name: 'Jorge', last_name: 'Diaz', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          { id: 's4', first_name: 'Sara', last_name: 'Jimenez', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          { id: 's5', first_name: 'Nico', last_name: 'Reyes', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        ],
      },
    ])

    render(<Dashboard />)

    await waitFor(() =>
      expect(screen.getByText(/You have 2 classes and 5 students/i)).toBeInTheDocument()
    )
  })

  test('renders recent exams section', async () => {
    ;(api.classes.list as any).mockResolvedValue([
      {
        id: 'c3',
        name: 'Exam Practice',
        level: 'C1',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: [],
      },
    ])

    ;(api.exams.list as any).mockResolvedValue([
      {
        id: 'e1',
        class_id: 'c3',
        title: 'Final Oral Exam',
        status: 'completed',
        created_at: '2025-03-01T00:00:00Z',
        updated_at: '2025-03-01T00:00:00Z',
        teacher_in_audio: false,
        speakers_expected: 0,
      },
    ])

    render(<Dashboard />)

    await waitFor(() => expect(screen.getByText('Recent Exams')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByText(/Final Oral Exam/i)).toBeInTheDocument())
  })
})
