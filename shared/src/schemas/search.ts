import { z } from 'zod';

export const searchKindSchema = z.enum(['task', 'message', 'comment', 'document', 'decision']);
export type SearchKind = z.infer<typeof searchKindSchema>;

export const searchQuerySchema = z.object({ q: z.string().trim().min(2).max(200) });

/** One result, with everything that a link to its source needs. */
export const foundSchema = z.object({
  kind: searchKindSchema,
  id: z.uuid(),
  /** The title of the task or document, or who wrote the message. */
  title: z.string(),
  /** The part of the text that fits best. */
  text: z.string(),
  projectName: z.string(),
  projectSlug: z.string(),
  /** For a task or its comment. */
  taskNumber: z.int().nullable(),
  /** For a document or a decision in it. */
  documentId: z.uuid().nullable(),
});
export type Found = z.infer<typeof foundSchema>;

export const foundListSchema = z.object({
  results: z.array(foundSchema),
  /** False when the model is not there. Then only the words were compared. */
  byMeaning: z.boolean(),
});
export type FoundList = z.infer<typeof foundListSchema>;

export const similarQuerySchema = z.object({ title: z.string().trim().min(1).max(200) });

/** An open task that may be the same one. */
export const similarTaskListSchema = z.array(z.object({ number: z.int(), title: z.string() }));
export type SimilarTask = z.infer<typeof similarTaskListSchema>[number];
