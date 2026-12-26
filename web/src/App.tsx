import { Route, Routes } from 'react-router';
import { SignedInLayout } from './components/SignedInLayout';
import { SignedOutLayout } from './components/SignedOutLayout';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SignUpPage } from './pages/SignUpPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { WorkspacesPage } from './pages/WorkspacesPage';

// Every address in the app, and the page it shows.
export function App() {
  return (
    <Routes>
      <Route element={<SignedOutLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sign-up" element={<SignUpPage />} />
      </Route>
      <Route element={<SignedInLayout />}>
        <Route path="/" element={<WorkspacesPage />} />
        <Route path="/w/:slug/settings" element={<WorkspaceSettingsPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
