import { Routes, Route, Navigate } from 'react-router-dom'
import Auth from './pages/Auth.tsx'
import Dashboard from './pages/Dashboard.tsx'
import ClassDetail from './pages/ClassDetail.tsx'
import PresentationWorkflow from './pages/PresentationWorkflow.tsx'
import Profile from './pages/Profile.tsx'
import Settings from './pages/Settings.tsx'
import Classes from './pages/Classes.tsx'
import AdminPage from './pages/AdminPage.tsx'
import { AgentWidget } from './components/AgentWidget.tsx'
import { FeedbackWidget } from './components/FeedbackWidget.tsx'
import { ImpersonationBanner } from './components/ImpersonationBanner.tsx'
import { WhatsNew } from './components/WhatsNew.tsx'
import { AgentProvider } from './contexts/AgentContext.tsx'
import { ThemeProvider } from './contexts/ThemeContext.tsx'
import { ImpersonationProvider } from './contexts/ImpersonationContext.tsx'
import { useAuth, useUser } from '@clerk/react'

function App() {
  const { isSignedIn } = useAuth()
  return (
    <ThemeProvider>
    <ImpersonationProvider>
    <AgentProvider>
      <ImpersonationBanner />
      <Routes>
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/classes" element={<ProtectedRoute><Classes /></ProtectedRoute>} />
        <Route path="/classes/:id" element={<ProtectedRoute><ClassDetail /></ProtectedRoute>} />
        <Route path="/classes/:id/presentations/new" element={<ProtectedRoute><PresentationWorkflow /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
        <Route path="/signin" element={<Auth />} />
        <Route path="/signup" element={<Auth />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      {isSignedIn && <FeedbackWidget />}
      {isSignedIn && <AgentWidget />}
      {isSignedIn && <WhatsNew />}
    </AgentProvider>
    </ImpersonationProvider>
    </ThemeProvider>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth()

  if (!isLoaded) return null

  if (!isSignedIn) return <Navigate to="/signin" />

  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth()
  const { user, isLoaded: userLoaded } = useUser()

  if (!isLoaded || !userLoaded) return null

  if (!isSignedIn) return <Navigate to="/signin" />

  const role = (user?.publicMetadata as { role?: string })?.role
  if (role !== 'admin') return <Navigate to="/" />

  return <>{children}</>
}

function NotFound() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
      <h1 style={{ fontSize: '4rem', fontWeight: 700, margin: 0 }}>404</h1>
      <p style={{ margin: 0 }}>Page not found</p>
      <a href="/" style={{ marginTop: '0.5rem', textDecoration: 'underline' }}>Go home</a>
    </div>
  )
}

export default App
