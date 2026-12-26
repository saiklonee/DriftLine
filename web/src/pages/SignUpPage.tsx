import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { Button } from '../components/Button';
import { FormError } from '../components/Messages';
import { TextField } from '../components/TextField';
import { signUp } from '../lib/api';
import { queryKeys } from '../lib/queries';

export function SignUpPage() {
  const location = useLocation();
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
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">Create an account</h1>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <TextField
          label="Your name"
          name="name"
          autoComplete="name"
          pattern=".*\S.*"
          title="Enter your name"
          maxLength={80}
          required
        />
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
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
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        Already have an account?{' '}
        <Link to="/login" state={location.state} className="text-accent underline">
          Log in
        </Link>
      </p>
    </>
  );
}
