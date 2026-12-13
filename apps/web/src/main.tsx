import { createRoot } from 'react-dom/client'
import './global.css'
import { App } from './App'
import logo from '../../miniapp/miniprogram/assets/brand/app-icon.jpg'

const icon = document.createElement('link')
icon.rel = 'icon'
icon.href = logo
document.head.appendChild(icon)
createRoot(document.getElementById('root')!).render(<App />)
