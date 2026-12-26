import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { Button } from '../components/Button';
import { FormError } from '../components/Messages';
import { TextField } from '../components/TextField';
import { logIn } from '../lib/api';
import { queryKeys } from '../lib/queries';

export function LoginPage() {
  const location = useLocation();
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
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">Log in</h1>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormError error={login.error} />
        <Button type="submit" disabled={login.isPending}>
          {login.isPending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        New to Driftline?{' '}
        <Link to="/sign-up" state={location.state} className="text-accent underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
