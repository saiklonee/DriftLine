import { devices, expect, test } from '@playwright/test';
import { createWorkspace, fillNameAndPassword, invite, signUp } from './people.js';

// The main path through Stage 1, as two people with two separate browsers.
// The API tests check each rule. This one checks that the parts work together.

test('an owner invites someone, who signs up and joins', async ({ browser }) => {
  // New addresses every time, so the test can run again on the same database.
  const run = Date.now();
  const workspace = `Test ${run}`;

  const owner = await (await browser.newContext()).newPage();
  await signUp(owner, 'Olivia Owner', `owner-${run}@example.com`);
  await createWorkspace(owner, workspace);
  const inviteLink = await invite(owner, `guest-${run}@example.com`);
  // Closing a dialog gives the keyboard focus back to the button that opened it.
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

  // A job title says what someone does. It is not a role, so Gus stays a member.
  await owner.getByRole('button', { name: 'Gus Guest: member' }).click();
  await owner.getByRole('menuitem', { name: 'Add job title' }).click();
  await owner.getByRole('button', { name: 'Web designer' }).click();
  await owner.getByRole('button', { name: 'Save' }).click();
  await expect(owner.getByRole('listitem').filter({ hasText: 'Gus Guest' })).toContainText('Web designer');
  await expect(owner.getByRole('button', { name: 'Gus Guest: member' })).toBeVisible();

  // Gus may not see the history, until the owner makes a role for that and gives it to him.
  await guest.getByRole('main').getByRole('link', { name: workspace }).click();
  await guest.getByRole('button', { name: 'Open menu' }).click();
  await expect(guest.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Audit log' })).toBeHidden();
  await owner.getByRole('link', { name: 'Roles' }).click();
  await owner.getByRole('button', { name: 'New role' }).click();
  await owner.getByRole('textbox', { name: 'Name' }).fill('Team lead');
  await owner.getByRole('checkbox', { name: /See the audit log/ }).check();
  await owner.getByRole('button', { name: 'Create role' }).click();
  await expect(owner.getByText('Can see the audit log.')).toBeVisible();
  await owner.getByRole('link', { name: 'members page' }).click();
  await owner.getByRole('button', { name: 'Gus Guest: member' }).click();
  await owner.getByRole('menuitemradio', { name: /Team lead/ }).click();
  await expect(owner.getByRole('button', { name: 'Gus Guest: Team lead' })).toBeVisible();
  // It reaches Gus at once, without loading the page again.
  await expect(guest.getByRole('link', { name: 'Audit log' })).toBeVisible();

  await owner.getByRole('link', { name: 'Audit log' }).click();
  await expect(owner.getByText(/joined/)).toBeVisible();
  await expect(owner.getByText(/made the role Team lead/)).toBeVisible();
});
