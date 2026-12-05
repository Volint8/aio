import MemberRedirect from './staff/MemberRedirect';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import type { ReactElement } from "react";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import LoginPage from "./pages/LoginPage";
import OTPPage from "./pages/OTPPage";
import InviteAcceptPage from "./pages/InviteAcceptPage";
import DashboardPage from "./pages/DashboardPage";
import LandingPage from "./pages/LandingPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import PaymentCallback from "./pages/PaymentCallback";
import SsoCallbackPage from "./pages/SsoCallbackPage";
import Layout from "./components/common/Layout";
import StaffApp from "./staff/StaffApp";
import { staffRoutes } from "./staff/routes";
import ServiceWorkerBridge from "./pwa/ServiceWorkerBridge";

const ProtectedRoute = ({ children }: { children: ReactElement }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          fontSize: "1.2em",
          color: "#666",
        }}
      >
        Loading...
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  return children;
};

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />}
      />
      <Route path="/confirm-otp" element={<OTPPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/accept-invite" element={<InviteAcceptPage />} />
      <Route path="/payment/callback" element={<PaymentCallback />} />
      <Route path="/sso/callback" element={<SsoCallbackPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <MemberRedirect>
              <Layout>
                <DashboardPage />
              </Layout>
            </MemberRedirect>
          </ProtectedRoute>
        }
      />
      <Route
        element={
          <ProtectedRoute>
            <StaffApp />
          </ProtectedRoute>
        }
      >
        {staffRoutes}
      </Route>
      <Route path="/" element={<LandingPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

import * as Sentry from '@sentry/react';

function App() {
  return (
    <Sentry.ErrorBoundary fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Something went wrong. An unexpected error occurred.</div>}>
      <AuthProvider>
        <Router>
          <ServiceWorkerBridge />
          <AppRoutes />
        </Router>
      </AuthProvider>
    </Sentry.ErrorBoundary>
  );
}

export default App;
