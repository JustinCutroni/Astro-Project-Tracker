import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { SignInScreen } from './components/SignInScreen'
import { Dashboard } from './pages/Dashboard'
import { Projects } from './pages/Projects'
import { ImportProject } from './pages/ImportProject'
import { ProjectForm } from './pages/ProjectForm'
import { ProjectDetail } from './pages/ProjectDetail'
import { AstrobinExport } from './pages/AstrobinExport'
import { SessionForm } from './pages/SessionForm'
import { SessionDetail } from './pages/SessionDetail'
import { CopySession } from './pages/CopySession'
import { FrameForm } from './pages/FrameForm'
import { EveningPage } from './pages/EveningPage'
import { Settings } from './pages/Settings'
import { StarfrontStatus } from './pages/StarfrontStatus'
import { useAuthUser } from './firebase/auth'
import { seedDefaultFiltersIfEmpty } from './firebase/firestoreDb'
import { migrateLegacyStatuses } from './lib/statusSync'

function App() {
  const { user, loading } = useAuthUser()

  useEffect(() => {
    if (!user) return
    seedDefaultFiltersIfEmpty()
    migrateLegacyStatuses(user.uid).catch((err) => console.error('Status migration failed:', err))
  }, [user])

  if (loading) return null
  if (!user) return <SignInScreen />

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/new" element={<ProjectForm />} />
          <Route path="/projects/import" element={<ImportProject />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/projects/:id/edit" element={<ProjectForm />} />
          <Route path="/projects/:id/astrobin" element={<AstrobinExport />} />
          <Route path="/projects/:projectId/sessions/new" element={<SessionForm />} />
          <Route path="/projects/:projectId/sessions/:sessionId" element={<SessionDetail />} />
          <Route
            path="/projects/:projectId/sessions/:sessionId/copy"
            element={<CopySession />}
          />
          <Route
            path="/projects/:projectId/sessions/:sessionId/edit"
            element={<SessionForm />}
          />
          <Route
            path="/projects/:projectId/sessions/:sessionId/frames/new"
            element={<FrameForm />}
          />
          <Route
            path="/projects/:projectId/sessions/:sessionId/frames/:frameId"
            element={<FrameForm />}
          />
          <Route path="/evening/:date" element={<EveningPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/starfront" element={<StarfrontStatus />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

export default App
