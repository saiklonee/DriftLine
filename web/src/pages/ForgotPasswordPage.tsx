import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, linkStyle } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { useAfterLogin } from '../lib/after-login';
import { askForNewPassword } from '../lib/api';

export function ForgotPasswordPage() {
  const afterLogin = useAfterLogin();
  const ask = useMutation({ mutationFn: askForNewPassword });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ask.mutate(String(new FormData(event.currentTarget).get('email')));
  }

  return (
    <>
      <title>Forgot your password? | Driftline</title>
      {ask.isSuccess ? (
        <div role="status">
          <h1 className="heading text-[28px] leading-tight">Look at your email</h1>
          <p className="mt-3 leading-relaxed text-pretty wrap-anywhere text-muted">
            If <span className="font-medium text-ink">{ask.variables}</span> has an account, a link
            for a new password is on its way. It works for one hour. Look in the spam folder too.
          </p>
        </div>
      ) : (
        <>
          <h1 className="heading text-[28px] leading-tight">Forgot your password?</h1>
          <p className="mt-2 leading-relaxed text-pretty text-muted">
            We send you a link, and you choose a new one.
          </p>
          <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
            <TextField
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={afterLogin.email}
              required
            />
            <FormError error={ask.error} />
            <Button type="submit" size="large" isBusy={ask.isPending} className="mt-2">
              {ask.isPending ? 'Sending…' : 'Send the link'}
            </Button>
          </form>
        </>
      )}
      <p className="mt-6 text-muted">
        <Link to="/login" state={afterLogin} className={linkStyle}>
          Back to the login
        </Link>
      </p>
    </>
  );
}
