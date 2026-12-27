import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema.js';

// The workspace tables. Each row belongs to exactly one workspace.
// This file only describes columns. The row-level security policies that keep
// workspaces apart are plain SQL, in migrations/0001_row_level_security.sql and
// migrations/0006_work_row_level_security.sql, 0008_chat_row_level_security.sql,
// 0011_mentions_row_level_security.sql, 0015_custom_roles_row_level_security.sql,
// 0017_suggestions_row_level_security.sql, 0019_knowledge_row_level_security.sql and
// 0022_integrations_row_level_security.sql.

export const workspaceRole = pgEnum('workspace_role', ['owner', 'admin', 'member']);
// What an owner can switch on in a role of their own.
export const rolePower = pgEnum('role_power', [
  'tasks.assign',
  'projects.manage',
  'invites.manage',
  'discussion.moderate',
  'audit.read',
]);

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  // A small picture as text (see imageSchema), or null.
  logo: text('logo'),
  createdBy: text('created_by')
    .notNull()
    .references(() => user.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Set instead of deleting the row, so the audit history survives.
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  // Counts every change in the workspace: 1, 2, 3. A browser that saw change 41 and
  // hears that the last one is 43 knows that it missed two. See audit.ts.
  lastChange: bigint('last_change', { mode: 'number' }).notNull().default(0),
  // The owner lets the AI read the chat, and briefs. Off until then.
  isAiEnabled: boolean('ai_enabled').notNull().default(false),
});

// Roles that an owner made, such as "Team lead". Each one adds powers to a member.
export const customRoles = pgTable(
  'custom_roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    name: text('name').notNull(),
    powers: rolePower('powers').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The target of the links below, which carry the workspace too.
    unique('custom_roles_workspace_id_key').on(table.workspaceId, table.id),
    // "Team lead" and "team lead" would look like the same role.
    uniqueIndex('custom_roles_name_key').on(table.workspaceId, sql`lower(${table.name})`),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    role: workspaceRole('role').notNull(),
    customRoleId: uuid('custom_role_id'),
    // Only words, such as "Web designer". What someone may do comes from the role.
    jobTitle: text('job_title'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Also stops the same person joining a workspace twice.
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    // For "which workspaces am I in?", which searches by user.
    index('workspace_members_user_id_idx').on(table.userId),
    foreignKey({
      name: 'workspace_members_custom_role_fk',
      columns: [table.workspaceId, table.customRoleId],
      foreignColumns: [customRoles.workspaceId, customRoles.id],
    }),
    // Someone with a custom role is a member. Owners and admins have no use for one.
    check(
      'workspace_members_custom_role_is_member',
      sql`${table.customRoleId} IS NULL OR ${table.role} = 'member'`,
    ),
  ],
);

export const invites = pgTable(
  'invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    email: text('email').notNull(),
    role: workspaceRole('role').notNull(),
    customRoleId: uuid('custom_role_id'),
    // Only the hash. The real token exists only in the link we hand out.
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: text('invited_by')
      .notNull()
      .references(() => user.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    index('invites_workspace_id_idx').on(table.workspaceId),
    check('invites_role_not_owner', sql`${table.role} <> 'owner'`),
    foreignKey({
      name: 'invites_custom_role_fk',
      columns: [table.workspaceId, table.customRoleId],
      foreignColumns: [customRoles.workspaceId, customRoles.id],
    }),
    check(
      'invites_custom_role_is_member',
      sql`${table.customRoleId} IS NULL OR ${table.role} = 'member'`,
    ),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    actorUserId: text('actor_user_id')
      .notNull()
      .references(() => user.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    // Empty when something is created (no before) or removed (no after).
    before: jsonb('before'),
    after: jsonb('after'),
    // The project it happened in, if any. Empty for older rows and for changes to
    // the workspace itself.
    projectId: uuid('project_id'),
    // The number of this change in its workspace (see workspaces.last_change).
    // Empty for rows from before live updates existed.
    seq: bigint('seq', { mode: 'number' }),
    requestId: text('request_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The audit page reads one workspace, newest first.
    index('audit_log_workspace_created_idx').on(table.workspaceId, table.createdAt, table.id),
    // For "what happened after change 41?". It also proves that no number repeats.
    unique('audit_log_workspace_seq_key').on(table.workspaceId, table.seq),
    foreignKey({
      name: 'audit_log_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
  ],
);

// Projects, tasks, links between tasks, and comments.
//
// Postgres does not apply row-level security when it checks a foreign key. A link
// with only an id could therefore point into another workspace. So links between
// these tables carry the workspace_id as well, and both parts must match. That is
// what the unique(workspace_id, ..., id) lines are for: a link needs a unique target.

export const taskStatus = pgEnum('task_status', ['todo', 'in_progress', 'done']);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    name: text('name').notNull(),
    // The readable part of the address, unique inside its workspace.
    slug: text('slug').notNull(),
    // A small picture as text (see imageSchema), or null.
    image: text('image'),
    dueOn: date('due_on'),
    // The project manager, who assigns the tasks of this project.
    managerId: text('manager_id'),
    // Hands out task numbers: 1, 2, 3 in each project.
    nextTaskNumber: integer('next_task_number').notNull().default(1),
    // The AI has read the chat up to the change with this number (see audit_log.seq).
    aiReadTo: bigint('ai_read_to', { mode: 'number' }).notNull().default(0),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    unique('projects_workspace_id_key').on(table.workspaceId, table.id),
    unique('projects_workspace_slug_key').on(table.workspaceId, table.slug),
    // Only a member can be the manager, just like the assignee of a task.
    foreignKey({
      name: 'projects_manager_fk',
      columns: [table.workspaceId, table.managerId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }),
  ],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: taskStatus('status').notNull().default('todo'),
    assigneeId: text('assignee_id'),
    // Days without a time, so "due Friday" is Friday for everyone.
    startOn: date('start_on'),
    dueOn: date('due_on'),
    // "It will be done on Thursday". The plan stays as it was, so the difference between
    // the two is the delay. The risk engine reads it (shared/src/risk.ts).
    expectedOn: date('expected_on'),
    // The place in its column. A moved card gets a number between its neighbours.
    position: doublePrecision('position').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    unique('tasks_workspace_id_key').on(table.workspaceId, table.id),
    unique('tasks_project_id_key').on(table.workspaceId, table.projectId, table.id),
    unique('tasks_project_number_key').on(table.workspaceId, table.projectId, table.number),
    foreignKey({
      name: 'tasks_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    // Only members can be assigned. It also means that a member who still has
    // tasks cannot be removed: the app must unassign them first, and record it.
    foreignKey({
      name: 'tasks_assignee_fk',
      columns: [table.workspaceId, table.assigneeId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }),
    index('tasks_assignee_idx').on(table.workspaceId, table.assigneeId),
    check('tasks_due_after_start', sql`${table.dueOn} >= ${table.startOn}`),
  ],
);

// One row means "task_id waits for depends_on_id".
export const taskDependencies = pgTable(
  'task_dependencies',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    // Part of both links below, so the two tasks are always in the same project.
    projectId: uuid('project_id').notNull(),
    taskId: uuid('task_id').notNull(),
    dependsOnId: uuid('depends_on_id').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Starts with the workspace, so a "this already exists" error can only be about
    // your own links. It would otherwise tell you about another workspace's.
    primaryKey({
      name: 'task_dependencies_pk',
      columns: [table.workspaceId, table.taskId, table.dependsOnId],
    }),
    foreignKey({
      name: 'task_dependencies_task_fk',
      columns: [table.workspaceId, table.projectId, table.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }),
    foreignKey({
      name: 'task_dependencies_depends_on_fk',
      columns: [table.workspaceId, table.projectId, table.dependsOnId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }),
    index('task_dependencies_project_idx').on(table.workspaceId, table.projectId),
    // Longer circles (A waits for B, B waits for A) are refused by the app.
    check('task_dependencies_not_itself', sql`${table.taskId} <> ${table.dependsOnId}`),
  ],
);

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    taskId: uuid('task_id').notNull(),
    // Not a link to the member: comments stay when their author leaves.
    authorId: text('author_id')
      .notNull()
      .references(() => user.id),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'comments_task_fk',
      columns: [table.workspaceId, table.taskId],
      foreignColumns: [tasks.workspaceId, tasks.id],
    }),
    index('comments_task_created_idx').on(table.workspaceId, table.taskId, table.createdAt),
  ],
);

// Project chat. A message can be deleted, but never rewritten: the database does not
// even let the app login change `body`. The AI quotes messages as proof (see suggestions).
export const messages = pgTable(
  'messages',
  {
    // Chosen by the browser. Sending the same message again after a lost answer
    // then finds the first one, instead of adding a second.
    id: uuid('id').notNull(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    // Starts with the workspace, for the same reason as in task_dependencies.
    primaryKey({ name: 'messages_pk', columns: [table.workspaceId, table.id] }),
    foreignKey({
      name: 'messages_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    index('messages_project_created_idx').on(
      table.workspaceId,
      table.projectId,
      table.createdAt,
      table.id,
    ),
  ],
);

// Who a message mentions with "@Name". The message itself stays plain text.
export const messageMentions = pgTable(
  'message_mentions',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    messageId: uuid('message_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    // As it stands in the text. The person may choose another name later.
    name: text('name').notNull(),
  },
  (table) => [
    // Starts like the search for "what mentions me?", so that one is fast as well.
    primaryKey({
      name: 'message_mentions_pk',
      columns: [table.workspaceId, table.userId, table.messageId],
    }),
    foreignKey({
      name: 'message_mentions_message_fk',
      columns: [table.workspaceId, table.messageId],
      foreignColumns: [messages.workspaceId, messages.id],
    }),
    index('message_mentions_message_idx').on(table.workspaceId, table.messageId),
  ],
);

export const documentKind = pgEnum('document_kind', ['doc', 'meeting', 'file']);

/** A folder on the Docs page of a project, such as "Design". There are no folders in folders. */
export const docFolders = pgTable(
  'doc_folders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    name: text('name').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('doc_folders_project_id_key').on(table.workspaceId, table.projectId, table.id),
    foreignKey({
      name: 'doc_folders_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    // "Design" and "design" would look like the same folder.
    uniqueIndex('doc_folders_name_key').on(
      table.workspaceId,
      table.projectId,
      sql`lower(${table.name})`,
    ),
  ],
);

// Notes of a project, and transcripts of meetings.
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    kind: documentKind('kind').notNull(),
    title: text('title').notNull(),
    // Markdown. The browser shows it without running any HTML in it. Empty for a file.
    body: text('body').notNull(),
    // Null when it is not in a folder.
    folderId: uuid('folder_id'),
    // Goes up by one with each save. Saving needs the number you started from, so two
    // people cannot overwrite each other without noticing.
    version: integer('version').notNull().default(1),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    unique('documents_project_id_key').on(table.workspaceId, table.projectId, table.id),
    foreignKey({
      name: 'documents_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    // Only a folder of the same project.
    foreignKey({
      name: 'documents_folder_fk',
      columns: [table.workspaceId, table.projectId, table.folderId],
      foreignColumns: [docFolders.workspaceId, docFolders.projectId, docFolders.id],
    }),
    index('documents_folder_idx').on(table.workspaceId, table.folderId),
  ],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

// The bytes of an uploaded file, apart from its document, so that lists of documents stay
// fast. They are deleted with the document, because they fill the database.
export const documentFiles = pgTable(
  'document_files',
  {
    documentId: uuid('document_id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    name: text('name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    data: bytea('data').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'document_files_document_fk',
      columns: [table.workspaceId, table.projectId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.projectId, documents.id],
    }),
    check('document_files_size', sql`${table.size} = octet_length(${table.data})`),
  ],
);

// What a meeting decided. A person approved each one, and the quote is the proof.
export const decisions = pgTable(
  'decisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    documentId: uuid('document_id').notNull(),
    text: text('text').notNull(),
    quote: text('quote').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'decisions_document_fk',
      columns: [table.workspaceId, table.projectId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.projectId, documents.id],
    }),
    index('decisions_document_idx').on(table.workspaceId, table.documentId),
  ],
);

export const searchKind = pgEnum('search_kind', [
  'task',
  'message',
  'comment',
  'document',
  'decision',
]);

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

// Everything the search can find, in pieces of about 1,000 characters. Our code never writes
// here, except for the embedding: triggers in Postgres do (see 0020_search.sql).
export const searchItems = pgTable(
  'search_items',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    kind: searchKind('kind').notNull(),
    itemId: uuid('item_id').notNull(),
    // 0 is the title. The text itself starts at 1.
    part: integer('part').notNull(),
    text: text('text').notNull(),
    // The words of the text without their endings, so "moved" also finds "move".
    words: tsvector('words')
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('english', text)`),
    // The meaning, as 384 numbers. Empty means: still to do (see search/fill.ts).
    embedding: vector('embedding', { dimensions: 384 }),
  },
  (table) => [
    primaryKey({
      name: 'search_items_pk',
      columns: [table.workspaceId, table.kind, table.itemId, table.part],
    }),
    foreignKey({
      name: 'search_items_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    index('search_items_todo_idx')
      .on(table.workspaceId)
      .where(sql`${table.embedding} IS NULL`),
  ],
);

export const suggestionKind = pgEnum('suggestion_kind', [
  'delay',
  'blocker',
  'plan',
  'meeting',
  'done',
]);
export const suggestionStatus = pgEnum('suggestion_status', [
  'pending',
  'approved',
  'refused',
  'replaced',
  'withdrawn',
]);

// What the AI or GitHub proposed, and what became of it. The app login can add rows and write down
// the decision. It cannot change what was proposed, or where it came from.
export const suggestions = pgTable(
  'suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    kind: suggestionKind('kind').notNull(),
    status: suggestionStatus('status').notNull().default('pending'),
    // The task it is about, and the message it comes from, if there is one.
    taskId: uuid('task_id'),
    messageId: uuid('message_id'),
    // The transcript that a meeting comes from.
    documentId: uuid('document_id'),
    // The connected app that reported it for a person, such as Claude.
    app: text('app'),
    // The words it comes from: a part of the message, the whole brief, the reason that the
    // app gave, or the title of the transcript or pull request.
    source: text('source').notNull(),
    // See `Proposal` in modules/suggestions/proposal.ts. `approved` is what a person made of it.
    proposal: jsonb('proposal').notNull(),
    approved: jsonb('approved'),
    // Who wrote the message or the brief, or connected GitHub or the app.
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: text('decided_by').references(() => user.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    // Reading the same message twice, for example after a crash, adds nothing.
    unique('suggestions_message_task_kind_key').on(
      table.workspaceId,
      table.messageId,
      table.taskId,
      table.kind,
    ),
    foreignKey({
      name: 'suggestions_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    foreignKey({
      name: 'suggestions_task_fk',
      columns: [table.workspaceId, table.projectId, table.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }),
    foreignKey({
      name: 'suggestions_message_fk',
      columns: [table.workspaceId, table.messageId],
      foreignColumns: [messages.workspaceId, messages.id],
    }),
    foreignKey({
      name: 'suggestions_document_fk',
      columns: [table.workspaceId, table.projectId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.projectId, documents.id],
    }),
    index('suggestions_status_created_idx').on(table.workspaceId, table.status, table.createdAt),
    // As text, because all new migrations run in one transaction, and Postgres does not
    // let that transaction use an enum value that it has just added.
    check(
      'suggestions_has_its_source',
      sql`(${table.kind}::text IN ('plan', 'meeting')) = (${table.taskId} IS NULL)
        AND (${table.kind}::text IN ('delay', 'blocker'))
          = (${table.messageId} IS NOT NULL OR ${table.app} IS NOT NULL)
        AND (${table.app} IS NULL OR (${table.kind}::text = 'delay' AND ${table.messageId} IS NULL))
        AND (${table.kind}::text = 'meeting') = (${table.documentId} IS NOT NULL)`,
    ),
  ],
);

// How often a workspace asked the AI on each day. It has a limit (see ai/usage.ts).
export const aiUsage = pgTable(
  'ai_usage',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    day: date('day').notNull(),
    calls: integer('calls').notNull(),
  },
  (table) => [primaryKey({ name: 'ai_usage_pk', columns: [table.workspaceId, table.day] })],
);

// A project that hears from a GitHub repository. Its webhook secret is not saved: it is
// calculated from the id (see modules/github/signature.ts).
export const githubConnections = pgTable(
  'github_connections',
  {
    // Part of the address that GitHub calls.
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    // Such as "acme/shop". Both are empty until GitHub calls for the first time.
    repository: text('repository'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    // GitHub's calls have the rights of this person.
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('github_connections_project_key').on(table.workspaceId, table.projectId),
    foreignKey({
      name: 'github_connections_project_fk',
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
  ],
);

export const pullRequestState = pgEnum('pull_request_state', ['draft', 'open', 'merged', 'closed']);

// One row for each task that a pull request mentions, such as "T-12".
export const taskPullRequests = pgTable(
  'task_pull_requests',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    projectId: uuid('project_id').notNull(),
    taskId: uuid('task_id').notNull(),
    repository: text('repository').notNull(),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    state: pullRequestState('state').notNull(),
    author: text('author').notNull(),
    // GitHub's own time. News can arrive in the wrong order, and older news is ignored.
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'task_pull_requests_pk',
      columns: [table.workspaceId, table.taskId, table.repository, table.number],
    }),
    foreignKey({
      name: 'task_pull_requests_task_fk',
      columns: [table.workspaceId, table.projectId, table.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }),
  ],
);

// The secret address that a calendar app reads. One for each person in each workspace.
export const calendarFeeds = pgTable(
  'calendar_feeds',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: text('user_id').notNull(),
    // Only the hash, like the token of an invite.
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'calendar_feeds_pk', columns: [table.workspaceId, table.userId] }),
    // Goes away together with the membership, so an old link never works again.
    foreignKey({
      name: 'calendar_feeds_member_fk',
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete('cascade'),
  ],
);
