import { readFileSync } from 'node:fs';

// Cuts a text into the word pieces that the search model knows, and gives back their
// numbers. The model was trained with exactly this way of cutting (WordPiece, as in BERT).

/** The model reads no more than this at once, about 1,000 characters. */
const MOST_TOKENS = 256;

let numbers: Map<string, number> | undefined;

/** One word piece in each line. Its number is the number of the line. */
function vocabulary() {
  if (!numbers) {
    const file = new URL('../../model/vocab.txt', import.meta.url);
    const pieces = readFileSync(file, 'utf8').trimEnd().split('\n');
    numbers = new Map(pieces.map((piece, index) => [piece, index]));
  }
  return numbers;
}

export function toTokens(text: string): number[] {
  const known = vocabulary();
  const plain = text
    .normalize('NFD') // "é" becomes "e" and an accent, and the accent is dropped
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  // Each word, and each sign such as "." by itself.
  const words = plain.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const tokens = words.flatMap((word) => piecesOf(word, known));
  return [
    known.get('[CLS]')!, // "a text begins"
    ...tokens.slice(0, MOST_TOKENS - 2),
    known.get('[SEP]')!, // "it ends"
  ];
}

/** "standup" is not in the list, so it becomes "stand" and "##up". Longest piece first. */
function piecesOf(word: string, known: Map<string, number>): number[] {
  const pieces: number[] = [];
  let start = 0;
  while (start < word.length) {
    let end = word.length;
    let piece: number | undefined;
    while (end > start && piece === undefined) {
      const part = word.slice(start, end);
      piece = known.get(start === 0 ? part : `##${part}`);
      if (piece === undefined) end -= 1;
    }
    if (piece === undefined) return [known.get('[UNK]')!]; // a word we cannot read
    pieces.push(piece);
    start = end;
  }
  return pieces;
}
