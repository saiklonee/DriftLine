import { z } from 'zod';

/** What someone writes in a comment or in the chat. */
const bodySchema = z
  .string()
  .trim()
  .min(1, 'Write something first.')
  .max(2000, 'Use 2,000 characters or fewer.');

export const commentSchema = z.object({
  id: z.uuid(),
  authorId: z.string(),
  // Also there when the author has left the workspace.
  authorName: z.string(),
  body: z.string(),
  createdAt: z.coerce.date(),
  editedAt: z.coerce.date().nullable(),
});
export type Comment = z.infer<typeof commentSchema>;

export const commentListSchema = z.array(commentSchema);

// The body for both "add" and "edit".
export const commentBodySchema = z.object({ body: bodySchema });

export const messageSchema = commentSchema.omit({ editedAt: true }).extend({
  /** Who it mentions with "@Name", and the name as it stands in the text. */
  mentions: z.array(z.object({ userId: z.string(), name: z.string() })),
});
export type Message = z.infer<typeof messageSchema>;

export const messagePageSchema = z.object({
  /** Newest first. */
  messages: z.array(messageSchema),
  /** Send this back as `before` to get older messages. Null on the last page. */
  nextCursor: z.uuid().nullable(),
});
export type MessagePage = z.infer<typeof messagePageSchema>;

// The browser chooses the id, so sending a message twice adds it once.
export const newMessageSchema = z.object({ id: z.uuid(), body: bodySchema });
export type NewMessage = z.infer<typeof newMessageSchema>;

/** A message that mentions you. */
export const mentionSchema = messageSchema.omit({ mentions: true }).extend({ projectId: z.uuid() });
export type Mention = z.infer<typeof mentionSchema>;

export const mentionListSchema = z.array(mentionSchema);

export const messageQuerySchema = z.object({ before: z.uuid().optional() });
