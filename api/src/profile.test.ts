import { randomUUID } from 'node:crypto';
import type { Member } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, closeAll, create, PASSWORD, send, signUp, type Person } from './test/http.js';

let sara: Person;
let lee: Person;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
afterAll(closeAll);

const setName = (person: Person, name: unknown) =>
  send('POST', '/api/auth/update-user', person.cookie, { name });
const nameOf = async (person: Person) => (await send('GET', '/api/me', person.cookie)).json().name;

const notNames = [
  ['empty', ''],
  ['only spaces', '   '],
  ['longer than 80 characters', 'a'.repeat(81)],
  ['not text', { first: 'Sara' }],
];

describe('your name', () => {
  it('can be changed, and your teammates see the new one', async () => {
    const workspace = await create(sara, 'Names');
    await addMember(workspace, sara, lee, 'member');

    expect((await setName(sara, '  Sara Lind ')).statusCode).toBe(200);
    expect(await nameOf(sara)).toBe('Sara Lind');
    expect(await nameOf(lee)).toBe('Lee');

    const members = await send('GET', `/api/workspaces/${workspace.id}/members`, lee.cookie);
    const seenByLee = members.json().find((member: Member) => member.userId === sara.id);
    expect(seenByLee.name).toBe('Sara Lind');
  });

  it.each(notNames)('cannot be %s', async (_, name) => {
    expect((await setName(lee, name)).statusCode).toBe(400);
    expect(await nameOf(lee)).toBe('Lee');
  });

  it.each(notNames)('cannot be %s at sign-up either', async (_, name) => {
    const email = `${randomUUID()}@test.invalid`;
    const response = await send('POST', '/api/auth/sign-up/email', '', {
      name,
      email,
      password: PASSWORD,
    });
    expect(response.statusCode).toBe(400);
  });

  it('cannot be changed without a login', async () => {
    expect((await send('POST', '/api/auth/update-user', '', { name: 'X' })).statusCode).toBe(401);
  });
});
