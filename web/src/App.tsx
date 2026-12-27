import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { LoadingApp } from './components/LoadingApp';
import { SignedOutLayout } from './components/SignedOutLayout';
import { ConnectPage } from './pages/ConnectPage';
import { ExplorePage } from './pages/ExplorePage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { InvitePage } from './pages/InvitePage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SignUpPage } from './pages/SignUpPage';

// The browser loads this part only when it is needed, so the login page is there sooner.
const SignedInApp = lazy(() => import('./SignedInApp'));

export function App() {
  return (
    <Suspense fallback={<LoadingApp />}>
      <Routes>
        <Route element={<SignedOutLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/sign-up" element={<SignUpPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>
        {/* Works with and without a login. */}
        <Route path="/invite" element={<InvitePage />} />
        <Route path="/connect" element={<ConnectPage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/*" element={<SignedInApp />} />
      </Routes>
    </Suspense>
  );
}
