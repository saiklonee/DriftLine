import { readFile } from 'node:fs/promises';
import * as ort from 'onnxruntime-web/wasm';
import { toTokens } from './tokens.js';

// Turns a text into 384 numbers. Texts with a similar meaning get similar numbers. The
// model runs inside this server, so the text is sent to nobody. See api/model/README.md.

const DIMENSIONS = 384;

// One thread. More need a setting that Vercel does not have.
ort.env.wasm.numThreads = 1;

let session: Promise<ort.InferenceSession> | undefined;

/** Loads the model the first time it is needed. That takes about a third of a second. */
function loadModel() {
  session ??= readFile(new URL('../../model/all-MiniLM-L6-v2-q8.onnx', import.meta.url))
    .then((model) => ort.InferenceSession.create(model))
    .catch((error: unknown) => {
      session = undefined; // Try again the next time.
      throw error;
    });
  return session;
}

/** Off in the tests that are not about the search, because the model needs much memory. */
export function isMeaningOn() {
  return process.env.SEARCH_BY_MEANING !== 'off';
}

export async function embed(text: string): Promise<number[]> {
  const model = await loadModel();
  const tokens = toTokens(text);
  const tensor = (values: number[]) =>
    new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);
  const output = await model.run({
    input_ids: tensor(tokens),
    attention_mask: tensor(tokens.map(() => 1)), // look at every token
    token_type_ids: tensor(tokens.map(() => 0)), // all of them belong to one text
  });
  return average(output.last_hidden_state!.data as Float32Array, tokens.length);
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
