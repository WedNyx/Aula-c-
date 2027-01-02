import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tokens.css'
import './theme.css'
import './redesign.css'
import App from './App.jsx'
import { CeuNoturno } from './components/CeuNoturno.jsx'
import { PlatformStatusBar } from './components/PlatformStatusBar.jsx'
import './sentry.js'
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx'
// por último: ajusta para o celular o que os outros estilos definem
import './musica.css'
import './celular.css'
import './movimento.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <CeuNoturno />
      <PlatformStatusBar />
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
