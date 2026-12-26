import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The secret of a connection, for the webhook settings of GitHub. It is calculated from our
 * own server secret, so it stands nowhere in the database, and we can show it again.
 */
export function secretOf(connectionId: string): string {
  return createHmac('sha256', process.env.BETTER_AUTH_SECRET!)
    .update(`github-webhook:${connectionId}`)
    .digest('hex');
}

/**
 * Did someone who knows the secret send exactly these bytes? GitHub puts the answer into
 * the header X-Hub-Signature-256.
 */
export function isSigned(connectionId: string, body: Buffer, signature: string): boolean {
  const expected = `sha256=${createHmac('sha256', secretOf(connectionId)).update(body).digest('hex')}`;
  const [one, other] = [Buffer.from(signature), Buffer.from(expected)];
  // A normal === stops at the first wrong letter. The time it takes would then tell an
  // attacker how many letters were right.
  return one.length === other.length && timingSafeEqual(one, other);
}
