import { setTimeout as wait } from 'node:timers/promises';
import { askAboutDelays, checkAnswer, type Answer, type Chat } from '../ai/find-delays.js';
import { AiDownError, isAiReady } from '../ai/provider.js';
import { chatWith, messages, toExpected, today, type Expected } from './messages.js';
import { add, noScore, scoreOf } from './score.js';

// npm run ai:measure            the 70 messages for improving the instructions
// npm run ai:measure -- final   the 30 that were kept back
//
// Sends each message to the real AI, with the same code as the app, and counts.

const WAIT_MS = 15_000;
const MOST_TRIES = 12;

const isFinal = process.argv[2] === 'final';
if (!isAiReady()) {
  console.error('AI_API_KEY is missing. Put it into .env.');
  process.exit(1);
}

const chosen = messages.filter((message) => message.forFinal === isFinal);
const scores = new Map<string, typeof noScore>();
let allRight = 0;
let asked = 0;

for (const message of chosen) {
  const chat = chatWith(message);
  const answer = await askPatiently(chat);
  if (!answer) break; // the results until here still count
  asked += 1;
  const found = checkAnswer(answer, chat, today).map(toExpected);
  const score = scoreOf(message.expect, found);

  scores.set(message.kind, add(scores.get(message.kind) ?? noScore, score));
  if (score.wrong + score.missed === 0) {
    allRight += 1;
  } else {
    console.log(`${message.kind}: ${message.said}`);
    console.log(`   should be ${show(message.expect)}, was ${show(found)}\n`);
  }
}

const total = [...scores.values()].reduce(add, noScore);
console.table(Object.fromEntries([...scores, ['all', total]]));
console.log(`${allRight} of ${asked} messages were completely right.`);
if (asked < chosen.length) console.log(`${chosen.length - asked} were not asked.`);

/**
 * The free plan allows only some words per minute, so "too much" means: wait, and again.
 * Null when that does not help, for example because the requests of the day are used up.
 */
async function askPatiently(chat: Chat): Promise<Answer | null> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await askAboutDelays(chat);
    } catch (error) {
      if (!(error instanceof AiDownError)) throw error;
      if (error.isAnswered) {
        // The app would show nothing, so it counts as nothing.
        console.log(`The next answer could not be used (${error.code}).`);
        return { found: [] };
      }
      if (error.code !== 'status 429' || tries === MOST_TRIES) {
        console.error(`Stopped: ${error.code}`);
        return null;
      }
      await wait(WAIT_MS);
    }
  }
}

function show(entries: Expected[]) {
  if (entries.length === 0) return 'nothing';
  return entries
    .map((entry) =>
      'day' in entry
        ? `#${entry.task} until ${entry.day}`
        : `#${entry.task} waits for #${entry.waitsFor}`,
    )
    .join(' and ');
}
