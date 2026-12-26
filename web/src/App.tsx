import { Route, Routes } from 'react-router';
import { ProjectLayout } from './components/ProjectLayout';
import { SignedInLayout } from './components/SignedInLayout';
import { SignedOutLayout } from './components/SignedOutLayout';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { AuditPage } from './pages/AuditPage';
import { InvitePage } from './pages/InvitePage';
import { LoginPage } from './pages/LoginPage';
import { MembersPage } from './pages/MembersPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage';
import { ProjectsPage } from './pages/ProjectsPage';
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
        <Route path="/w/:slug" element={<WorkspaceLayout />}>
          <Route index element={<ProjectsPage />} />
          <Route path="p/:projectSlug" element={<ProjectLayout />}>
            <Route index element={<ProjectPage />} />
            <Route path="settings" element={<ProjectSettingsPage />} />
          </Route>
          <Route path="members" element={<MembersPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="settings" element={<WorkspaceSettingsPage />} />
        </Route>
      </Route>
      {/* Works with and without a login. */}
      <Route path="/invite" element={<InvitePage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
