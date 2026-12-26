import { lazy } from 'react';
import { Route, Routes } from 'react-router';
import { ProjectLayout } from './components/ProjectLayout';
import { SignedInLayout } from './components/SignedInLayout';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { AuditPage } from './pages/AuditPage';
import { ChatPage } from './pages/ChatPage';
import { DocsPage } from './pages/DocsPage';
import { HealthPage } from './pages/HealthPage';
import { MembersPage } from './pages/MembersPage';
import { NewDocumentPage } from './pages/NewDocumentPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlanPage } from './pages/PlanPage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { RolesPage } from './pages/RolesPage';
import { NewPlanPage } from './pages/NewPlanPage';
import { SuggestionsPage } from './pages/SuggestionsPage';
import { TaskListPage } from './pages/TaskListPage';
import { WeekPage } from './pages/WeekPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { WorkspacesPage } from './pages/WorkspacesPage';

// These two bring a big library each, for dragging and for formatted text.
const BoardPage = lazy(async () => ({ default: (await import('./pages/BoardPage')).BoardPage }));
const DocumentPage = lazy(async () => ({
  default: (await import('./pages/DocumentPage')).DocumentPage,
}));

/** Every address that needs a login, and the page it shows. */
export default function SignedInApp() {
  return (
    <Routes>
      <Route element={<SignedInLayout />}>
        <Route path="/" element={<WorkspacesPage />} />
        <Route path="/w/:slug" element={<WorkspaceLayout />}>
          <Route index element={<ProjectsPage />} />
          <Route path="p/:projectSlug" element={<ProjectLayout />}>
            <Route element={<ProjectPage />}>
              <Route index element={<TaskListPage />} />
              <Route path="board" element={<BoardPage />} />
              <Route path="health" element={<HealthPage />} />
              <Route path="docs" element={<DocsPage />} />
              <Route path="chat" element={<ChatPage />} />
            </Route>
            <Route path="docs/new" element={<NewDocumentPage />} />
            <Route path="docs/:documentId" element={<DocumentPage />} />
            <Route path="plan" element={<NewPlanPage />} />
            <Route path="plan/:suggestionId" element={<PlanPage />} />
            <Route path="settings" element={<ProjectSettingsPage />} />
          </Route>
          <Route path="members" element={<MembersPage />} />
          <Route path="members/roles" element={<RolesPage />} />
          <Route path="suggestions" element={<SuggestionsPage />} />
          <Route path="week" element={<WeekPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="settings" element={<WorkspaceSettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
