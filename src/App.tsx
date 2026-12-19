import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { isSupabaseConfigured } from './lib/supabase';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { SupabaseSetupView } from './components/auth/SupabaseSetupView';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { WorkspacePage } from './pages/WorkspacePage';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          {!isSupabaseConfigured ? (
            <SupabaseSetupView />
          ) : (
            <AuthProvider>
              <BrowserRouter>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />

                  <Route
                    path="/app"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="chats" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/chat/:conversationId"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="chats" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/hub"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="hub" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/hub/:conversationId"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="hub" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/groups"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="hub" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/groups/:conversationId"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="hub" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/calls"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="calls" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/buzz"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="buzz" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/status"
                    element={<Navigate to="/app/buzz" replace />}
                  />
                  <Route
                    path="/app/search"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="chats" initialOpenFindPeople />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/archived"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="chats" initialShowArchived />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/contacts"
                    element={<Navigate to="/app/search" replace />}
                  />
                  <Route
                    path="/app/profile"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage
                          initialTab="profile"
                          initialProfileSection="profile"
                        />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/settings"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage
                          initialTab="profile"
                          initialProfileSection="settings"
                        />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/app/moderation"
                    element={
                      <ProtectedRoute>
                        <WorkspacePage initialTab="moderation" />
                      </ProtectedRoute>
                    }
                  />

                  <Route path="*" element={<Navigate to="/app" replace />} />
                </Routes>
              </BrowserRouter>
            </AuthProvider>
          )}
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
