import { expect, test } from '@playwright/test';
import { createWorkspace, fillNameAndPassword, invite, signUp } from './people.js';

// The main path through Stage 5: a brief becomes tasks, and a chat message becomes a new
// date. Both only after a person has approved it. fake-ai.ts plays the AI.

// Only a few accounts per minute can be made from one address, so this test has its own.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.5' } });

test('a brief becomes a plan, and a message in the chat moves it', async ({ browser }) => {
  const run = Date.now();
  const workspace = `Studio ${run}`;
  const mia = await (await browser.newContext()).newPage();
  await signUp(mia, 'Mia Maker', `mia-${run}@example.com`);
  await createWorkspace(mia, workspace);
  const inviteLink = await invite(mia, `leo-${run}@example.com`);
  const leo = await (await browser.newContext()).newPage();
  await leo.goto(inviteLink);
  await leo.getByRole('link', { name: 'Create an account' }).click();
  await fillNameAndPassword(leo, 'Leo Lens');
  await leo.getByRole('button', { name: 'Create account' }).click();
  await leo.getByRole('button', { name: `Join ${workspace}` }).click();

  // The AI is off until the owner turns it on.
  await mia.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(mia.getByText('The AI is off')).toBeVisible();
  await mia.getByRole('button', { name: 'Turn on the AI' }).click();
  await expect(mia.getByText('The AI is on')).toBeVisible();

  // The plan is only a proposal. Mia corrects it first, and the dates follow.
  await mia.getByRole('link', { name: 'Projects', exact: true }).click();
  await mia.getByRole('button', { name: 'Create project' }).click();
  await mia.getByLabel('Name').fill('Website');
  await mia.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
  await mia.getByRole('link', { name: 'Plan from a brief' }).click();
  await mia.getByLabel('Brief', { exact: true }).fill('We need a website for the shop, with photos.');
  await mia.getByLabel('First day of work').fill('2030-01-07');
  await mia.getByRole('button', { name: 'Make a plan' }).click();
  await expect(mia.getByText('No task exists yet.')).toBeVisible();
  await expect(mia.getByText('The last task ends on Jan 17, 2030')).toBeVisible();
  await mia.getByLabel('Working days for Draw the pages').fill('2');
  await expect(mia.getByText('The last task ends on Jan 16, 2030')).toBeVisible();
  await mia.getByRole('button', { name: 'Remove "Take the photos"' }).click();
  await mia.getByRole('button', { name: 'Create 3 tasks' }).click();
  await expect(mia.getByRole('link', { name: 'Build the website' })).toBeVisible();
  await expect(mia.getByText('0 of 3 done')).toBeVisible();

  // Leo writes in the chat, and both see what the AI makes of it. No task moves yet.
  await leo.goto(mia.url());
  await leo.getByRole('link', { name: 'Chat' }).click();
  await mia.getByRole('link', { name: 'Chat' }).click();
  await leo.getByLabel('Message in Website').fill('Build the website will be 3 days late');
  await leo.keyboard.press('Enter');
  const card = mia.getByRole('article', { name: /^Build the website may be finished on/ });
  await expect(card).toContainText('This also moves Go live.');
  await expect(card).toContainText('finished on Jan 21, 2030 instead of Jan 16, 2030');
  await expect(leo.getByRole('article')).toBeVisible();

  // Mia knows better: two days are enough. That is what is saved.
  await card.getByLabel('Expected finish').fill('2030-01-17');
  await expect(card).toContainText('finished on Jan 18, 2030');
  await card.getByRole('button', { name: 'Move it' }).click();
  const result = 'Mia Maker moved Build the website to Jan 17, 2030';
  await expect(mia.getByText(result)).toBeVisible();
  await expect(leo.getByText(result)).toBeVisible();
  await leo.getByRole('link', { name: 'Health' }).click();
  await expect(leo.getByText('2 days late').first()).toBeVisible();

  // The history says who approved it.
  await mia.getByRole('link', { name: 'Audit log' }).click();
  await expect(mia.getByText(/approved a suggestion from the AI: Build the website/)).toBeVisible();
});
