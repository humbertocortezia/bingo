import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { CardPage } from './pages/CardPage'
import { HistoryPage } from './pages/HistoryPage'
import { HomePage } from './pages/HomePage'
import { JoinPage } from './pages/JoinPage'
import { OperatorPage } from './pages/OperatorPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/operador" element={<OperatorPage />} />
        <Route path="/entrar" element={<JoinPage />} />
        <Route path="/entrar/:code" element={<JoinPage />} />
        <Route path="/cartela" element={<CardPage />} />
        <Route path="/historico" element={<HistoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
