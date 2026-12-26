import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { useAfterLogin } from '../lib/after-login';
import { signUp } from '../lib/api';
import { queryKeys } from '../lib/queries';

export function SignUpPage() {
  const afterLogin = useAfterLogin();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: signUp,
    // Signing up also logs you in. SignedOutLayout then moves on.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.currentUser }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      name: String(form.get('name')).trim(),
      email: String(form.get('email')),
      password: String(form.get('password')),
    });
  }

  return (
    <>
      <title>Create a Driftline account</title>
      <h1 className="heading text-[28px] leading-tight">Create an account</h1>
      <p className="mt-2 text-muted">See what will slip before it does.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <TextField
          label="Your name"
          name="name"
          autoComplete="name"
          pattern=".*\S.*"
          title="Enter your name"
          maxLength={80}
          required
        />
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
          autoComplete="new-password"
          hint="At least 8 characters."
          minLength={8}
          maxLength={128}
          required
        />
        <FormError error={create.error} />
        <Button type="submit" size="large" disabled={create.isPending} className="mt-2">
          {create.isPending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        Already have an account?{' '}
        <Link
          to="/login"
          state={afterLogin}
          className="font-medium text-ink underline decoration-field underline-offset-4 hover:decoration-current"
        >
          Log in
        </Link>
      </p>
    </>
  );
}
