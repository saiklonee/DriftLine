import { expect, it } from 'vitest';
import { findMentioned, splitMentions } from './mentions.js';

const people = ['Mia', 'Mia Maker', 'Tom (Design)', 'Zoë', '李雷'].map((name) => ({ name }));
const names = (text: string) => findMentioned(text, people).map((person) => person.name);

it.each([
  ['@Mia can you look?', ['Mia']],
  ['Ask @Mia Maker, or @Zoë!', ['Mia Maker', 'Zoë']],
  ['(@mia)', ['Mia']],
  ['@Tom (Design) has it', ['Tom (Design)']],
  ['@李雷 你好', ['李雷']],
  ['@Mia @Mia', ['Mia']],
  ['write to mail@mia.com', []],
  ['@Miami is warm', []],
  ['Mia is here', []],
  ['@Nobody', []],
  ['@', []],
])('"%s" mentions %j', (text, expected) => {
  expect(names(text)).toEqual(expected);
});

it('mentions both people with the same name', () => {
  const twins = [{ name: 'Sam', id: 1 }, { name: 'Sam', id: 2 }];
  expect(findMentioned('@Sam', twins)).toEqual(twins);
});

it('keeps every character of the text', () => {
  const text = 'Hi @Mia Maker,\nand @Zoë. See mail@mia.com';
  const parts = splitMentions(text, people.map((person) => person.name));
  expect(parts.map((part) => part.text).join('')).toBe(text);
  expect(parts.filter((part) => part.isMention).map((part) => part.text)).toEqual([
    '@Mia Maker',
    '@Zoë',
  ]);
});

it('has nothing to cut without people', () => {
  expect(splitMentions('Hi @Mia', [])).toEqual([{ text: 'Hi @Mia', isMention: false }]);
});
