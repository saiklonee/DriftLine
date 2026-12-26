import { recordingTypes } from '@driftline/shared';
import { transcribe } from '../../ai/provider.js';
import { HttpError } from '../../errors.js';
import type { Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { askForPerson } from '../suggestions/ask.js';

/**
 * Lets the AI write down a recording. Nothing is saved: the text goes back to the person,
 * who corrects it and saves it as a meeting. So there is nothing for the audit log.
 */
export async function listenTo(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  recording: Buffer,
  contentType: string,
): Promise<string> {
  const text = await askForPerson(
    actor,
    workspaceId,
    async (tx) => {
      await findProject(tx, workspaceId, projectId);
      // "audio/webm;codecs=opus" says more than we need.
      const ending = recordingTypes[contentType.split(';')[0]!.trim().toLowerCase()];
      if (!ending || recording.length === 0) {
        throw new HttpError(415, 'This file is no recording that we can read. Try MP3 or M4A.');
      }
      return `recording.${ending}`;
    },
    (fileName) => transcribe(recording, fileName),
  );
  if (text === '') throw new HttpError(422, 'Nobody says anything in this recording.');
  return text;
}
