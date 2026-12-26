import { randomBytes } from 'node:crypto';

/** "Café Acme!" becomes "cafe-acme". */
export function toSlug(name: string, fallback: string): string {
  const slug = name
    .normalize('NFKD') // splits é into e and an accent
    .replace(/\p{Mark}/gu, '') // drops the accent
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  // A name with no Latin letters or digits, such as "東京".
  return slug || fallback;
}

/** "acme" first, then something like "acme-3f9a1c" for when "acme" is taken. */
export function slugsToTry(name: string, fallback: string): string[] {
  const slug = toSlug(name, fallback);
  return [slug, `${slug}-${randomBytes(3).toString('hex')}`];
}
