import { expect, test } from '@playwright/test';
import { createWorkspace, signUp } from './people.js';

// Docs with folders and files: a folder, files that are chosen and dropped, and a file that
// is moved into the folder and opened there.

test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.10' } });

const pdf = {
  name: 'Brand guide.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n'),
};
const notes = {
  name: 'Meeting notes.md',
  mimeType: 'text/markdown',
  buffer: Buffer.from('# Notes\n\nWe ship **Friday**.'),
};

test('files go into Docs and a folder keeps them in order', async ({ page }) => {
  const run = Date.now();
  await signUp(page, 'Fia Files', `fia-${run}@example.com`);
  await createWorkspace(page, `Archive ${run}`);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel('Name').fill('Website');
  await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('link', { name: 'Docs' }).click();

  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Design');
  await page.getByRole('button', { name: 'Make folder' }).click();
  await expect(page.getByRole('button', { name: /^Design/ })).toBeVisible();

  // Chosen with the button: a PDF stays a file, Markdown becomes a document.
  await page.locator('input[type=file]').setInputFiles([pdf, notes]);
  await expect(page.getByText('Files added')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Brand guide.pdf' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meeting notes', exact: true })).toBeVisible();

  // Dropped onto the page, like from the desktop.
  const dropped = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['logo'], 'Logo.png', { type: 'image/png' }));
    return transfer;
  });
  const target = page.getByRole('link', { name: 'Brand guide.pdf' });
  await target.dispatchEvent('drop', { dataTransfer: dropped });
  await expect(page.getByRole('link', { name: 'Logo.png' })).toBeVisible();

  // Moved into the folder, and opened from there.
  await page.getByRole('link', { name: 'Brand guide.pdf' }).hover();
  await page.getByRole('button', { name: 'Move Brand guide.pdf' }).click();
  await page.getByRole('menuitem', { name: 'Design' }).click();
  await expect(page.getByRole('link', { name: 'Brand guide.pdf' })).toBeHidden();
  await page.getByRole('button', { name: /^Design/ }).click();
  await expect(page.getByRole('heading', { name: 'Design' })).toBeVisible();
  await page.getByRole('link', { name: 'Brand guide.pdf' }).click();
  await expect(page.getByRole('link', { name: 'Download' })).toBeVisible();
  await expect(page.getByText('PDF, 9 bytes')).toBeVisible();
});
