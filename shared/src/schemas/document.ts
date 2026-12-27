import { z } from 'zod';
import { daySchema } from './project.js';

/** doc: something written by hand. meeting: a transcript that the AI can read. file: an
    uploaded file, such as a PDF or a picture. */
export const documentKindSchema = z.enum(['doc', 'meeting', 'file']);
export type DocumentKind = z.infer<typeof documentKindSchema>;

/** A file is kept in the database, and Vercel takes at most 4.5 MB in one request. */
export const MOST_FILE_BYTES = 4 * 1024 * 1024;

/** These open in the browser. Everything else is downloaded, so it can never run here. */
export const SHOWN_FILE_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
];

export const fileInfoSchema = z.object({
  /** The name it had on the computer of the person who added it. */
  name: z.string(),
  contentType: z.string(),
  size: z.int(),
});
export type FileInfo = z.infer<typeof fileInfoSchema>;

export const folderNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(60, 'Use 60 characters or fewer.');

export const folderSchema = z.object({ id: z.uuid(), name: z.string() });
export type Folder = z.infer<typeof folderSchema>;

export const folderListSchema = z.array(folderSchema);
export const newFolderSchema = z.object({ name: folderNameSchema });

/** Null takes it out of its folder. */
export const documentPlaceSchema = z.object({ folderId: z.uuid().nullable() });
export type DocumentPlace = z.infer<typeof documentPlaceSchema>;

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
  // Files are uploaded, not written.
  kind: z.enum(['doc', 'meeting']),
  /** Null for the top of the Docs page. */
  folderId: z.uuid().nullable().default(null),
  title: documentTitleSchema,
  body: bodySchema,
});
// Before the default, so that a document without a folder needs no `folderId: null`.
export type NewDocument = z.input<typeof newDocumentSchema>;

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
  folderId: z.uuid().nullable(),
  /** Only for kind "file". */
  file: fileInfoSchema.nullable(),
  createdBy: z.string(),
  updatedByName: z.string(),
  updatedAt: z.coerce.date(),
  decisions: z.array(decisionSchema),
});
export type Document = z.infer<typeof documentSchema>;

export const documentListSchema = z.array(
  documentSchema
    .pick({
      id: true,
      kind: true,
      title: true,
      folderId: true,
      file: true,
      createdBy: true,
      updatedByName: true,
      updatedAt: true,
    })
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
