import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MainLayout } from '@/components/Layout'
import { LoginPage } from '@/pages/Login'
import { HomePage } from '@/pages/Home'
import { MinutesDetailPage } from '@/pages/MinutesDetail'
import { ProofreadPage } from '@/pages/Proofread'
import { useAuthStore } from '@/stores/useAuthStore'
import { ROUTES } from '@/utils/constants'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn())
  if (!isLoggedIn) {
    return <Navigate to={ROUTES.LOGIN} replace />
  }
  return <>{children}</>
}

function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.LOGIN} element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="minutes/:id" element={<MinutesDetailPage />} />
        <Route path="proofread" element={<ProofreadPage />} />
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <ConfigProvider locale={zhCN}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ConfigProvider>
  )
}
