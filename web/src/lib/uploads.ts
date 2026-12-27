import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MOST_DOCUMENT_CHARACTERS, MOST_FILE_BYTES } from '@driftline/shared';
import { createDocument, uploadFile } from './api';
import { queryKeys } from './queries';

/** One file that someone dropped or chose. */
export type Upload = {
  key: string;
  name: string;
  state: 'busy' | 'done' | 'failed';
  error?: string;
};

/** Text that people would rather edit here than download. */
const TEXT = /\.(md|markdown|txt)$/i;

/** Adds files to the Docs of a project. Text files become documents, the rest stay files. */
export function useUploads(workspaceId: string, projectId: string) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const queryClient = useQueryClient();

  function update(key: string, change: Partial<Upload>) {
    setUploads((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }

  async function addOne(file: File, folderId: string | null, key: string) {
    try {
      if (TEXT.test(file.name)) {
        const body = await file.text();
        if (body.length > MOST_DOCUMENT_CHARACTERS) {
          throw new Error('A document can have at most 50,000 characters.');
        }
        const title = file.name.replace(TEXT, '').trim().slice(0, 200) || 'Untitled';
        await createDocument(workspaceId, projectId, { kind: 'doc', title, body, folderId });
      } else {
        // Checked here too, so nobody waits for an upload that cannot work.
        if (file.size > MOST_FILE_BYTES) throw new Error('A file can be at most 4 MB.');
        await uploadFile(workspaceId, projectId, file, folderId);
      }
      update(key, { state: 'done' });
    } catch (error) {
      update(key, { state: 'failed', error: (error as Error).message });
    }
  }

  async function add(files: File[], folderId: string | null) {
    const added = files.map((file) => ({
      key: `${file.name}-${crypto.randomUUID()}`,
      name: file.name,
      state: 'busy' as const,
    }));
    setUploads((list) => [...list.filter(({ state }) => state !== 'done'), ...added]);
    // One after the other: a free database and a phone connection both like that better.
    for (const [index, file] of files.entries()) {
      await addOne(file, folderId, added[index]!.key);
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspaceId) });
  }

  return {
    uploads,
    add,
    clear: () => setUploads((list) => list.filter(({ state }) => state === 'busy')),
  };
}
