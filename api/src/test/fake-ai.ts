import { vi } from 'vitest';

// Plays the AI service. The tests then cost nothing and give the same result each time,
// and it can also do what the real one should never do.

const fetch = vi.spyOn(globalThis, 'fetch');

/** From now on, the AI fills in the form like this. */
export function answerWith(answer: unknown) {
  answerWithText(JSON.stringify(answer));
}

export function answerWithText(content: string) {
  fetch.mockImplementation(async () => Response.json({ choices: [{ message: { content } }] }));
}

/** From now on, the service answers with an error, or not at all. */
export function breakAi(status?: number) {
  fetch.mockImplementation(async () => {
    if (!status) throw new TypeError('fetch failed');
    return new Response('{}', { status });
  });
}

/** What the AI was asked, as one text for each question. */
export function questions(): string[] {
  return fetch.mock.calls.map(([, options]) => {
    const { messages } = JSON.parse(String(options?.body));
    return messages.at(-1).content;
  });
}

export function forgetQuestions() {
  fetch.mockClear();
}
