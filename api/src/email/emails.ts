import type { Email } from './provider.js';

// The two emails that Driftline sends.

export function inviteEmail(to: string, inviter: string, workspace: string, link: string): Email {
  return write({
    to,
    subject: `${inviter} invited you to ${workspace} on Driftline`,
    title: `Join ${workspace}`,
    body: `${inviter} invited you to work together in Driftline, where a team sees which tasks will slip, and why.`,
    button: 'Open the invite',
    link,
    note: 'The link works for 7 days, and only for this email address. If you do not know this person, you can ignore this email.',
  });
}

export function resetEmail(to: string, link: string): Email {
  return write({
    to,
    subject: 'Set a new password for Driftline',
    title: 'Set a new password',
    body: 'Someone asked for a new password for your account.',
    button: 'Choose a new password',
    link,
    note: 'The link works once, and for one hour. If it was not you, ignore this email. Your password stays as it is.',
  });
}

type Parts = {
  to: string;
  subject: string;
  title: string;
  body: string;
  button: string;
  link: string;
  note: string;
};

/** Email apps know only old HTML, and no style sheets. So the look is written on each line. */
function write({ to, subject, title, body, button, link, note }: Parts): Email {
  const font = "font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
  return {
    to,
    subject,
    text: `${title}\n\n${body}\n\n${button}: ${link}\n\n${note}\n`,
    html: `<!doctype html>
<html lang="en"><body style="margin:0;padding:40px 20px;background:#f6f6f7;${font}">
<div style="max-width:440px;margin:0 auto;padding:32px;background:#ffffff;border-radius:16px;color:#1c1c1f">
<p style="margin:0 0 24px;font-size:15px;font-weight:600">Driftline</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${escape(title)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6">${escape(body)}</p>
<a href="${escape(link)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#1c1c1f;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escape(button)}</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#66666e">${escape(note)}</p>
</div></body></html>`,
  };
}

/** Names are typed by people. In an email they must stay text, and never become a link. */
function escape(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
