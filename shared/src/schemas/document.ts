import { z } from 'zod';
import { daySchema } from './project.js';

/** doc: something written by hand. meeting: a transcript that the AI can read. */
export const documentKindSchema = z.enum(['doc', 'meeting']);
export type DocumentKind = z.infer<typeof documentKindSchema>;

export const MOST_DOCUMENT_CHARACTERS = 50_000;
/** The AI reads a transcript at once, and its free plan counts the words per minute. */
export const MOST_MEETING_CHARACTERS = 15_000;

const documentTitleSchema = z
  .string()
  .trim()
  .min(1, 'Enter a title.')
  .max(200, 'Use 200 characters or fewer.');
const bodySchema = z.string().max(MOST_DOCUMENT_CHARACTERS, 'Use 50,000 characters or fewer.');

export const newDocumentSchema = z.object({
  kind: documentKindSchema,
  title: documentTitleSchema,
  body: bodySchema,
});
export type NewDocument = z.infer<typeof newDocumentSchema>;

export const documentChangeSchema = z.object({
  title: documentTitleSchema,
  body: bodySchema,
  /** The version you started from. If someone saved a newer one, nothing is overwritten. */
  version: z.int(),
});
export type DocumentChange = z.infer<typeof documentChangeSchema>;

export const decisionSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  /** The words of the meeting that prove it. */
  quote: z.string(),
  /** Who approved it. */
  createdBy: z.string(),
  createdAt: z.coerce.date(),
});
export type Decision = z.infer<typeof decisionSchema>;

export const documentSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  kind: documentKindSchema,
  title: z.string(),
  body: z.string(),
  version: z.int(),
  createdBy: z.string(),
  updatedByName: z.string(),
  updatedAt: z.coerce.date(),
  decisions: z.array(decisionSchema),
});
export type Document = z.infer<typeof documentSchema>;

export const documentListSchema = z.array(
  documentSchema
    .pick({ id: true, kind: true, title: true, updatedByName: true, updatedAt: true })
    .extend({
      /** How it begins. */
      preview: z.string(),
      decisionCount: z.int(),
    }),
);
export type DocumentInList = z.infer<typeof documentListSchema>[number];

/** "By Friday" means another day in each week, so the AI must know when the meeting was. */
export const meetingDaySchema = z.object({ heldOn: daySchema });

export const newDocumentAnswerSchema = z.object({ id: z.uuid() });
