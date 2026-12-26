import { createServer } from 'node:http';

// Plays the AI service and the email service in the browser test, so that the test needs no
// key and always gets the same answer. It understands exactly two sentences of a chat and two of a meeting, and
// has one plan.

const plan = [
  { title: 'Draw the pages', owner: null, days: 3, waits_for: [], fixed_day: null },
  { title: 'Build the website', owner: 1, days: 5, waits_for: [1], fixed_day: null },
  { title: 'Take the photos', owner: 2, days: 2, waits_for: [], fixed_day: null },
  { title: 'Go live', owner: 1, days: 1, waits_for: [2, 3], fixed_day: null },
];

type Entry = { quote: string; kind: string; task: number; days_late?: number; waits_for?: number };

function answer(question: string) {
  if (question.includes('\nBRIEF\n')) return { tasks: plan };

  if (question.includes('\nTRANSCRIPT\n')) return readTranscript(question);

  const numberOf = (title: string) =>
    Number(new RegExp(`^(\\d+)\\. ${title} \\(`, 'mi').exec(question)?.[1]);
  const news = question.split('NEW MESSAGES\n')[1]!.split('\n');
  const read = (line: string): Entry[] => {
    const late = /: ((.+) will be (\d+) days late)/.exec(line);
    if (late) {
      const [, quote = '', title = '', days] = late;
      return [{ quote, kind: 'delay', task: numberOf(title), days_late: Number(days) }];
    }
    const waits = /: ((.+) cannot start before (.+) is done)/.exec(line);
    if (waits) {
      const [, quote = '', title = '', other = ''] = waits;
      return [{ quote, kind: 'blocker', task: numberOf(title), waits_for: numberOf(other) }];
    }
    return [];
  };
  // Every field has to be there, like in the answers of the real one.
  const empty = { certainty: 'sure', days_late: null, more_days: null, until: null, waits_for: null };
  return {
    found: news.flatMap((line, index) =>
      read(line).map((entry) => ({ message: index + 1, ...empty, ...entry })),
    ),
  };
}

/** "We decided to …" is a decision, and "I will …" a task for the person who says it. */
function readTranscript(question: string) {
  const [before = '', transcript = ''] = question.split('\nTRANSCRIPT\n');
  const numberOf = (name: string) =>
    Number(new RegExp(`^(\\d+)\\. ${name}\\b`, 'm').exec(before)?.[1]) || null;
  const firstDay = /\d{4}-\d\d-\d\d/.exec(before)![0];
  const sentences = [...transcript.matchAll(/^(\w+): (We decided to|I will) ([^.\n]+)/gm)];
  const said = sentences.map(([, name = '', start = '', rest = '']) => ({
    name,
    start,
    quote: `${start} ${rest}`,
    words: rest[0]!.toUpperCase() + rest.slice(1),
  }));
  return {
    decisions: said
      .filter(({ start }) => start === 'We decided to')
      .map(({ words, quote }) => ({ text: words, quote })),
    tasks: said
      .filter(({ start }) => start === 'I will')
      .map(({ name, words, quote }) => ({ title: words, quote, owner: numberOf(name), due: firstDay })),
  };
}

type Email = { to: { email: string }[]; textContent: string };
/** The last email to each address. A test reads it at /emails/:address. */
const emails = new Map<string, Email>();

createServer(async (request, response) => {
  const url = request.url ?? '/';
  let body = '';
  for await (const part of request) body += part;
  response.setHeader('content-type', 'application/json');
  if (request.method === 'GET') {
    // Playwright asks for / to see whether this is running.
    return response.end(JSON.stringify(emails.get(decodeURIComponent(url.slice('/emails/'.length))) ?? {}));
  }
  if (url === '/emails') {
    const email = JSON.parse(body) as Email;
    emails.set(email.to[0]!.email, email);
    response.statusCode = 201;
    return response.end('{}');
  }
  if (url === '/audio/transcriptions') {
    // It hears the same two sentences in every recording.
    return response.end(JSON.stringify({ text: 'We decided to open on Friday. I will book the room.' }));
  }
  const { messages } = JSON.parse(body) as { messages: { content: string }[] };
  const content = JSON.stringify(answer(messages.at(-1)!.content));
  response.end(JSON.stringify({ choices: [{ message: { content } }] }));
}).listen(4010, '127.0.0.1');
