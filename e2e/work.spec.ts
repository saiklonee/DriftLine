import { expect, test, type Page } from '@playwright/test';
import { createWorkspace, fillNameAndPassword, invite, signUp } from './people.js';

// The main path through Stages 2 to 4. Two people have the same project open. What one
// of them does has to appear on the screen of the other, without reloading.

test('two people plan a project together', async ({ browser }) => {
  const run = Date.now();
  const workspace = `Team ${run}`;

  const mia = await (await browser.newContext()).newPage();
  await signUp(mia, 'Mia Maker', `mia-${run}@example.com`);
  await createWorkspace(mia, workspace);
  const inviteLink = await invite(mia, `leo-${run}@example.com`);

  await mia.getByRole('link', { name: 'Projects', exact: true }).click();
  await mia.getByRole('button', { name: 'Create project' }).click();
  await mia.getByLabel('Name').fill('Launch');
  await mia.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();

  const addTask = mia.getByLabel('Add a task to To do');
  for (const title of ['Write the text', 'Print the flyer']) {
    await addTask.fill(title);
    await addTask.press('Enter');
    await expect(mia.getByRole('link', { name: title })).toBeVisible();
  }

  // The flyer waits for the text. The other way round would be a circle, so the text
  // finds no task that it can wait for.
  await mia.getByRole('link', { name: 'Print the flyer' }).click();
  const panel = mia.getByRole('dialog');
  await panel.getByRole('button', { name: 'Add a task it waits for' }).click();
  await mia.getByRole('option', { name: 'Write the text' }).click();
  await panel.getByRole('link', { name: 'Write the text' }).click();
  await expect(panel.getByRole('heading', { name: 'Holds up' })).toBeVisible();
  await panel.getByRole('button', { name: 'Add a task it waits for' }).click();
  await expect(mia.getByText('There is no other task it can wait for.')).toBeVisible();
  await mia.keyboard.press('Escape'); // the list of tasks
  await panel.getByRole('button', { name: 'Close' }).click();

  // The second person joins and opens the board.
  const leoContext = await browser.newContext();
  const leo = await leoContext.newPage();
  await leo.goto(inviteLink);
  await leo.getByRole('link', { name: 'Create an account' }).click();
  await fillNameAndPassword(leo, 'Leo Lens');
  await leo.getByRole('button', { name: 'Create account' }).click();
  await leo.getByRole('button', { name: `Join ${workspace}` }).click();
  await leo.goto(mia.url());
  await leo.getByRole('link', { name: 'Board' }).click();
  await mia.getByRole('link', { name: 'Board' }).click();

  // Each of them sees that the other one is there.
  await expect(mia.getByText('2 members, 2 here now')).toBeAttached();
  await expect(leo.getByText('2 members, 2 here now')).toBeAttached();

  // Leo is a member and may not give a task to Mia, until she makes Leo project manager.
  await column(leo, 'To do').getByRole('link', { name: 'Print the flyer' }).click();
  const leoPanel = leo.getByRole('dialog');
  await leoPanel.getByRole('button', { name: /^Assigned to Nobody yet/ }).click();
  await expect(leo.getByRole('menuitemradio', { name: 'Leo Lens' })).toBeVisible();
  await expect(leo.getByRole('menuitemradio', { name: 'Mia Maker' })).toHaveCount(0);
  await leo.keyboard.press('Escape'); // the menu
  await mia.getByRole('link', { name: 'Project settings' }).click();
  await mia.getByRole('button', { name: /^Project manager: Nobody yet/ }).click();
  await mia.getByRole('menuitemradio', { name: 'Leo Lens' }).click();
  await expect(leo.getByText('Managed by Leo Lens')).toBeVisible();
  await leoPanel.getByRole('button', { name: /^Assigned to Nobody yet/ }).click();
  await leo.getByRole('menuitemradio', { name: 'Mia Maker' }).click();
  await expect(leoPanel.getByRole('button', { name: /^Assigned to Mia Maker/ })).toBeVisible();
  await leoPanel.getByRole('button', { name: 'Close' }).click();
  await mia.goBack();

  // A card dragged on one screen moves on the other one.
  await drag(mia, 'Write the text', 'To do', 'In progress');
  await expect(column(mia, 'In progress').getByRole('link', { name: 'Write the text' })).toBeVisible();
  await expect(column(leo, 'In progress').getByRole('link', { name: 'Write the text' })).toBeVisible();

  // Mia expects the text a week after its due date. Leo sees the delay, and what it is for
  // the whole project. A week is five working days, whatever day it is today.
  await column(mia, 'In progress').getByRole('link', { name: 'Write the text' }).click();
  await panel.getByLabel('Due date', { exact: true }).fill(dayFromNow(10));
  await panel.getByLabel(/^Expected finish/).fill(dayFromNow(17));
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(column(leo, 'In progress').getByText('+5d')).toBeVisible();
  await leo.getByRole('link', { name: 'Health' }).click();
  await expect(leo.getByText('5 days late').first()).toBeVisible();

  // Leo loses the network. Mia goes on working, and Leo writes something too.
  await leo.getByRole('link', { name: 'Chat' }).click();
  await expect(leo.getByRole('heading', { name: 'No messages yet' })).toBeVisible();
  await leoContext.setOffline(true);
  const leoWrites = leo.getByLabel('Message in Launch');
  await leoWrites.fill('I am on a train');
  await leoWrites.press('Enter');
  await expect(leo.getByText('Sending…')).toBeVisible();

  await mia.getByRole('link', { name: 'Chat' }).click();
  const miaWrites = mia.getByLabel('Message in Launch');
  await miaWrites.fill('The text is almost done');
  await miaWrites.press('Enter');
  await expect(mia.getByText('The text is almost done')).toBeVisible();

  // Back online, both messages are on both screens. Exactly once.
  await leoContext.setOffline(false);
  for (const page of [leo, mia]) {
    await expect(page.getByText('I am on a train')).toHaveCount(1);
    await expect(page.getByText('The text is almost done')).toHaveCount(1);
  }
  await expect(leo.getByText('Sending…')).toHaveCount(0);

  // Mia mentions Leo, who is looking at another page. The bell tells Leo, and leads to it.
  await leo.getByRole('link', { name: 'Health' }).click();
  await miaWrites.pressSequentially('Can you print it, @le');
  await expect(mia.getByRole('option', { name: 'Leo Lens' })).toBeVisible();
  await miaWrites.press('Enter'); // picks the name
  await expect(miaWrites).toHaveValue('Can you print it, @Leo Lens ');
  await miaWrites.press('Enter'); // sends it
  await leo.getByRole('button', { name: 'Notifications, 1 new' }).click();
  await leo.getByRole('link', { name: /Mia Maker mentioned you in Launch/ }).click();
  await expect(leo.getByText('@Leo Lens', { exact: true })).toBeVisible();
  await expect(leo.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();

  // Closing the page is enough to leave.
  await leoContext.close();
  await expect(mia.getByText('2 members, 1 here now')).toBeAttached({ timeout: 15_000 });
});

function dayFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function column(page: Page, name: string) {
  return page.getByRole('region', { name });
}

/** Moves the mouse in steps, like a hand. A jump would not start a drag. */
async function drag(page: Page, title: string, from: string, to: string) {
  const link = column(page, from).getByRole('link', { name: title });
  await expect(link).toBeVisible();
  const card = await link.boundingBox();
  const target = await column(page, to).boundingBox();
  if (!card || !target) throw new Error('The card or the column is not on the screen');
  await page.mouse.move(card.x + 20, card.y + 10);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + 90, { steps: 15 });
  await page.mouse.up();
}
