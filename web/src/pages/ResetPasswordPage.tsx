import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { Button, buttonStyle } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { ApiError, setNewPassword } from '../lib/api';
import { forgetUser } from '../lib/queries';

// The page behind the link in the email: /reset-password#code.
export function ResetPasswordPage() {
  const code = useLocation().hash.slice(1);
  const reset = useMutation({
    mutationFn: (password: string) => setNewPassword(code, password),
    // The API has ended all sessions, also the one of this browser.
    onSuccess: forgetUser,
  });
  // The form checks the length, so a "no" from the API is about the link.
  const isRefused = reset.error instanceof ApiError && reset.error.status === 400;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset.mutate(String(new FormData(event.currentTarget).get('password')));
  }

  if (code === '' || isRefused) {
    return (
      <Message
        title="This link does not work"
        text="It works once, and for one hour. Ask for a new one."
        action={{ to: '/forgot-password', name: 'Get a new link' }}
      />
    );
  }
  if (reset.isSuccess) {
    return (
      <Message
        title="Your password is changed"
        text="You are logged out everywhere. Log in with the new password."
        action={{ to: '/login', name: 'Log in' }}
      />
    );
  }
  return (
    <>
      <title>Set a new password | Driftline</title>
      <h1 className="heading text-[28px] leading-tight">Set a new password</h1>
      <p className="mt-2 text-muted">You will be logged out everywhere else.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          minLength={8}
          maxLength={128}
          required
        />
        <FormError error={reset.error} />
        <Button type="submit" size="large" isBusy={reset.isPending} className="mt-2">
          {reset.isPending ? 'Saving…' : 'Save the password'}
        </Button>
      </form>
    </>
  );
}

type MessageProps = { title: string; text: string; action: { to: string; name: string } };

function Message({ title, text, action }: MessageProps) {
  return (
    <div role="status">
      <title>{`${title} | Driftline`}</title>
      <h1 className="heading text-[28px] leading-tight">{title}</h1>
      <p className="mt-3 mb-7 leading-relaxed text-pretty text-muted">{text}</p>
      <Link to={action.to} className={buttonStyle({ size: 'large' })}>
        {action.name}
      </Link>
    </div>
  );
}
