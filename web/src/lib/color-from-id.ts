// No amber: in Driftline, amber means "late".
const colors = [
  '#4f6df0', // cobalt
  '#8b64e8', // violet
  '#1f9d96', // teal
  '#d8587f', // rose
  '#4a9a5c', // green
  '#6f7789', // slate
  '#2f93cf', // sky
  '#b955c4', // orchid
  '#cf5f4a', // brick
  '#7f9440', // olive
];

/** The same workspace or project always gets the same colour, and nothing has to
    be saved. Two of them can share one. */
export function colorFromId(id: string) {
  let sum = 0;
  for (const character of id) sum += character.charCodeAt(0);
  return colors[sum % colors.length]!;
}
