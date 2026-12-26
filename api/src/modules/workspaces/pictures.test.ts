import type { Member, Role } from '@driftline/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  PASSWORD,
  PICTURE,
  send,
  signUp,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
afterAll(closeAll);

const notPictures = [
  ['a link', 'https://example.com/track.png'],
  ['an SVG, which can contain code', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
  ['a web page', 'data:text/html;base64,PGgxPkhpPC9oMT4='],
  ['a picture that is too large', `data:image/png;base64,${'A'.repeat(100_000)}`],
];

describe('a profile photo', () => {
  const setPhoto = (person: Person, image: string | null) =>
    send('POST', '/api/auth/update-user', person.cookie, { image });
  const photoOf = async (person: Person) =>
    (await send('GET', '/api/me', person.cookie)).json().image;

  it('is shown to you and your teammates, until you remove it', async () => {
    const workspace = await create(sara, 'Faces');
    await addMember(workspace, sara, lee, 'member');
    const seenByLee = async () => {
      const response = await send('GET', `/api/workspaces/${workspace.id}/members`, lee.cookie);
      return response.json().find((member: Member) => member.userId === sara.id).image;
    };

    expect((await setPhoto(sara, PICTURE)).statusCode).toBe(200);
    expect(await photoOf(sara)).toBe(PICTURE);
    expect(await seenByLee()).toBe(PICTURE);

    expect((await setPhoto(sara, null)).statusCode).toBe(200);
    expect(await photoOf(sara)).toBeNull();
    expect(await seenByLee()).toBeNull();
  });

  it.each(notPictures)('cannot be %s', async (_, image) => {
    expect((await setPhoto(sara, image)).statusCode).toBe(400);
    expect(await photoOf(sara)).toBeNull();
  });

  it('is checked during sign-up too', async () => {
    const response = await send('POST', '/api/auth/sign-up/email', '', {
      name: 'Mallory',
      email: `${randomUUID()}@test.invalid`,
      password: PASSWORD,
      image: 'https://example.com/track.png',
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('a workspace logo', () => {
  const setLogo = (workspaceId: string, person: Person, logo: string | null) =>
    send('PUT', `/api/workspaces/${workspaceId}/logo`, person.cookie, { logo });

  it('is saved, survives a rename, and can be removed', async () => {
    const workspace = await create(sara, 'Logo');
    const url = `/api/workspaces/${workspace.id}`;
    const logo = async () => (await send('GET', url, sara.cookie)).json().logo;

    expect(await logo()).toBeNull();
    expect((await setLogo(workspace.id, sara, PICTURE)).statusCode).toBe(204);
    expect((await send('PATCH', url, sara.cookie, { name: 'New' })).json().logo).toBe(PICTURE);
    expect(await logo()).toBe(PICTURE);
    expect((await setLogo(workspace.id, sara, null)).statusCode).toBe(204);
    expect(await logo()).toBeNull();
  });

  it('is recorded, but the picture itself stays out of the audit log', async () => {
    const workspace = await create(sara, 'Recorded');
    await setLogo(workspace.id, sara, PICTURE);
    const { rows } = await rawSql(
      { workspaceId: workspace.id },
      `SELECT before, after FROM audit_log WHERE action = 'workspace.logo_changed'`,
    );
    expect(rows).toEqual([{ before: { hasLogo: false }, after: { hasLogo: true } }]);
  });

  it.each<[Role, number]>([
    ['admin', 204],
    ['member', 403],
  ])('%s: %i', async (role, status) => {
    const workspace = await create(sara, 'Who may change it');
    await addMember(workspace, sara, lee, role);
    expect((await setLogo(workspace.id, lee, PICTURE)).statusCode).toBe(status);
  });

  it.each(notPictures)('cannot be %s', async (_, logo) => {
    const workspace = await create(sara, 'Not a logo');
    expect((await setLogo(workspace.id, sara, logo)).statusCode).toBe(400);
  });
});
