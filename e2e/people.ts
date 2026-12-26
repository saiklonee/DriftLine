import type { Page } from '@playwright/test';

// Steps that more than one browser test needs.

export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Email').fill(email);
  await fillNameAndPassword(page, name);
  await page.getByRole('button', { name: 'Create account' }).click();
}

export async function fillNameAndPassword(page: Page, name: string) {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Password', { exact: true }).fill('a long test password');
}

/** Creates a workspace on the first page and opens it. */
export async function createWorkspace(page: Page, name: string) {
  await page.getByRole('button', { name: 'New workspace' }).first().click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Create workspace' }).click();
  // The new folder drops into the list. Opening it shows its projects.
  await page.getByRole('main').getByRole('link', { name }).click();
}

/** Invites someone and gives back the link they have to open. */
export async function invite(page: Page, email: string) {
  await page.getByRole('link', { name: 'Members', exact: true }).click();
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Email').fill(email);
  await page.getByRole('dialog').getByRole('button', { name: 'Invite' }).click();
  const link = await page.getByRole('textbox', { name: 'Invite link' }).inputValue();
  await page.keyboard.press('Escape');
  return link;
}
