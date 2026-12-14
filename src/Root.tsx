import { lazy, Suspense } from 'react'
import App from './App.tsx'

// Stand-alone pages outside the chat app: the public Job Readiness checkup, its admin
// dashboard and the hiring partner portal. Loaded only when visited, so the main app's bundle is unchanged.
const CareerCheckupPage = lazy(() => import('./components/careerCheckup/CareerCheckupPage.tsx'))
const AiDashboard = lazy(() => import('./components/careerCheckup/AiDashboard.tsx'))
// The hiring partner portal: companies ask to collaborate, then log in to browse job-ready students.
const HirePortal = lazy(() => import('./components/hire/HirePortal.tsx'))

const CHECKUP_PATH = '/check-your-job-readiness'
const OLD_CHECKUP_PATH = '/career-health-checkup'

export default function Root() {
  const path = window.location.pathname.replace(/\/+$/, '')
  // The checkup's first address; old links (and saved report links) move to the new one.
  if (path === OLD_CHECKUP_PATH) window.history.replaceState({}, '', CHECKUP_PATH + window.location.search)
  if (path === CHECKUP_PATH || path === OLD_CHECKUP_PATH) return <Suspense fallback={null}><CareerCheckupPage /></Suspense>
  if (path === '/hire') return <Suspense fallback={null}><HirePortal /></Suspense>
  if (path === '/ai-dashboard') return <Suspense fallback={null}><AiDashboard /></Suspense>
  return <App />
}
