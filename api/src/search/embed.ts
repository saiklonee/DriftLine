import { Worker } from 'node:worker_threads';
import { workerFile } from './model-files.js';
import { toTokens } from './tokens.js';

// Turns a text into 384 numbers. Texts with a similar meaning get similar numbers. The
// model runs inside this server, so the text is sent to nobody. See api/model/README.md.

const DIMENSIONS = 384;

type Answer = { id: number; values: Float32Array } | { id: number; error: string };
type Waiting = { resolve: (values: Float32Array) => void; reject: (error: Error) => void };

let worker: Worker | undefined;
let lastId = 0;
/** The questions that the model has not answered yet. */
const waiting = new Map<number, Waiting>();

/** Off in the tests that are not about the search, because the model needs much memory. */
export function isMeaningOn() {
  return process.env.SEARCH_BY_MEANING !== 'off';
}

export async function embed(text: string): Promise<number[]> {
  const tokens = toTokens(text);
  return average(await askModel(tokens), tokens.length);
}

function askModel(tokens: number[]): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    worker ??= startWorker();
    const id = (lastId += 1);
    waiting.set(id, { resolve, reject });
    // The program stays alive while someone waits for an answer, and only then.
    worker.ref();
    worker.postMessage({ id, tokens });
  });
}

function startWorker() {
  const started = new Worker(workerFile());
  started.on('message', (answer: Answer) => {
    const question = waiting.get(answer.id);
    waiting.delete(answer.id);
    if (waiting.size === 0) started.unref();
    if ('error' in answer) question?.reject(new Error(answer.error));
    else question?.resolve(answer.values);
  });
  // The thread is gone, for example because the memory was full. The next question starts a
  // new one.
  started.on('error', (error) => {
    worker = undefined;
    for (const { reject } of waiting.values()) reject(error as Error);
    waiting.clear();
  });
  return started;
}

/** The model gives 384 numbers for each token. The text gets their average, with length 1,
    so that two texts can be compared by the angle between them. */
function average(values: Float32Array, tokenCount: number): number[] {
  const sums = new Array<number>(DIMENSIONS).fill(0);
  for (let index = 0; index < tokenCount * DIMENSIONS; index += 1) {
    sums[index % DIMENSIONS]! += values[index]!;
  }
  const length = Math.hypot(...sums);
  return sums.map((sum) => sum / length);
}
