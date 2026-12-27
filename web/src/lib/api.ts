import { z } from 'zod';
import {
  auditPageSchema,
  calendarSettingSchema,
  commentListSchema,
  connectionListSchema,
  currentUserSchema,
  customRoleListSchema,
  documentListSchema,
  documentSchema,
  featuresSchema,
  folderListSchema,
  folderSchema,
  foundListSchema,
  foundTaskListSchema,
  githubSettingSchema,
  inviteListSchema,
  invitePreviewSchema,
  memberListSchema,
  mentionListSchema,
  messagePageSchema,
  newCalendarSchema,
  newDocumentAnswerSchema,
  newInviteAnswerSchema,
  newSuggestionSchema,
  projectListSchema,
  projectSchema,
  pullRequestListSchema,
  riskSchema,
  similarTaskListSchema,
  suggestionListSchema,
  taskListSchema,
  taskSchema,
  transcriptSchema,
  weekSchema,
  workspaceListSchema,
  workspaceSchema,
  type Approval,
  type AuditPage,
  type Brief,
  type CalendarSetting,
  type Comment,
  type ConnectionList,
  type CurrentUser,
  type CustomRole,
  type CustomRoleInput,
  type Document,
  type DocumentChange,
  type DocumentInList,
  type Features,
  type Folder,
  type FoundList,
  type FoundTask,
  type GithubSetting,
  type Invite,
  type InvitePreview,
  type Member,
  type Mention,
  type MessagePage,
  type NewDocument,
  type NewInvite,
  type NewMessage,
  type NewProject,
  type NewTask,
  type Profile,
  type Project,
  type ProjectChange,
  type ProjectWeek,
  type PullRequest,
  type Risk,
  type RoleChoice,
  type SimilarTask,
  type SuggestionList,
  type Task,
  type TaskChange,
  type TaskMove,
  type Workspace,
} from '@driftline/shared';

/** The API answered, but with an error. `message` is safe to show. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(
  method: string,
  path: string,
  body?: object | Blob,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const isFile = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body ? { 'content-type': isFile ? body.type : 'application/json' } : {}),
        ...headers,
      },
      body: isFile ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Driftline could not be reached. Check your connection and try again.');
  }

  // Some answers have no body, or are an error page from a server in between.
  const data = (await response.json().catch(() => null)) as { message?: string } | null;
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? 'Something went wrong. Try again.');
  }
  return data;
}

export async function signUp(input: { name: string; email: string; password: string }) {
  await request('POST', '/api/auth/sign-up/email', input);
}

export async function logIn(input: { email: string; password: string }) {
  await request('POST', '/api/auth/sign-in/email', input);
}

export async function getFeatures(): Promise<Features> {
  return featuresSchema.parse(await request('GET', '/api/features'));
}

/** Sends an email with a link. The answer is the same when there is no such account. */
export async function askForNewPassword(email: string) {
  await request('POST', '/api/auth/request-password-reset', { email });
}

export async function setNewPassword(token: string, newPassword: string) {
  await request('POST', '/api/auth/reset-password', { token, newPassword });
}

/** A guest account: no email, no password. The cookie is set like after a login. */
export async function enterAsGuest() {
  await request('POST', '/api/auth/sign-in/anonymous', {});
}

export async function logOut() {
  await request('POST', '/api/auth/sign-out', {});
}

/** The apps that you connected, and the address to give to a new one. */
export async function getConnections(): Promise<ConnectionList> {
  return connectionListSchema.parse(await request('GET', '/api/connections'));
}

export async function disconnectApp(connectionId: string) {
  await request('DELETE', `/api/connections/${encodeURIComponent(connectionId)}`);
}

/** The name that an app gave itself. */
export async function getAppName(clientId: string): Promise<string> {
  const path = `/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`;
  const app = z.object({ client_name: z.string().optional() }).parse(await request('GET', path));
  return app.client_name || 'An app';
}

/** Allows or refuses what the app asked for. The answer is where the app wants to go on. */
export async function answerApp(question: string, isAllowed: boolean): Promise<string> {
  const body = { accept: isAllowed, oauth_query: question };
  const answer = await request('POST', '/api/auth/oauth2/consent', body);
  return z.object({ url: z.string() }).parse(answer).url;
}

/** The logged-in user, or null when nobody is logged in. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    return currentUserSchema.parse(await request('GET', '/api/me'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function getWorkspaces(): Promise<Workspace[]> {
  return workspaceListSchema.parse(await request('GET', '/api/workspaces'));
}

export async function createWorkspace(name: string): Promise<Workspace> {
  return workspaceSchema.parse(await request('POST', '/api/workspaces', { name }));
}

/** A workspace that is filled already, to try things out. */
export async function createExample(): Promise<Workspace> {
  return workspaceSchema.parse(await request('POST', '/api/example-workspace'));
}

export async function renameWorkspace(id: string, name: string): Promise<Workspace> {
  return workspaceSchema.parse(await request('PATCH', `/api/workspaces/${id}`, { name }));
}

export async function deleteWorkspace(id: string, confirmName: string) {
  await request('DELETE', `/api/workspaces/${id}`, { confirmName });
}

export async function getMembers(workspaceId: string): Promise<Member[]> {
  return memberListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/members`));
}

export async function changeRole(workspaceId: string, userId: string, choice: RoleChoice) {
  await request('PATCH', `/api/workspaces/${workspaceId}/members/${userId}`, choice);
}

/** The roles that owners made. The three built-in ones are not in this list. */
export async function getRoles(workspaceId: string): Promise<CustomRole[]> {
  return customRoleListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/roles`));
}

/** Makes a role, or changes it when there is an id. */
export async function saveRole(workspaceId: string, input: CustomRoleInput, id?: string) {
  const url = `/api/workspaces/${workspaceId}/roles`;
  if (id) await request('PUT', `${url}/${id}`, input);
  else await request('POST', url, input);
}

export async function deleteRole(workspaceId: string, id: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/roles/${id}`);
}

/** An empty title removes it. */
export async function changeJobTitle(workspaceId: string, userId: string, jobTitle: string) {
  await request('PUT', `/api/workspaces/${workspaceId}/members/${userId}/job-title`, { jobTitle });
}

/** Removes someone, or leaves the workspace when it is your own id. */
export async function removeMember(workspaceId: string, userId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/members/${userId}`);
}

export async function getInvites(workspaceId: string): Promise<Invite[]> {
  return inviteListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/invites`));
}

/** Returns the link to send. The API never shows it again. */
export type InviteLink = { link: string; isEmailed: boolean };

export async function createInvite(workspaceId: string, invite: NewInvite): Promise<InviteLink> {
  const answer = await request('POST', `/api/workspaces/${workspaceId}/invites`, invite);
  const { token, isEmailed } = newInviteAnswerSchema.parse(answer);
  // Browsers never send the part after # to a server, so the secret stays out of logs.
  return { link: `${window.location.origin}/invite#${token}`, isEmailed };
}

export async function revokeInvite(workspaceId: string, inviteId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/invites/${inviteId}`);
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  return invitePreviewSchema.parse(await request('POST', '/api/invites/preview', { token }));
}

export async function acceptInvite(token: string): Promise<Workspace> {
  return workspaceSchema.parse(await request('POST', '/api/invites/accept', { token }));
}

export async function getProjects(workspaceId: string): Promise<Project[]> {
  return projectListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/projects`));
}

export async function createProject(workspaceId: string, project: NewProject): Promise<Project> {
  const answer = await request('POST', `/api/workspaces/${workspaceId}/projects`, project);
  return projectSchema.parse(answer);
}

/** Send only what changes. A null date removes the due date. */
export async function changeProject(workspaceId: string, projectId: string, change: ProjectChange) {
  await request('PATCH', `/api/workspaces/${workspaceId}/projects/${projectId}`, change);
}

/** Null removes the picture. */
export async function changeProjectImage(
  workspaceId: string,
  projectId: string,
  image: string | null,
) {
  await request('PUT', `/api/workspaces/${workspaceId}/projects/${projectId}/image`, { image });
}

export async function deleteProject(workspaceId: string, projectId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/projects/${projectId}`);
}

export async function getTasks(workspaceId: string, projectId: string): Promise<Task[]> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/tasks`;
  return taskListSchema.parse(await request('GET', path));
}

/** Finds tasks in every project of the workspace. */
export async function searchTasks(workspaceId: string, text: string): Promise<FoundTask[]> {
  const path = `/api/workspaces/${workspaceId}/tasks?q=${encodeURIComponent(text)}`;
  return foundTaskListSchema.parse(await request('GET', path));
}

export async function createTask(
  workspaceId: string,
  projectId: string,
  task: NewTask,
): Promise<Task> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/tasks`;
  return taskSchema.parse(await request('POST', path, task));
}

/** Send only what changes. Null removes a date or the person. */
export async function changeTask(workspaceId: string, taskId: string, change: TaskChange) {
  await request('PATCH', `/api/workspaces/${workspaceId}/tasks/${taskId}`, change);
}

export async function moveTask(workspaceId: string, taskId: string, move: TaskMove) {
  await request('POST', `/api/workspaces/${workspaceId}/tasks/${taskId}/move`, move);
}

export async function deleteTask(workspaceId: string, taskId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/tasks/${taskId}`);
}

export async function addDependency(workspaceId: string, taskId: string, dependsOnId: string) {
  const path = `/api/workspaces/${workspaceId}/tasks/${taskId}/dependencies`;
  await request('POST', path, { dependsOnId });
}

export async function removeDependency(workspaceId: string, taskId: string, dependsOnId: string) {
  const path = `/api/workspaces/${workspaceId}/tasks/${taskId}/dependencies/${dependsOnId}`;
  await request('DELETE', path);
}

export async function getPullRequests(workspaceId: string, taskId: string): Promise<PullRequest[]> {
  const path = `/api/workspaces/${workspaceId}/tasks/${taskId}/pull-requests`;
  return pullRequestListSchema.parse(await request('GET', path));
}

export async function getGithub(workspaceId: string, projectId: string): Promise<GithubSetting> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/github`;
  return githubSettingSchema.parse(await request('GET', path));
}

export async function connectGithub(workspaceId: string, projectId: string) {
  await request('POST', `/api/workspaces/${workspaceId}/projects/${projectId}/github`);
}

export async function disconnectGithub(workspaceId: string, projectId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/projects/${projectId}/github`);
}

export async function getCalendar(workspaceId: string): Promise<CalendarSetting> {
  return calendarSettingSchema.parse(
    await request('GET', `/api/workspaces/${workspaceId}/calendar`),
  );
}

/** Returns the secret address, which nobody can see again. */
export async function createCalendar(workspaceId: string): Promise<string> {
  const answer = await request('POST', `/api/workspaces/${workspaceId}/calendar`);
  return newCalendarSchema.parse(answer).address;
}

export async function deleteCalendar(workspaceId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/calendar`);
}

/** Lets the AI write down a recording. */
export async function transcribe(
  workspaceId: string,
  projectId: string,
  recording: Blob,
): Promise<string> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/transcripts`;
  return transcriptSchema.parse(await request('POST', path, recording)).text;
}

export async function getComments(workspaceId: string, taskId: string): Promise<Comment[]> {
  const path = `/api/workspaces/${workspaceId}/tasks/${taskId}/comments`;
  return commentListSchema.parse(await request('GET', path));
}

export async function addComment(workspaceId: string, taskId: string, body: string) {
  await request('POST', `/api/workspaces/${workspaceId}/tasks/${taskId}/comments`, { body });
}

export async function editComment(workspaceId: string, commentId: string, body: string) {
  await request('PATCH', `/api/workspaces/${workspaceId}/comments/${commentId}`, { body });
}

export async function deleteComment(workspaceId: string, commentId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/comments/${commentId}`);
}

export async function getMessages(
  workspaceId: string,
  projectId: string,
  before?: string,
): Promise<MessagePage> {
  const query = before ? `?before=${before}` : '';
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/messages${query}`;
  return messagePageSchema.parse(await request('GET', path));
}

/** The last messages that mention you, in all projects. */
export async function getMentions(workspaceId: string): Promise<Mention[]> {
  return mentionListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/mentions`));
}

/** Safe to repeat: the API adds a message with the same id only once. */
export async function sendMessage(workspaceId: string, projectId: string, message: NewMessage) {
  await request('POST', `/api/workspaces/${workspaceId}/projects/${projectId}/messages`, message);
}

export async function deleteMessage(workspaceId: string, messageId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/messages/${messageId}`);
}

/** What the AI suggests, and what became of the last ones. */
export async function getSuggestions(workspaceId: string): Promise<SuggestionList> {
  const path = `/api/workspaces/${workspaceId}/suggestions`;
  return suggestionListSchema.parse(await request('GET', path));
}

export async function approveSuggestion(workspaceId: string, id: string, approval: Approval) {
  await request('POST', `/api/workspaces/${workspaceId}/suggestions/${id}/approve`, approval);
}

export async function refuseSuggestion(workspaceId: string, id: string) {
  await request('POST', `/api/workspaces/${workspaceId}/suggestions/${id}/refuse`);
}

/** Takes up to a minute, because the AI writes the plan now. Returns the suggestion's id. */
export async function makePlan(
  workspaceId: string,
  projectId: string,
  brief: Brief,
): Promise<string> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/plans`;
  return newSuggestionSchema.parse(await request('POST', path, brief)).suggestionId;
}

/** The documents of a project, the last changed one first. */
export async function getDocuments(
  workspaceId: string,
  projectId: string,
): Promise<DocumentInList[]> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/documents`;
  return documentListSchema.parse(await request('GET', path));
}

export async function getDocument(workspaceId: string, documentId: string): Promise<Document> {
  const path = `/api/workspaces/${workspaceId}/documents/${documentId}`;
  return documentSchema.parse(await request('GET', path));
}

/** Returns the new id. */
export async function createDocument(
  workspaceId: string,
  projectId: string,
  document: NewDocument,
): Promise<string> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/documents`;
  return newDocumentAnswerSchema.parse(await request('POST', path, document)).id;
}

export async function changeDocument(workspaceId: string, id: string, change: DocumentChange) {
  await request('PUT', `/api/workspaces/${workspaceId}/documents/${id}`, change);
}

export async function deleteDocument(workspaceId: string, id: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/documents/${id}`);
}

/** Puts a document into a folder, or takes it out with null. */
export async function moveDocument(workspaceId: string, id: string, folderId: string | null) {
  await request('PUT', `/api/workspaces/${workspaceId}/documents/${id}/folder`, { folderId });
}

/** Adds a file, such as a PDF. Returns the id of its document. */
export async function uploadFile(
  workspaceId: string,
  projectId: string,
  file: File,
  folderId: string | null,
): Promise<string> {
  const folder = folderId ? `?folderId=${folderId}` : '';
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/files${folder}`;
  // A file without a known type still needs one, or the API would read it as JSON.
  const body = file.type ? file : new Blob([file], { type: 'application/octet-stream' });
  const headers = { 'x-file-name': encodeURIComponent(file.name) };
  return newDocumentAnswerSchema.parse(await request('POST', path, body, headers)).id;
}

/** Where the browser can show or download the file itself. */
export function fileAddress(workspaceId: string, documentId: string, isDownload = false) {
  return `/api/workspaces/${workspaceId}/files/${documentId}${isDownload ? '?download' : ''}`;
}

export async function getFolders(workspaceId: string, projectId: string): Promise<Folder[]> {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/folders`;
  return folderListSchema.parse(await request('GET', path));
}

export async function createFolder(workspaceId: string, projectId: string, name: string) {
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/folders`;
  return folderSchema.parse(await request('POST', path, { name }));
}

export async function renameFolder(workspaceId: string, folderId: string, name: string) {
  await request('PATCH', `/api/workspaces/${workspaceId}/folders/${folderId}`, { name });
}

export async function deleteFolder(workspaceId: string, folderId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/folders/${folderId}`);
}

/** Takes up to a minute, because the AI reads the transcript now. */
export async function readMeeting(workspaceId: string, documentId: string, heldOn: string) {
  const path = `/api/workspaces/${workspaceId}/documents/${documentId}/read-meeting`;
  await request('POST', path, { heldOn });
}

export async function deleteDecision(workspaceId: string, decisionId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/decisions/${decisionId}`);
}

/** Finds tasks, messages, comments, documents and decisions by their words and meaning. */
export async function search(workspaceId: string, text: string): Promise<FoundList> {
  const path = `/api/workspaces/${workspaceId}/search?q=${encodeURIComponent(text)}`;
  return foundListSchema.parse(await request('GET', path));
}

/** Open tasks that may be the same as the one you are typing. */
export async function getSimilarTasks(
  workspaceId: string,
  projectId: string,
  title: string,
): Promise<SimilarTask[]> {
  const query = `title=${encodeURIComponent(title)}`;
  const path = `/api/workspaces/${workspaceId}/projects/${projectId}/similar-tasks?${query}`;
  return similarTaskListSchema.parse(await request('GET', path));
}

/** What happened between two moments, project by project. */
export async function getWeek(
  workspaceId: string,
  from: Date,
  to: Date,
  today: string,
): Promise<ProjectWeek[]> {
  const query = `from=${from.toISOString()}&to=${to.toISOString()}&today=${today}`;
  return weekSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/week?${query}`));
}

/** Lets the AI read messages that it could not read when they were written. */
export async function readChat(workspaceId: string, projectId: string) {
  await request('POST', `/api/workspaces/${workspaceId}/projects/${projectId}/read-chat`);
}

export async function switchAi(workspaceId: string, isEnabled: boolean) {
  await request('PUT', `/api/workspaces/${workspaceId}/ai`, { isEnabled });
}

/** How all projects are doing on this day, and which of your tasks need attention. */
export async function getRisk(workspaceId: string, today: string): Promise<Risk> {
  return riskSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/risk?today=${today}`));
}

export async function getAuditPage(workspaceId: string, before?: string): Promise<AuditPage> {
  const query = before ? `?before=${before}` : '';
  return auditPageSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/audit${query}`));
}

/** Send only what changes. A null image removes the photo. */
export async function changeProfile(change: Profile) {
  await request('POST', '/api/auth/update-user', change);
}

/** Null removes the logo. */
export async function changeLogo(workspaceId: string, logo: string | null) {
  await request('PUT', `/api/workspaces/${workspaceId}/logo`, { logo });
}
