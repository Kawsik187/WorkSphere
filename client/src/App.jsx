import { Component, lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context/Account'
import { Status } from './components/ui'
import Landing from './pages/Landing'
const Auth = lazy(() => import('./features/auth/Auth'))
const Workspace = lazy(() => import('./features/workspaces/Workspace'))
const Account = lazy(() => import('./pages/Account'))
const Admin = lazy(() => import('./features/saas/Admin'))
const loading = (
  <div role="status" className="center animate-pulse">
    Opening WorkSphere…
  </div>
)
function Protected({ children }) {
  const { user, isPending, error, refetch } = useAuth()
  if (isPending) return loading
  if (error)
    return (
      <Status title="Could not reach WorkSphere">
        <button className="btn" onClick={() => refetch()}>
          Retry
        </button>
      </Status>
    )
  return user ? children || <Account /> : <Navigate to="/login" replace />
}
class Boundary extends Component {
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state?.failed ? (
      <Status title="Something went wrong">
        <button onClick={() => location.reload()} className="btn">
          Reload
        </button>
      </Status>
    ) : (
      this.props.children
    )
  }
}
export default function App() {
  const { pathname } = useLocation()
  return (
    <Boundary key={pathname}>
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/" element={<Landing />} />
          {['register', 'login', 'verify-email', 'reset-password', 'forgot-password'].map(
            (action) => (
              <Route key={action} path={'/' + action} element={<Auth action={action} />} />
            ),
          )}
          <Route path="/app" element={<Protected />} />
          <Route path="/app/sessions" element={<Protected />} />
          <Route path="/app/security" element={<Protected />} />
          <Route
            path="/admin/:section"
            element={
              <Protected>
                <Admin />
              </Protected>
            }
          />
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          {[
            '/workspaces',
            '/onboarding',
            '/app/:slug/:section',
            '/app/:slug/projects/:projectId',
          ].map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <Protected>
                  <Workspace />
                </Protected>
              }
            />
          ))}
          <Route path="/invite/:slug" element={<Workspace invitation />} />
          <Route path="/403" element={<Status title="403 · Access denied" />} />
          <Route path="*" element={<Status title="404 · Page not found" />} />
        </Routes>
      </Suspense>
    </Boundary>
  )
}
