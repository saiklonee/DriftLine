import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createWorkspace, fillNameAndPassword, invite, signUp } from './people.js';

// The main path through Stage 7: GitHub calls with a real signature, a calendar app reads a
// link, an invite and a new password arrive by email, and a recording becomes a transcript.

// Only a few accounts per minute can be made from one address, so this test has its own.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.7' } });

/** Calls the address the way GitHub does. */
async function callFromGithub(address: string, secret: string, event: string, payload: object) {
  const body = JSON.stringify({ repository: { full_name: 'acme/shop' }, ...payload });
  const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const response = await fetch(address, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-hub-signature-256': signature,
    },
    body,
  });
  expect(response.status).toBe(204);
}

function pullRequest(state: 'open' | 'merged') {
  return {
    pull_request: {
      number: 5,
      title: 'New photos on the front page (T-1)',
      body: null,
      html_url: 'https://github.com/acme/shop/pull/5',
      state: state === 'open' ? 'open' : 'closed',
      draft: false,
      merged_at: state === 'open' ? null : '2027-01-07T10:00:00Z',
      updated_at: state === 'open' ? '2027-01-06T10:00:00Z' : '2027-01-07T10:00:00Z',
      head: { ref: 'photos' },
      user: { login: 'octocat' },
    },
  };
}

/** The link in the last email to this address. */
async function linkFromEmail(address: string): Promise<string> {
  let link: string | undefined;
  await expect(async () => {
    const response = await fetch(`http://127.0.0.1:4010/emails/${encodeURIComponent(address)}`);
    const { textContent = '' } = (await response.json()) as { textContent?: string };
    link = /http\S+/.exec(textContent)?.[0];
    expect(link).toBeTruthy();
  }).toPass();
  return link!;
}

async function openSettings(page: Page) {
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click();
}

test('GitHub finishes a task, and a calendar app shows the rest', async ({ page }) => {
  const run = Date.now();
  await signUp(page, 'Ida Integrates', `ida-${run}@example.com`);
  await createWorkspace(page, `Shop ${run}`);
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel('Name').fill('Website');
  await page.getByRole('dialog').getByLabel(/Due/).fill('2030-01-31');
  await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel(/^Add a task to/).fill('Take the photos');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Take the photos' })).toBeVisible();
  const projectAddress = page.url();

  // Connecting: the page changes by itself when GitHub calls for the first time.
  await page.goto(`${projectAddress}/settings`);
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
  const address = await page.getByRole('textbox', { name: 'Payload URL' }).inputValue();
  const secret = await page.getByRole('textbox', { name: 'Secret' }).inputValue();
  await callFromGithub(address, secret, 'ping', { zen: 'Keep it logically awesome.' });
  await expect(page.getByText('Connected to acme/shop')).toBeVisible();

  // An open pull request appears in the open task, without loading the page again.
  await page.goto(`${projectAddress}?task=1`);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Comments' })).toBeVisible();
  await callFromGithub(address, secret, 'pull_request', pullRequest('open'));
  const link = page.getByRole('link', { name: /New photos on the front page.*Open/ });
  await expect(link).toHaveAttribute('href', 'https://github.com/acme/shop/pull/5');

  // Merged: Driftline asks, and Ida decides.
  await callFromGithub(address, secret, 'pull_request', pullRequest('merged'));
  await expect(page.getByRole('link', { name: /New photos on the front page.*Merged/ })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: /^Suggestions/ }).click();
  await page.getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText('Approved by Ida Integrates')).toBeVisible();
  await page.getByRole('link', { name: 'Audit log' }).click();
  await expect(page.getByText(/approved a suggestion from GitHub/)).toBeVisible();

  // A calendar app has no login. It only knows the secret link.
  await openSettings(page);
  await page.getByRole('button', { name: 'Make a link' }).click();
  const calendar = await fetch(await page.getByRole('textbox', { name: 'Your calendar link' }).inputValue());
  expect(calendar.headers.get('content-type')).toContain('text/calendar');
  expect(await calendar.text()).toContain('SUMMARY:Website is due');
});

test('an invite and a new password arrive by email', async ({ page, browser }) => {
  const run = Date.now();
  await signUp(page, 'Eva Emails', `eva-${run}@example.com`);
  await createWorkspace(page, `Post ${run}`);
  const guest = `gil-${run}@example.com`;
  const shown = await invite(page, guest);
  expect(await linkFromEmail(guest)).toBe(shown);

  const other = await (await browser.newContext()).newPage();
  await other.setExtraHTTPHeaders({ 'x-forwarded-for': '192.0.2.8' });
  await other.goto(shown);
  await other.getByRole('link', { name: 'Create an account' }).click();
  await fillNameAndPassword(other, 'Gil Guest');
  await other.getByRole('button', { name: 'Create account' }).click();
  await other.getByRole('button', { name: `Join Post ${run}` }).click();
  await expect(other.getByRole('main').getByRole('link', { name: `Post ${run}` })).toBeVisible();

  // Gil forgets the password, on another computer.
  const forgetful = await (await browser.newContext()).newPage();
  await forgetful.setExtraHTTPHeaders({ 'x-forwarded-for': '192.0.2.9' });
  await forgetful.goto('/login');
  await forgetful.getByRole('link', { name: 'Forgot your password?' }).click();
  // The login page has an email field too. Wait, so the address is not typed into that one.
  await expect(forgetful.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await forgetful.getByLabel('Email').fill(guest);
  await forgetful.getByRole('button', { name: 'Send the link' }).click();
  await expect(forgetful.getByRole('heading', { name: 'Look at your email' })).toBeVisible();
  let link = '';
  await expect(async () => {
    link = await linkFromEmail(guest);
    expect(link).toContain('/reset-password#');
  }).toPass();
  await forgetful.goto(link);
  await forgetful.getByLabel('New password').fill('a brand new password');
  await forgetful.getByRole('button', { name: 'Save the password' }).click();
  await expect(forgetful.getByRole('heading', { name: 'Your password is changed' })).toBeVisible();

  // That ended the first session. The link works once, and the new password logs in.
  await other.reload();
  await expect(other.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await other.goto(link);
  await other.getByLabel('New password').fill('yet another password');
  await other.getByRole('button', { name: 'Save the password' }).click();
  await expect(other.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
  await forgetful.getByRole('link', { name: 'Log in' }).click();
  await forgetful.getByLabel('Email').fill(guest);
  await forgetful.getByLabel('Password', { exact: true }).fill('a brand new password');
  await forgetful.getByRole('button', { name: 'Log in' }).click();
  await expect(forgetful.getByRole('main').getByRole('link', { name: `Post ${run}` })).toBeVisible();
});

test('a recording becomes a transcript that you can correct', async ({ page }) => {
  const run = Date.now();
  await signUp(page, 'Rae Records', `rae-${run}@example.com`);
  await createWorkspace(page, `Radio ${run}`);
  await openSettings(page);
  await page.getByRole('button', { name: 'Turn on the AI' }).click();
  await expect(page.getByText('The AI is on')).toBeVisible();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel('Name').fill('Show');
  await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('link', { name: 'Docs' }).click();
  await page.getByRole('link', { name: 'Add a meeting' }).click();
  await page.getByLabel('Title').fill('Voice note');
  const file = (name: string, mimeType: string) => ({ name, mimeType, buffer: Buffer.from('sound') });
  await page.getByLabel('Recording').setInputFiles(file('notes.txt', 'text/plain'));
  await expect(page.getByRole('alert')).toContainText('no recording that we can read');
  await page.getByLabel('Recording').setInputFiles(file('note.m4a', 'audio/mp4'));
  const transcript = page.getByLabel('Transcript', { exact: true });
  await expect(transcript).toHaveValue(/We decided to open on Friday/);
  await transcript.fill('Rae: We decided to open on Friday.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Voice note' })).toBeVisible();
});
