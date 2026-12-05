vi.mock('@clerk/react', () => ({
  useUser: () => ({
    user: {
      fullName: 'Profile Teacher',
      firstName: 'Profile',
      primaryEmailAddress: { emailAddress: 'profile@example.com' },
      publicMetadata: { role: 'teacher' },
    },
  }),
  useAuth: () => ({ getToken: async () => 'profile-token', isSignedIn: true }),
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
vi.mock('../lib/api', () => ({
  api: {
    classes: { list: vi.fn() },
    exams: { list: vi.fn() },
    presentations: { list: vi.fn() },
  },
}))

import { render, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'
import Profile from '../pages/Profile'
import { api } from '../lib/api'

describe('Profile page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(api.classes.list as any).mockResolvedValue([])
    ;(api.exams.list as any).mockResolvedValue([])
    ;(api.presentations.list as any).mockResolvedValue([])
  })

  test('renders user name from Clerk', async () => {
    render(<Profile />)
    await waitFor(() =>
      expect(screen.getAllByText('Profile Teacher').length).toBeGreaterThan(0)
    )
  })

  test('renders stats (classes, students counts)', async () => {
    ;(api.classes.list as any).mockResolvedValue([
      {
        id: 'cls1',
        name: 'Morning Class',
        level: 'B1',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: [
          { id: 'st1', first_name: 'Mia', last_name: 'Nguyen', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        ],
      },
      {
        id: 'cls2',
        name: 'Evening Class',
        level: 'B2',
        subject: 'English',
        teacher_id: 't1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: [
          { id: 'st2', first_name: 'Lena', last_name: 'Ortiz', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          { id: 'st3', first_name: 'Ivan', last_name: 'Lopez', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          { id: 'st4', first_name: 'Sofia', last_name: 'Rosa', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        ],
      },
    ])
    ;(api.exams.list as any).mockResolvedValue([
      {
        id: 'exam1',
        class_id: 'cls1',
        title: 'Checkpoint',
        status: 'completed',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        teacher_in_audio: false,
        speakers_expected: 0,
      },
    ])

    render(<Profile />)

    await waitFor(() => expect(screen.getByText('Total Classes')).toBeInTheDocument())
    const classesCard = screen.getByText('Total Classes').closest('div')
    expect(classesCard).toBeTruthy()
    expect(within(classesCard!).getByText('2')).toBeInTheDocument()

    const studentsCard = screen.getByText('Total Students').closest('div')
    expect(studentsCard).toBeTruthy()
    expect(within(studentsCard!).getByText('4')).toBeInTheDocument()
  })
})
