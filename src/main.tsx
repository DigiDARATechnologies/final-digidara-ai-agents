import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Inter is served from this site (no Google Fonts request, nothing third-party to trust).
import '@fontsource-variable/inter/opsz.css'
// Plus Jakarta Sans: display/body face for the landing and login pages.
import '@fontsource-variable/plus-jakarta-sans/index.css'
import './index.css'
import './components/Phase2.css'
import './finalPass.css'
import './orgAdminUi.css'
import Root from './Root.tsx'
import LegalPage from './components/LegalPage.tsx'
import { legalPageFromPath } from './lib/legalPaths.ts'

// /privacy, /terms and /data-deletion are public pages of their own, outside the app.
const legalPage = legalPageFromPath(window.location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legalPage ? <LegalPage page={legalPage} /> : <Root />}
  </StrictMode>,
)
