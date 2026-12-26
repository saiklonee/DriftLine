import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { useAfterLogin } from '../lib/after-login';
import { logIn } from '../lib/api';
import { queryKeys } from '../lib/queries';

export function LoginPage() {
  const afterLogin = useAfterLogin();
  const queryClient = useQueryClient();
  const login = useMutation({
    mutationFn: logIn,
    // Ask who is logged in now. SignedOutLayout then moves on to the next page.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.currentUser }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    login.mutate({ email: String(form.get('email')), password: String(form.get('password')) });
  }

  return (
    <>
      <title>Log in to Driftline</title>
      <h1 className="heading text-[28px] leading-tight">Log in</h1>
      <p className="mt-2 text-muted">See what will slip before it does.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={afterLogin.email}
          required
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormError error={login.error} />
        <Button type="submit" size="large" disabled={login.isPending} className="mt-2">
          {login.isPending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        New to Driftline?{' '}
        <Link
          to="/sign-up"
          state={afterLogin}
          className="font-medium text-ink underline decoration-field underline-offset-4 hover:decoration-current"
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
