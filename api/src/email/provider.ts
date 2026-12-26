// The only file that knows the email service. To use another one, change this file. Brevo
// sends 300 emails a day for free, so that is the most that all workspaces have together.

// Only the browser test sets another address: a small server that plays the service.
const ADDRESS = process.env.EMAIL_API_URL ?? 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 8_000;

/** Without a key the app works: people send invite links themselves. */
export function isEmailReady() {
  return Boolean(process.env.EMAIL_API_KEY && process.env.EMAIL_FROM);
}

export type Email = { to: string; subject: string; text: string; html: string };

/** Throws when the service did not take it. */
export async function sendEmail({ to, subject, text, html }: Email): Promise<void> {
  const response = await fetch(ADDRESS, {
    method: 'POST',
    headers: { 'api-key': process.env.EMAIL_API_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Driftline', email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Without the answer itself, because it can repeat the address.
  if (!response.ok) throw new Error(`The email service answered ${response.status}`);
}
