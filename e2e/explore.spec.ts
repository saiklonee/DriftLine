import { expect, test } from '@playwright/test';

// Someone who only wants to look, such as a recruiter: no email and no password.

test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.11' } });

test('a visitor explores without an account, and can still make one', async ({ page }) => {
  // Opening the site while logged out leads to the login page, which then remembers the page.
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'Explore without an account' }).click();

  // The filled workspace opens in the chat, where the AI found a delay. Filling it takes a
  // few seconds, longer while the other tests run.
  await expect(page).toHaveURL(/\/p\/online-shop\/chat$/, { timeout: 20_000 });
  await expect(page.getByText('You are looking around as a guest.')).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();

  // Things that cost money or send emails are not offered to guests.
  await page.getByRole('link', { name: 'Members', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite' })).toBeHidden();

  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
});
