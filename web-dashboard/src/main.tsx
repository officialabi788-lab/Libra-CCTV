import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './styles/global.css'

// StrictMode intentionally omitted: double-mounting would dispose/recreate the
// camera + inference engine and duplicate MediaRecorder streams in development.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
