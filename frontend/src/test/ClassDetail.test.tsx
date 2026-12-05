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
// useSearchParams is a vi.fn so individual tests can override it
const mockSetSearchParams = vi.fn()
let mockSearchParams = new URLSearchParams()

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: 'test-class-id' }),
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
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
vi.mock('../lib/api', () => ({
  api: {
    classes: { get: vi.fn(), update: vi.fn(), delete: vi.fn() },
    students: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), delete: vi.fn() },
    oralExams: { list: vi.fn() },
    presentations: { list: vi.fn().mockResolvedValue([]), deleteResource: vi.fn() },
  },
}))
vi.mock('../components/OralExamsTab', () => ({
  default: () => <div>MockOralExamsTab</div>,
}))
vi.mock('../components/PresentationWorkflow', () => ({
  PresentationWorkflow: () => <div>MockPresentationWorkflow</div>,
}))
vi.mock('../components/RevealPresentation', () => ({
  RevealPresentation: () => <div>MockRevealPresentation</div>,
}))
vi.mock('../types/presentation', () => ({
  PRESET_PALETTES: [],
}))

import { render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import ClassDetail from '../pages/ClassDetail'
import { api } from '../lib/api'

describe('ClassDetail page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSearchParams = new URLSearchParams()
  })

  test('shows loading state initially', () => {
    ;(api.classes.get as any).mockReturnValue(new Promise(() => {}))
    const { container } = render(<ClassDetail />)
    expect(
      container.querySelector('.animate-spin') || screen.getByText(/loading/i)
    ).toBeInTheDocument()
  })

  test('renders class name when loaded', async () => {
    ;(api.classes.get as any).mockResolvedValue({
      id: 'test-class-id',
      name: 'My Test Class',
      level: 'B1',
      subject: 'English',
      teacher_id: 't1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      students: [],
    })
    render(<ClassDetail />)
    // Class name appears in multiple places (header, breadcrumb, etc.) — just confirm at least one is visible
    await waitFor(() => expect(screen.getAllByText('My Test Class').length).toBeGreaterThan(0))
  })

  test('renders students tab with student list', async () => {
    // Pre-set the tab param so the component opens directly on the students tab
    mockSearchParams = new URLSearchParams('tab=students')
    ;(api.classes.get as any).mockResolvedValue({
      id: 'test-class-id',
      name: 'My Test Class',
      level: 'B1',
      subject: 'English',
      teacher_id: 't1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      students: [
        {
          id: 's1',
          first_name: 'Alice',
          last_name: 'Smith',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    })
    render(<ClassDetail />)
    // Student renders as "Alice Smith" — use regex to match partial name
    await waitFor(() => expect(screen.getByText(/Alice/i)).toBeInTheDocument())
  })

  test('oral exams tab shows OralExamsTab component', async () => {
    // Pre-set the tab param so the component opens directly on the oral-exams tab
    mockSearchParams = new URLSearchParams('tab=oral-exams')
    ;(api.classes.get as any).mockResolvedValue({
      id: 'test-class-id',
      name: 'My Test Class',
      level: 'B1',
      subject: 'English',
      teacher_id: 't1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      students: [],
    })
    render(<ClassDetail />)
    await waitFor(() => expect(screen.getByText('MockOralExamsTab')).toBeInTheDocument())
  })
})
