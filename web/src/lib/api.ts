import {
  currentUserSchema,
  workspaceListSchema,
  workspaceSchema,
  type CurrentUser,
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
