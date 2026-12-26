import { z } from 'zod';
import { HttpError } from '../errors.js';

// The only file that knows the AI service. To use another one, change this file. Groq
// speaks the same language as OpenAI, so it is one normal web request.

// Only the browser test sets another address: a small server that plays the AI.
const ADDRESS = process.env.AI_API_URL ?? 'https://api.groq.com/openai/v1';
const MODEL = 'openai/gpt-oss-120b';
const LISTENING_MODEL = 'whisper-large-v3-turbo';
const TIMEOUT_MS = 45_000;

/** Not our fault and not the user's: trying again later helps. */
export class AiDownError extends HttpError {
  constructor(
    message: string,
    /** What really happened. For our own log, never for the user. */
    readonly code: string,
    /** It did answer, but nothing we can use. That costs as much as a good answer. */
    readonly isAnswered = false,
  ) {
    super(503, message);
  }
}

/** Without a key the app works, and the AI is off. */
export function isAiReady() {
  return Boolean(process.env.AI_API_KEY);
}

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export type Question<T> = {
  /** Our rules. */
  instructions: string;
  /** What people wrote. It is data, and never becomes a part of the instructions. */
  text: string;
  /** The form that the AI fills in. */
  answer: z.ZodType<T>;
};

/** Asks once, and gives back an answer that has the right form. Or throws AiDownError. */
export async function askAi<T>({ instructions, text, answer }: Question<T>): Promise<T> {
  const request = {
    model: MODEL,
    // Always the most likely answer. We want the same message to give the same result.
    temperature: 0,
    reasoning_effort: 'medium',
    max_completion_tokens: 6000,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: text },
    ],
    response_format: {
      type: 'json_schema',
      // "strict" means that the service cannot write anything that does not fit the form.
      json_schema: { name: 'answer', strict: true, schema: toJsonSchema(answer) },
    },
  };

  const response = await post('/chat/completions', JSON.stringify(request), 'application/json');

  // "strict" is a promise of someone else. We check the answer ourselves as well.
  try {
    const reply = replySchema.parse(await response.json());
    return answer.parse(JSON.parse(reply.choices[0]!.message.content));
  } catch {
    throw new AiDownError(
      'The AI gave an answer that makes no sense. Try again.',
      'wrong form',
      true,
    );
  }
}

/** Writes down what is said in a recording. */
export async function transcribe(recording: Buffer, fileName: string): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(recording)]), fileName);
  form.append('model', LISTENING_MODEL);
  const response = await post('/audio/transcriptions', form);
  try {
    return z.object({ text: z.string() }).parse(await response.json()).text.trim();
  } catch {
    throw new AiDownError('The AI gave an answer that makes no sense. Try again.', 'wrong form', true);
  }
}

/** One request. Throws AiDownError unless it was answered. */
async function post(path: string, body: string | FormData, contentType?: string) {
  let response: Response;
  try {
    response = await fetch(ADDRESS + path, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.AI_API_KEY}`,
        // For a form, fetch adds the right type itself.
        ...(contentType && { 'content-type': contentType }),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new AiDownError('The AI cannot be reached right now. Try again later.', String(error));
  }
  if (response.ok) return response;
  // Only the status goes to our log, because the rest can repeat what people wrote.
  throw new AiDownError(
    response.status === 429
      ? 'The AI has too much to do right now. Try again in a few minutes.'
      : 'The AI cannot be reached right now. Try again later.',
    `status ${response.status}`,
    // It tried, and could not do it.
    response.status === 400,
  );
}

function toJsonSchema(schema: z.ZodType) {
  const jsonSchema = z.toJSONSchema(schema);
  delete jsonSchema.$schema; // Only says which version it is.
  return jsonSchema;
}
