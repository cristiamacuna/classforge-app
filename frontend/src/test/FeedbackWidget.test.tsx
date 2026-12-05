vi.mock('@clerk/react', () => ({
  useAuth: () => ({ getToken: async () => 'token', isSignedIn: true }),
  useUser: () => ({ user: null }),
  useClerk: () => ({ signOut: vi.fn() }),
}))
vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ isDark: false }),
}))
vi.mock('../lib/api', () => ({
  feedbackApi: {
    submit: vi.fn(),
  },
}))

import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { FeedbackWidget } from '../components/FeedbackWidget'
import { feedbackApi } from '../lib/api'

describe('FeedbackWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('Feedback button is visible', () => {
    render(<FeedbackWidget />)
    expect(screen.getByTitle(/Send feedback/i)).toBeInTheDocument()
  })

  test('Clicking button opens the modal/form', () => {
    render(<FeedbackWidget />)
    fireEvent.click(screen.getByTitle(/Send feedback/i))
    expect(screen.getByText(/Send Feedback/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/What's on your mind\?/i)).toBeInTheDocument()
    expect(feedbackApi.submit).not.toHaveBeenCalled()
  })
})
