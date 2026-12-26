import { createHash, randomBytes } from 'node:crypto';

// Secrets that stand in a link: of an invite, and of a calendar.

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * The database keeps only this fingerprint, so a stolen copy of it contains no
 * working links. A fast hash is fine here: unlike a password, the token is 32
 * random bytes, so there is nothing to guess.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
