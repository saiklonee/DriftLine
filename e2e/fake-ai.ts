import { createServer } from 'node:http';

// Plays the AI service in the browser test, so that the test needs no key and always gets
// the same answer. It understands exactly two sentences, and has one plan.

const plan = [
  { title: 'Draw the pages', owner: null, days: 3, waits_for: [], fixed_day: null },
  { title: 'Build the website', owner: 1, days: 5, waits_for: [1], fixed_day: null },
  { title: 'Take the photos', owner: 2, days: 2, waits_for: [], fixed_day: null },
  { title: 'Go live', owner: 1, days: 1, waits_for: [2, 3], fixed_day: null },
];

type Entry = { quote: string; kind: string; task: number; days_late?: number; waits_for?: number };

function answer(question: string) {
  if (question.includes('\nBRIEF\n')) return { tasks: plan };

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
  const empty = { days_late: null, more_days: null, until: null, waits_for: null };
  return {
    found: news.flatMap((line, index) =>
      read(line).map((entry) => ({ message: index + 1, ...empty, ...entry })),
    ),
  };
}

createServer(async (request, response) => {
  let body = '';
  for await (const part of request) body += part;
  response.setHeader('content-type', 'application/json');
  // Playwright asks with GET whether this is running.
  if (request.method === 'GET') return response.end('{}');
  const { messages } = JSON.parse(body) as { messages: { content: string }[] };
  const content = JSON.stringify(answer(messages.at(-1)!.content));
  response.end(JSON.stringify({ choices: [{ message: { content } }] }));
}).listen(4010, '127.0.0.1');
