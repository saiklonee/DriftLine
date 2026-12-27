import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { InvitePreview } from '@driftline/shared';
import { Folder } from '../components/Folder';
import { Logo } from '../components/Logo';
import { RoleLabel } from '../components/RoleChip';
import { roleName } from '../lib/roles';
import { Button, buttonStyle } from '../components/ui/Button';
import { FormError } from '../components/ui/Messages';
import type { AfterLogin } from '../lib/after-login';
import { ApiError, acceptInvite, logOut, previewInvite } from '../lib/api';
import { colorFromId } from '../lib/color-from-id';
import { forgetUser, queryKeys, useCurrentUser } from '../lib/queries';

// The page behind an invite link: /invite#secret. It opens without a login, so
// people see who invited them before they make an account.
export function InvitePage() {
  const token = useLocation().hash.slice(1);
  const user = useCurrentUser();
  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () => previewInvite(token),
    enabled: token !== '',
  });

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-10">
      <header>
        <Logo />
      </header>
      <main className="m-auto flex w-full max-w-sm flex-col items-center py-12 text-center">
        {token === '' ? (
          <BrokenLink message="This invite link is not complete. Copy the whole link and try again." />
        ) : invite.isPending || user.isPending ? (
          <div role="status" className="flex w-full animate-pulse flex-col items-center">
            <span className="sr-only">Opening your invite</span>
            <div className="mb-8 aspect-[4/3] w-48 rounded-2xl bg-hover" />
            <div className="h-8 w-56 rounded-lg bg-hover" />
            <div className="mt-3 h-4 w-full rounded bg-hover" />
            <div className="mt-2 mb-7 h-4 w-3/4 rounded bg-hover" />
            <div className="h-11 w-full rounded-xl bg-hover" />
          </div>
        ) : invite.isError ? (
          <BrokenLink
            message={invite.error.message}
            onRetry={invite.error instanceof ApiError ? undefined : () => void invite.refetch()}
          />
        ) : (
          <Invitation invite={invite.data} token={token} myEmail={user.data?.email} />
        )}
      </main>
    </div>
  );
}

type InvitationProps = { invite: InvitePreview; token: string; myEmail?: string };

function Invitation({ invite, token, myEmail }: InvitationProps) {
  return (
    <>
      <title>{`Join ${invite.workspaceName} | Driftline`}</title>
      <div className="mb-8 w-48">
        <Folder
          name={invite.workspaceName}
          color={colorFromId(invite.workspaceId)}
          logo={invite.workspaceLogo}
          badge={<RoleLabel access={invite} />}
        />
      </div>
      <h1 className="heading text-2xl wrap-anywhere">Join {invite.workspaceName}</h1>
      <p className="mt-2 mb-7 leading-relaxed text-pretty wrap-anywhere text-muted">
        {invite.invitedBy} invited <span className="font-medium text-ink">{invite.email}</span> to
        join as <span className="font-medium text-ink">{roleName(invite)}</span>.
      </p>
      {!myEmail && <LogInFirst token={token} email={invite.email} />}
      {myEmail && myEmail !== invite.email && <WrongAccount myEmail={myEmail} />}
      {myEmail === invite.email && <JoinButton token={token} name={invite.workspaceName} />}
    </>
  );
}

function LogInFirst({ token, email }: { token: string; email: string }) {
  // Both pages come back here afterwards.
  const state: AfterLogin = { from: `/invite#${token}`, email };
  return (
    <div className="flex w-full flex-col gap-2.5">
      <Link to="/sign-up" state={state} className={buttonStyle({ size: 'large' })}>
        Create an account
      </Link>
      <Link to="/login" state={state} className={buttonStyle({ look: 'quiet', size: 'large' })}>
        I already have one
      </Link>
    </div>
  );
}

function WrongAccount({ myEmail }: { myEmail: string }) {
  const leave = useMutation({ mutationFn: logOut, onSuccess: forgetUser });
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <p className="leading-relaxed text-pretty wrap-anywhere">
        You are logged in as {myEmail}. Log out to use the invited address.
      </p>
      <FormError error={leave.error} />
      <Button look="quiet" size="large" isBusy={leave.isPending} onClick={() => leave.mutate()}>
        Log out
      </Button>
    </div>
  );
}

function JoinButton({ token, name }: { token: string; name: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const join = useMutation({
    mutationFn: () => acceptInvite(token),
    onSuccess: async (workspace) => {
      // The new folder drops into the list, as when you create one yourself.
      await navigate('/', { replace: true, state: { newId: workspace.id } });
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
  return (
    <div className="flex w-full flex-col gap-4">
      <FormError error={join.error} />
      <Button size="large" isBusy={join.isPending} onClick={() => join.mutate()}>
        <span className="truncate">{join.isPending ? 'Joining…' : `Join ${name}`}</span>
      </Button>
    </div>
  );
}

function BrokenLink({ message, onRetry }: { message: string; onRetry?: () => void }): ReactNode {
  return (
    <>
      <title>Invite not found | Driftline</title>
      <h1 className="heading text-2xl">This invite cannot be opened</h1>
      <p role="alert" className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
        {message}
      </p>
      <div className="flex gap-2">
        {onRetry && <Button onClick={onRetry}>Try again</Button>}
        <Link to="/" className={buttonStyle({ look: 'quiet' })}>
          Your workspaces
        </Link>
      </div>
    </>
  );
}
