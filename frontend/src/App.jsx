import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AiAssistantPage } from './pages/assistant/AiAssistantPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { GuestPortalPage } from './pages/auth/GuestPortalPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ProfileSetupPage } from './pages/auth/ProfileSetupPage';
import { SignupPage } from './pages/auth/SignupPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { MeetingHistoryPage } from './pages/history/MeetingHistoryPage';
import { PrivacyPolicyPage } from './pages/legal/PrivacyPolicyPage';
import { TermsOfServicePage } from './pages/legal/TermsOfServicePage';
import { MeetingDetailPage } from './pages/meetings/MeetingDetailPage';
import { MeetingRoomPage } from './pages/meetings/MeetingRoomPage';
import { MeetingsPage } from './pages/meetings/MeetingsPage';
import { SettingsPage } from './pages/settings/SettingsPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Public auth routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* Public legal pages */}
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />

            {/* Onboarding */}
            <Route
              path="/setup-profile"
              element={
                <ProtectedRoute allowIncompleteProfile>
                  <ProfileSetupPage />
                </ProtectedRoute>
              }
            />

            {/* Authenticated workspace */}
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/meetings" element={<MeetingsPage />} />
              <Route path="/meetings/:id" element={<MeetingDetailPage />} />
              <Route path="/history" element={<MeetingHistoryPage />} />
              <Route path="/assistant" element={<AiAssistantPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            {/* Guest join portal */}
            <Route
              path="/guest"
              element={
                <ProtectedRoute allowGuest>
                  <GuestPortalPage />
                </ProtectedRoute>
              }
            />

            {/* Fullscreen LiveKit video room (outside AppShell; guests allowed via valid invite/room) */}
            <Route
              path="/room/:roomCode"
              element={
                <ProtectedRoute allowGuest>
                  <MeetingRoomPage />
                </ProtectedRoute>
              }
            />

            {/* Fallback redirects */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
