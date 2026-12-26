import type { Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, create, PASSWORD, send, signUp, type Person } from '../test/http.js';
import { rawSql } from '../test/raw-sql.js';

// Emails are on in this file only. Better Auth looks at this once, when it is loaded.
vi.hoisted(() => {
  process.env.EMAIL_API_KEY = 'only-for-tests';
  process.env.EMAIL_FROM = 'hello@driftline.invalid';
});

type Sent = { to: { email: string }[]; subject: string; textContent: string; htmlContent: string };
const fetch = vi.spyOn(globalThis, 'fetch');
const sent = (): Sent[] => fetch.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));

let sara: Person;
beforeAll(async () => {
  sara = await signUp('Sara <b>');
});
beforeEach(() => {
  fetch.mockClear();
  fetch.mockImplementation(async () => new Response('{}', { status: 201 }));
});
afterAll(closeAll);

it('tells the web app that emails are on', async () => {
  expect((await send('GET', '/api/features')).json()).toEqual({ canSendEmail: true });
});

describe('an invite', () => {
  const invite = (workspace: Workspace, email: string) =>
    send('POST', `/api/workspaces/${workspace.id}/invites`, sara.cookie, { email, role: 'member' });

  it('is sent with its link, and names stay text', async () => {
    const workspace = await create(sara, 'Work & Co');
    const { token, isEmailed } = (await invite(workspace, 'new@test.invalid')).json();
    expect(isEmailed).toBe(true);
    const [address, options] = fetch.mock.calls[0]!;
    expect(address).toBe('https://api.brevo.com/v3/smtp/email');
    expect(options?.headers).toMatchObject({ 'api-key': 'only-for-tests' });
    const [email] = sent();
    expect(email).toMatchObject({
      sender: { name: 'Driftline', email: 'hello@driftline.invalid' },
      to: [{ email: 'new@test.invalid' }],
      subject: 'Sara <b> invited you to Work & Co on Driftline',
    });
    const link = `http://localhost:5173/invite#${token}`;
    expect(email!.textContent).toContain(link);
    expect(email!.htmlContent).toContain(`href="${link}"`);
    expect(email!.htmlContent).toContain('Sara &lt;b&gt; invited you');
    expect(email!.htmlContent).not.toContain('<b>');
  });

  it('still exists when the email does not work', async () => {
    const workspace = await create(sara, 'Work');
    fetch.mockImplementationOnce(async () => new Response('{}', { status: 500 }));
    const answer = await invite(workspace, 'new@test.invalid');
    expect([answer.statusCode, answer.json().isEmailed]).toEqual([201, false]);
    const preview = { token: answer.json().token };
    expect((await send('POST', '/api/invites/preview', '', preview)).statusCode).toBe(200);
  });

  it('is sent at most 20 times a day, also when invites are cancelled', async () => {
    const workspace = await create(sara, 'Busy');
    await rawSql(
      { userId: sara.id, workspaceId: workspace.id },
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at, revoked_at)
       SELECT $1::uuid, n || '@test.invalid', 'member', $1::text || '-' || n, $2, now() + interval '7 days', now()
       FROM generate_series(1, 19) AS n`,
      [workspace.id, sara.id],
    );
    expect((await invite(workspace, 'one@test.invalid')).json().isEmailed).toBe(true);
    expect((await invite(workspace, 'two@test.invalid')).json().isEmailed).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('a forgotten password', () => {
  const ask = (email: string) =>
    send('POST', '/api/auth/request-password-reset', '', { email });
  const reset = (token: string, newPassword: string) =>
    send('POST', '/api/auth/reset-password', '', { token, newPassword });
  const logIn = (email: string, password: string) =>
    send('POST', '/api/auth/sign-in/email', '', { email, password });

  async function codeFor(person: Person): Promise<string> {
    await ask(person.email);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    return /reset-password#(\S+)/.exec(sent().at(-1)!.textContent)![1]!;
  }

  it('can be replaced once with the link, and that ends all sessions', async () => {
    const lee = await signUp('Lee');
    const code = await codeFor(lee);
    expect(sent()[0]!.to).toEqual([{ email: lee.email }]);
    // A stolen copy of the database is not enough to use the link.
    const { rows } = await rawSql({}, 'SELECT identifier, value FROM verification');
    expect(JSON.stringify(rows)).not.toContain(code);

    expect((await reset(code, 'short')).statusCode).toBe(400);
    expect((await reset(code, 'a brand new password')).statusCode).toBe(200);
    expect((await send('GET', '/api/me', lee.cookie)).statusCode).toBe(401);
    expect((await logIn(lee.email, PASSWORD)).statusCode).toBe(401);
    expect((await logIn(lee.email, 'a brand new password')).statusCode).toBe(200);
    expect((await reset(code, 'and another password')).statusCode).toBe(400);
  });

  it('stops working after an hour', async () => {
    const lee = await signUp('Lee');
    const code = await codeFor(lee);
    await rawSql({}, `UPDATE verification SET expires_at = now() - interval '1 minute' WHERE value = $1`, [lee.id]);
    expect((await reset(code, 'a brand new password')).statusCode).toBe(400);
  });

  it('does not tell a stranger who has an account', async () => {
    const lee = await signUp('Lee');
    const [known, unknown] = [await ask(lee.email), await ask('nobody@test.invalid')];
    expect([unknown.statusCode, unknown.json()]).toEqual([known.statusCode, known.json()]);
    fetch.mockImplementation(async () => new Response('{}', { status: 500 }));
    const broken = await ask(lee.email);
    expect([broken.statusCode, broken.json()]).toEqual([known.statusCode, known.json()]);
  });
});
