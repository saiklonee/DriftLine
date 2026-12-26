import { devices, expect, test, type Page } from '@playwright/test';

// The main path through Stage 1, as two people with two separate browsers.
// The API tests check each rule. This one checks that the parts work together.

test('an owner invites someone, who signs up and joins', async ({ browser }) => {
  // New addresses every time, so the test can run again on the same database.
  const run = Date.now();
  const workspace = `Test ${run}`;

  const owner = await (await browser.newContext()).newPage();
  await owner.goto('/sign-up');
  await owner.getByLabel('Email').fill(`owner-${run}@example.com`);
  await fillNameAndPassword(owner, 'Olivia Owner');
  await owner.getByRole('button', { name: 'Create account' }).click();

  await owner.getByRole('button', { name: 'New workspace' }).first().click();
  await owner.getByLabel('Name').fill(workspace);
  await owner.getByRole('button', { name: 'Create workspace' }).click();
  // The new folder drops into the list. Opening it shows its projects.
  await owner.getByRole('main').getByRole('link', { name: workspace }).click();
  await owner.getByRole('link', { name: 'Members', exact: true }).click();
  await owner.getByRole('button', { name: 'Invite', exact: true }).click();
  await owner.getByRole('dialog').getByLabel('Email').fill(`guest-${run}@example.com`);
  await owner.getByRole('button', { name: 'Create invite link' }).click();
  const inviteLink = await owner.getByLabel('Invite link').inputValue();
  // Closing a dialog gives the keyboard focus back to the button that opened it.
  await owner.keyboard.press('Escape');
  await expect(owner.getByRole('button', { name: 'Invite', exact: true })).toBeFocused();

  // The second person opens the link on a phone and has no account yet.
  const guest = await (await browser.newContext(devices['Pixel 7'])).newPage();
  await guest.goto(inviteLink);
  await guest.getByRole('link', { name: 'Create an account' }).click();
  await fillNameAndPassword(guest, 'Gus Guest');
  await guest.getByRole('button', { name: 'Create account' }).click();
  await guest.getByRole('button', { name: `Join ${workspace}` }).click();
  await expect(guest.getByRole('main').getByRole('link', { name: workspace })).toBeVisible();

  // The owner now sees the new member, and the audit log says how they came in.
  await owner.reload();
  await expect(owner.getByRole('button', { name: 'Gus Guest: member' })).toBeVisible();
  await owner.getByRole('link', { name: 'Audit log' }).click();
  await expect(owner.getByText(/joined/)).toBeVisible();
});

async function fillNameAndPassword(page: Page, name: string) {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Password', { exact: true }).fill('a long test password');
}
