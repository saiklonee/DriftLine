import { existsSync } from 'node:fs';

// Where the files of the search model are. Here, the code is in api/src/search or
// api/dist/search. Vercel puts it into api/search, so there the model is one folder closer.
// The names are written out, because Vercel looks for them to know which files to take along.

export function vocabularyFile(): URL {
  return firstThatExists(
    new URL('../../model/vocab.txt', import.meta.url),
    new URL('../model/vocab.txt', import.meta.url),
  );
}

export function workerFile(): URL {
  return firstThatExists(
    new URL('../../model/worker.mjs', import.meta.url),
    new URL('../model/worker.mjs', import.meta.url),
  );
}

function firstThatExists(...files: URL[]): URL {
  const found = files.find((file) => existsSync(file));
  if (!found) throw new Error(`The search model is missing: ${files.join(' or ')}`);
  return found;
}
