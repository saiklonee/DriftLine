import { expect, it } from 'vitest';
import { toTokens } from './tokens.js';

// The numbers of "hello" and the others come from the vocabulary of the model.
const START = 101;
const END = 102;
const UNKNOWN = 100;

it('gives each known word its number, between a start and an end', () => {
  expect(toTokens('Hello world!')).toEqual([START, 7592, 2088, 999, END]);
});

it('does not care about capitals and accents', () => {
  expect(toTokens('CAFÉ')).toEqual(toTokens('cafe'));
});

it('cuts a word that it does not know into pieces', () => {
  expect(toTokens('embeddings')).toHaveLength(2 + 4); // em ##bed ##ding ##s
});

it('has one number for everything that it cannot read', () => {
  expect(toTokens('🦄')).toEqual([START, UNKNOWN, END]);
});

it('never gives more than the model can take', () => {
  expect(toTokens('word '.repeat(1000))).toHaveLength(256);
});
