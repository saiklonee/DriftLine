import { expect, test } from '@playwright/test';
import { createWorkspace, signUp } from './people.js';

// The main path through Stage 6: a document, a meeting that becomes decisions and tasks, the
// search by meaning, the hint about a double task, and the summary of the week.

// Only a few accounts per minute can be made from one address, so this test has its own.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.6' } });

test('a meeting becomes decisions and tasks, and both are found again', async ({ page }) => {
  const run = Date.now();
  await signUp(page, 'Mia Maker', `mia-knows-${run}@example.com`);
  await createWorkspace(page, `Library ${run}`);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Turn on the AI' }).click();
  await expect(page.getByText('The AI is on')).toBeVisible();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel('Name').fill('Website');
  await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();

  // A document. HTML in it is only text, and a reload loses nothing that was typed.
  await page.getByRole('link', { name: 'Docs' }).click();
  await page.getByRole('link', { name: 'New document' }).click();
  await page.getByLabel('Title').fill('How we launch');
  await page
    .getByLabel('Text', { exact: true })
    .fill('# Before the launch\n\nThe owner **approves** it. <b>Not bold</b>');
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveValue('How we launch');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Before the launch' })).toBeVisible();
  await expect(page.getByText('<b>Not bold</b>')).toBeVisible();

  // A meeting. An idea is no decision, and nothing exists before Mia approves it.
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Docs' }).click();
  await page.getByRole('link', { name: 'Add a meeting' }).click();
  await page.getByLabel('Title').fill('Monday call');
  await page
    .getByLabel('Transcript', { exact: true })
    .fill(
      'Mia: We decided to pay the photographer after the launch.\n' +
        'Mia: Maybe we could move the launch.\n' +
        'Mia: I will book a second photographer.',
    );
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Find decisions and tasks' }).click();
  await expect(page.getByRole('heading', { name: 'Found in this meeting' })).toBeVisible();
  await page.getByRole('button', { name: 'Save 1 decision and 1 task' }).click();
  await expect(page.getByRole('heading', { name: 'Decided' })).toBeVisible();

  // Found by its meaning: none of these words stands in the decision.
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search this workspace').fill('when do pictures get paid');
  await page.getByRole('option', { name: /Pay the photographer after the launch/ }).click();
  await expect(page.getByRole('heading', { name: 'Monday call' })).toBeVisible();

  // Almost the same task a second time.
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Website' }).click();
  await page.getByLabel(/^Add a task to/).fill('Reserve a second photographer');
  await expect(page.getByText('Looks like Book a second photographer')).toBeVisible();

  await page.getByRole('link', { name: 'This week' }).click();
  await expect(page.getByRole('link', { name: 'Pay the photographer after the launch' })).toBeVisible();
});
