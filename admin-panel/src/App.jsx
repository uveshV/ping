import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AdminLayout from './layouts/AdminLayout';
import { LoadingSpinner } from './components/ui';

// Lazy-loaded pages for code splitting
const LoginPage = lazy(() => import('./pages/LoginPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ModerationPage = lazy(() => import('./pages/ModerationPage'));
const LiveMonitorPage = lazy(() => import('./pages/LiveMonitorPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const AdsensePage = lazy(() => import('./pages/AdsensePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const BlogPage = lazy(() => import('./pages/BlogPage'));
const SecurityPage = lazy(() => import('./pages/SecurityPage'));

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  return <AdminLayout>{children}</AdminLayout>;
}

function SuspenseWrapper({ children }) {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-surface-950 flex items-center justify-center">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <p className="text-sm text-surface-400 mt-4 animate-pulse">Loading admin panel...</p>
        </div>
      </div>
    }>
      {children}
    </Suspense>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/admin/login" element={<SuspenseWrapper><LoginPage /></SuspenseWrapper>} />
      <Route path="/admin" element={<ProtectedRoute><SuspenseWrapper><DashboardPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute><SuspenseWrapper><UsersPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/reports" element={<ProtectedRoute><SuspenseWrapper><ReportsPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/moderation" element={<ProtectedRoute><SuspenseWrapper><ModerationPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/live" element={<ProtectedRoute><SuspenseWrapper><LiveMonitorPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/analytics" element={<ProtectedRoute><SuspenseWrapper><AnalyticsPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/adsense" element={<ProtectedRoute><SuspenseWrapper><AdsensePage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/settings" element={<ProtectedRoute><SuspenseWrapper><SettingsPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/blog" element={<ProtectedRoute><SuspenseWrapper><BlogPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="/admin/security" element={<ProtectedRoute><SuspenseWrapper><SecurityPage /></SuspenseWrapper></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/admin/login" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
