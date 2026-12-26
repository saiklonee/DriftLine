import { z } from 'zod';

/** Vercel accepts requests up to 4.5 MB. */
export const MOST_RECORDING_BYTES = 4 * 1024 * 1024;

/** What the transcription service reads, and the ending it wants to see in the file name. */
export const recordingTypes: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
};

export const transcriptSchema = z.object({ text: z.string() });
export type Transcript = z.infer<typeof transcriptSchema>;
