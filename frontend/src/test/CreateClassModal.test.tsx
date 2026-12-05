vi.mock('@clerk/react', () => ({
  useAuth: () => ({ getToken: vi.fn().mockResolvedValue('token') }),
  useUser: () => ({ user: null }),
  useClerk: () => ({ signOut: vi.fn() }),
}))
vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ isDark: false }),
}))
vi.mock('../lib/api', () => {
  const create = vi.fn().mockResolvedValue({
    id: 'c1',
    name: 'New Class',
    subject: 'English',
    level: 'B1',
    teacher_id: 't1',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })
  return {
    api: {
      classes: {
        create,
      },
    },
  }
})

import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import CreateClassModal from '../components/CreateClassModal'
import { api } from '../lib/api'

function renderModal(open: boolean) {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  render(open ? <CreateClassModal onClose={onClose} onCreated={onCreated} /> : <></>)
  return { onClose, onCreated }
}

describe('CreateClassModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(api.classes.create as any).mockResolvedValue({
      id: 'c1',
      name: 'New Class',
      subject: 'English',
      level: 'B1',
      teacher_id: 't1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
  })

  test('does not render when open=false', () => {
    renderModal(false)
    expect(screen.queryByText(/New Class/i)).toBeNull()
  })

  test('renders form when open=true', () => {
    renderModal(true)
    expect(screen.getByText(/New Class/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Advanced Conversation/i)).toBeInTheDocument()
  })

  test('submit with empty name does not call api', () => {
    renderModal(true)
    const submitButton = screen.getByRole('button', { name: /Create Class/i })
    fireEvent.click(submitButton)
    expect(api.classes.create).not.toHaveBeenCalled()
  })
})
