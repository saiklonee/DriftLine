import {
  auditPageSchema,
  currentUserSchema,
  inviteListSchema,
  invitePreviewSchema,
  inviteTokenSchema,
  memberListSchema,
  projectListSchema,
  projectSchema,
  workspaceListSchema,
  workspaceSchema,
  type AuditPage,
  type CurrentUser,
  type Invite,
  type InvitePreview,
  type Member,
  type NewInvite,
  type NewProject,
  type Profile,
  type Project,
  type ProjectChange,
  type Role,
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

async function request(method: string, path: string, body?: object): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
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

export async function logOut() {
  await request('POST', '/api/auth/sign-out', {});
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

export async function renameWorkspace(id: string, name: string): Promise<Workspace> {
  return workspaceSchema.parse(await request('PATCH', `/api/workspaces/${id}`, { name }));
}

export async function deleteWorkspace(id: string, confirmName: string) {
  await request('DELETE', `/api/workspaces/${id}`, { confirmName });
}

export async function getMembers(workspaceId: string): Promise<Member[]> {
  return memberListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/members`));
}

export async function changeRole(workspaceId: string, userId: string, role: Role) {
  await request('PATCH', `/api/workspaces/${workspaceId}/members/${userId}`, { role });
}

/** Removes someone, or leaves the workspace when it is your own id. */
export async function removeMember(workspaceId: string, userId: string) {
  await request('DELETE', `/api/workspaces/${workspaceId}/members/${userId}`);
}

export async function getInvites(workspaceId: string): Promise<Invite[]> {
  return inviteListSchema.parse(await request('GET', `/api/workspaces/${workspaceId}/invites`));
}

/** Returns the link to send. The API never shows it again. */
export async function createInvite(workspaceId: string, invite: NewInvite): Promise<string> {
  const answer = await request('POST', `/api/workspaces/${workspaceId}/invites`, invite);
  const { token } = inviteTokenSchema.parse(answer);
  // Browsers never send the part after # to a server, so the secret stays out of logs.
  return `${window.location.origin}/invite#${token}`;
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
