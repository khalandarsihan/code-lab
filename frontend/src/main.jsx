import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import LabPage from './components/LabPage.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LabPage />
  </StrictMode>,
)
