import './cesiumBase'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { installDomTranslator } from './i18n'

installDomTranslator()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
