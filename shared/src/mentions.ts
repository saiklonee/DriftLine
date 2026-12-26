export type TextPart = { text: string; isMention: boolean };

/**
 * Cuts a text at every "@Name" of these people. "@Mia Maker, look" with Mia Maker in the
 * list gives "@Mia Maker" as a mention, and ", look" as normal text.
 *
 * A name only counts as a whole word, so neither "mail@mia.com" nor "@Miami" mentions
 * Mia. When there is a Mia and a Mia Maker, the longer name wins.
 */
export function splitMentions(text: string, names: string[]): TextPart[] {
  if (names.length === 0) return [{ text, isMention: false }];
  const choices = names
    .toSorted((one, other) => other.length - one.length)
    // A name may have signs with a meaning in a pattern, such as "Tom (Design)".
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  // \p{L} is any letter and \p{N} any digit, in every language.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(@(?:${choices}))(?![\\p{L}\\p{N}])`, 'giu');
  // With brackets in the pattern, split() keeps what it cut at, as every second part.
  return text
    .split(pattern)
    .map((part, index) => ({ text: part, isMention: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

/** The people that a text mentions. If two of them have the same name, it is both. */
export function findMentioned<Person extends { name: string }>(text: string, people: Person[]) {
  const mentioned = new Set(
    splitMentions(
      text,
      people.map((person) => person.name),
    )
      .filter((part) => part.isMention)
      .map((part) => part.text.slice(1).toLowerCase()),
  );
  return people.filter((person) => mentioned.has(person.name.toLowerCase()));
}
