import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckIcon, XIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Logo } from '../components/Logo';
import { Button, linkStyle } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import { answerApp, getAppName, logOut } from '../lib/api';
import { forgetUser, useCurrentUser } from '../lib/queries';

// An app such as Claude asks for access to this account. The API signed the question that
// stands in the address, and checks it again when the person answers.
export function ConnectPage() {
  const { search } = useLocation();
  const question = new URLSearchParams(search);
  const clientId = question.get('client_id') ?? '';
  const user = useCurrentUser();
  const app = useQuery({
    queryKey: ['app', clientId],
    queryFn: () => getAppName(clientId),
    enabled: Boolean(user.data) && clientId !== '',
    retry: false,
  });
  // After logging out here, the login page brings them back to the same question.
  if (user.data === null) return <Navigate to={`/login${search}`} replace />;

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-10">
      <header>
        <Logo />
      </header>
      <main className="m-auto w-full max-w-md py-12">
        {clientId === '' || app.isError || user.isError ? (
          <>
            <title>Cannot connect | Driftline</title>
            <h1 className="heading text-2xl">This app cannot be connected</h1>
            <p role="alert" className="mt-2 leading-relaxed text-pretty text-muted">
              The request is not complete or too old. Go back to the app and connect it again.
            </p>
          </>
        ) : app.data && user.data ? (
          <Question
            appName={app.data}
            goesTo={hostOf(question.get('redirect_uri'))}
            email={user.data.email}
            question={search.slice(1)}
          />
        ) : (
          <div role="status" className="animate-pulse">
            <span className="sr-only">Loading</span>
            <div className="h-8 w-4/5 rounded-lg bg-hover" />
            <div className="mt-3 h-4 w-full rounded bg-hover" />
            <div className="mt-2 h-4 w-2/3 rounded bg-hover" />
            <div className="mt-6 flex flex-col gap-3 border-y border-line py-5">
              {['w-4/5', 'w-11/12', 'w-2/3', 'w-3/4'].map((width) => (
                <div key={width} className={`h-4 rounded bg-hover ${width}`} />
              ))}
            </div>
            <div className="mt-6 flex gap-2.5">
              <div className="h-11 flex-1 rounded-xl bg-hover" />
              <div className="h-11 flex-1 rounded-xl bg-hover" />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

type QuestionProps = { appName: string; goesTo: string; email: string; question: string };

function Question({ appName, goesTo, email, question }: QuestionProps) {
  const answer = useMutation({
    mutationFn: (isAllowed: boolean) => answerApp(question, isAllowed),
    onSuccess: (address) => window.location.assign(address),
  });
  const leave = useMutation({ mutationFn: logOut, onSuccess: forgetUser });
  // It stays busy until the browser has opened the next page.
  const isBusy = answer.isPending || answer.isSuccess || leave.isPending;
  return (
    <>
      <title>{`Connect ${appName} | Driftline`}</title>
      <h1 className="heading text-2xl wrap-anywhere">Connect {appName} to Driftline?</h1>
      <p className="mt-2 leading-relaxed text-pretty wrap-anywhere text-muted">
        It gets access to the account <Strong>{email}</Strong>, and you go back to{' '}
        <Strong>{goesTo}</Strong>. Only allow this if you have just started it there. Apps choose
        their own name.
      </p>
      <ul className="mt-6 flex flex-col gap-3 border-y border-line py-5">
        <Rule isAllowed>Read what you can read, in all your workspaces</Rule>
        <Rule isAllowed>Suggest a delay in your name, which a person has to approve</Rule>
        <Rule>Change tasks, projects or members</Rule>
        <Rule>See or do more than your role allows</Rule>
      </ul>
      <div className="mt-6 flex flex-col gap-4">
        <FormError error={answer.error ?? leave.error} />
        <div className="flex gap-2.5">
          <Button
            size="large"
            className="flex-1"
            isBusy={isBusy && answer.variables === true}
            disabled={isBusy}
            onClick={() => answer.mutate(true)}
          >
            Allow
          </Button>
          <Button
            look="quiet"
            size="large"
            className="flex-1"
            isBusy={isBusy && answer.variables === false}
            disabled={isBusy}
            onClick={() => answer.mutate(false)}
          >
            Cancel
          </Button>
        </div>
        <p className="text-muted">
          Not your account?{' '}
          <button
            type="button"
            className={linkStyle}
            disabled={isBusy}
            onClick={() => leave.mutate()}
          >
            Use another one
          </button>
        </p>
      </div>
    </>
  );
}

function Rule({ isAllowed, children }: { isAllowed?: boolean; children: string }) {
  const Icon = isAllowed ? CheckIcon : XIcon;
  return (
    <li className="flex gap-3 leading-relaxed text-pretty">
      <Icon
        size={16}
        weight="bold"
        className={`mt-1 shrink-0 ${isAllowed ? 'text-accent' : 'text-muted'}`}
        aria-hidden
      />
      <span className={isAllowed ? undefined : 'text-muted'}>
        <span className="sr-only">{isAllowed ? 'It can: ' : 'It cannot: '}</span>
        {children}
      </span>
    </li>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

/** Where the app sends people afterwards. Unlike its name, an app cannot make this up. */
function hostOf(address: string | null) {
  try {
    const { host, protocol } = new URL(address ?? '');
    return host || protocol; // An app on a phone can have an address like "myapp://done".
  } catch {
    return 'an unknown place';
  }
}
