import { expect, test } from '@playwright/test';
import { signUp } from './people.js';

// Its own address, so that the login limit counts it alone.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.10' } });

test('a visitor tries the example and decides about a delay', async ({ page }) => {
  await signUp(page, 'Ana', `ana-${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Try an example' }).click();

  // It opens in the chat, where the card waits.
  await expect(page.getByText('The payment keys are late.', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: /^Move/ }).click();
  await expect(page.getByText(/approved|moved/i).first()).toBeVisible();

  await page.getByRole('link', { name: 'Health', exact: true }).click();
  await expect(page.getByText('Connect payments').first()).toBeVisible();
  await expect(page.getByText(/days? late/).first()).toBeVisible();
});

test('a part of the app that does not load gives a way out, not a white page', async ({ page }) => {
  await page.route(/SignedInApp/, (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'This page could not be shown' })).toBeVisible();
  await page.unroute(/SignedInApp/);
  await page.getByRole('button', { name: 'Load the page again' }).click();
  await expect(page).toHaveURL(/login/);
});
