import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { parentPort } from 'node:worker_threads';
import * as ort from 'onnxruntime-web/wasm';
// The library loads this file by itself, but Vercel only takes along files that are named here.
import 'onnxruntime-web/ort-wasm-simd-threaded.mjs';

// The model in a thread of its own. It calculates without a pause, up to 0.15 seconds for a
// long text, and in the main thread every other request would have to wait for it.
//
// This is JavaScript and stands next to the model, because a thread starts from a file. So
// the same file works in development, in the tests and after the build.

// One thread inside the model. More need a setting that Vercel does not have.
ort.env.wasm.numThreads = 1;

let session;

/** Loads the model the first time it is needed. That takes about a third of a second. */
async function loadModel() {
  const model = await readFile(new URL('./all-MiniLM-L6-v2-q8.onnx', import.meta.url));
  return ort.InferenceSession.create(model);
}

/** Gets the numbers of the tokens, and gives back 384 numbers for each token. */
async function run(tokens) {
  session ??= await loadModel();
  const tensor = (values) =>
    new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);
  const output = await session.run({
    input_ids: tensor(tokens),
    attention_mask: tensor(tokens.map(() => 1)), // look at every token
    token_type_ids: tensor(tokens.map(() => 0)), // all of them belong to one text
  });
  return output.last_hidden_state.data;
}

parentPort.on('message', async ({ id, tokens }) => {
  try {
    parentPort.postMessage({ id, values: await run(tokens) });
  } catch (error) {
    parentPort.postMessage({ id, error: String(error) });
  }
});
