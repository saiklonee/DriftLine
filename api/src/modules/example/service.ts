import { randomUUID } from 'node:crypto';
import { addWorkdays, type CurrentUser, type Plan, type Workspace } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { withWorkspace } from '../../db/withWorkspace.js';
import { lockWorkspace, type Actor } from '../access.js';
import { createDocument } from '../documents/service.js';
import { acceptInvite, createInvite } from '../invites/service.js';
import { changeJobTitle } from '../members/service.js';
import { sendMessage } from '../messages/service.js';
import { changeImage, createProject } from '../projects/service.js';
import { saveFound, saveMeeting } from '../suggestions/create.js';
import { createPlannedTasks } from '../suggestions/planned-tasks.js';
import { approveSuggestion } from '../suggestions/service.js';
import { listTasks, moveTask } from '../tasks/service.js';
import { changeLogo, createWorkspace, deleteWorkspace } from '../workspaces/service.js';
import * as content from './content.js';
import { pictures } from './pictures.js';

// Fills a new workspace with an example. It uses the same functions as people do, so every
// rule holds here too, and the audit log is complete.

export async function createExample(me: CurrentUser, requestId: string): Promise<Workspace> {
  const actor = { userId: me.id, requestId };
  // A small shop for handmade crafts. "Kesar" is saffron.
  const workspace = await createWorkspace(actor, 'Kesar Crafts (example)');
  try {
    await fill(me, actor, workspace);
  } catch (error) {
    // Half an example only confuses people.
    await deleteWorkspace(actor, workspace.id, workspace.name);
    throw error;
  }
  return workspace;
}

async function fill(me: CurrentUser, actor: Actor, workspace: Workspace) {
  await changeLogo(actor, workspace.id, pictures.kesar);
  const { ananya, rohan, kavya } = content.people;
  for (const { job, ...person } of [ananya, rohan, kavya]) {
    const invite = { email: person.email, role: 'member' as const, customRoleId: null };
    const { token } = await createInvite(actor, workspace.id, me.name, invite);
    await acceptInvite({ ...person, image: null, isGuest: false }, actor.requestId, token);
    await changeJobTitle(actor, workspace.id, person.id, job);
  }

  const today = new Date().toISOString().slice(0, 10);
  const shop = await createProject(actor, workspace.id, {
    name: 'Online shop',
    dueOn: addWorkdays(today, 6),
  });
  const market = await createProject(actor, workspace.id, {
    name: 'Crafts fair',
    dueOn: addWorkdays(today, 25),
  });
  await changeImage(actor, workspace.id, shop.id, pictures.shop);
  await changeImage(actor, workspace.id, market.id, pictures.fair);
  // The work on the shop began six working days ago.
  const shopPlan = { startOn: addWorkdays(today, -6), tasks: content.shopTasks(me.id) };
  await addTasks(actor, workspace.id, shop.id, shopPlan);
  const marketPlan = { startOn: addWorkdays(today, 12), tasks: content.marketTasks(me.id) };
  await addTasks(actor, workspace.id, market.id, marketPlan);

  const tasks = await listTasks(me.id, workspace.id, shop.id);
  const [design, photos, payments, texts] = tasks;
  for (const task of [design!, photos!]) {
    await moveTask(actor, workspace.id, task.id, { status: 'done', afterId: null });
  }
  for (const task of [payments!, texts!]) {
    await moveTask(actor, workspace.id, task.id, { status: 'in_progress', afterId: null });
  }

  await createDocument(actor, workspace.id, shop.id, content.about);
  await addMeeting(actor, workspace.id, shop.id);

  async function say(person: { id: string }, body: string) {
    const id = randomUUID();
    const author = { userId: person.id, requestId: actor.requestId };
    await sendMessage(author, workspace.id, shop.id, { id, body });
    return id;
  }
  await say(rohan, 'The design is signed off, and the photos are in the shared folder.');
  await say(kavya, 'Great. The newsletter is written, I only need the link to the shop.');
  const messageId = await say(ananya, content.delayMessage);
  await addDelay(actor, { workspaceId: workspace.id, projectId: shop.id }, messageId, payments!);
  await say(
    kavya,
    `@${me.name} the card below Ananya's message shows what else would move. Can you decide?`,
  );
}

async function addTasks(actor: Actor, workspaceId: string, projectId: string, plan: Plan) {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const who = { ...access, userId: actor.userId, managerId: null };
    const place = { workspaceId, projectId };
    const [first, ...rest] = await createPlannedTasks(tx, actor, who, place, plan);
    await writeAudit(tx, first!, ...rest);
  });
}

/** A meeting whose decisions are approved already. */
async function addMeeting(actor: Actor, workspaceId: string, projectId: string) {
  const { kickoff, kickoffFound } = content;
  const documentId = await createDocument(actor, workspaceId, projectId, kickoff);
  const suggestionId = await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const place = { workspaceId, projectId };
    const about = { documentId, title: kickoff.title };
    const { id, entries } = await saveMeeting(tx, actor, place, about, kickoffFound);
    const [first, ...rest] = entries;
    await writeAudit(tx, first!, ...rest);
    return id;
  });
  const approval = { kind: 'meeting' as const, meeting: kickoffFound };
  await approveSuggestion(actor, workspaceId, suggestionId, approval);
}

/** What the AI would find in Ananya's message. It waits for a decision. */
async function addDelay(
  actor: Actor,
  place: { workspaceId: string; projectId: string },
  messageId: string,
  task: { id: string; dueOn: string | null },
) {
  await withWorkspace(actor.userId, place.workspaceId, async (tx) => {
    await lockWorkspace(tx, place.workspaceId);
    const found = {
      messageId,
      taskId: task.id,
      quote: content.delayMessage,
      proposal: { kind: 'delay' as const, expectedOn: addWorkdays(task.dueOn!, 3) },
    };
    const [first, ...rest] = await saveFound(tx, actor, place, found, content.people.ananya.id);
    await writeAudit(tx, first!, ...rest);
  });
}
