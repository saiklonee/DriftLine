import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Connection } from '@driftline/shared';
import { disconnectApp } from '../lib/api';
import { queryKeys, useConnections } from '../lib/queries';
import { Button } from './ui/Button';
import { CopyField } from './ui/CopyField';
import { Dialog } from './ui/Dialog';
import { FormError, LoadError } from './ui/Messages';

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

/** The apps, such as Claude, that work with this account. Each one can be disconnected. */
export function ConnectionsDialog({ open, onOpenChange }: Props) {
  const connections = useConnections(open);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Connect Claude"
      description="Ask Claude about your projects. It sees what your role allows, and can only suggest changes."
      className="max-w-lg"
    >
      <div className="mt-6 flex flex-col gap-6">
        {connections.isPending && (
          <div role="status" className="h-40 animate-pulse rounded-xl bg-hover">
            <span className="sr-only">Loading your connected apps</span>
          </div>
        )}
        {!connections.data && connections.isError && (
          <LoadError error={connections.error} onRetry={() => void connections.refetch()} />
        )}
        {connections.data && (
          <>
            <section className="flex flex-col gap-3">
              <CopyField label="Address" value={connections.data.address} />
              <ol className="flex list-decimal flex-col gap-1.5 pl-4 leading-relaxed text-pretty text-muted">
                <li>
                  In Claude, open the settings and then <Strong>Connectors</Strong>.
                </li>
                <li>
                  Choose <Strong>Add custom connector</Strong> and paste the address.
                </li>
                <li>
                  Log in to Driftline and choose <Strong>Allow</Strong>.
                </li>
              </ol>
              <p className="leading-relaxed text-pretty text-muted">
                Do the same in every Claude account you want to use. There is no limit.
              </p>
            </section>
            <section className="border-t border-line pt-5">
              <h3 className="font-medium">Connected</h3>
              {connections.data.connections.length === 0 ? (
                <p className="mt-1 text-muted">Nothing yet.</p>
              ) : (
                <ul className="mt-1 divide-y divide-line">
                  {connections.data.connections.map((connection) => (
                    <Row key={connection.id} connection={connection} />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </Dialog>
  );
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function Row({ connection }: { connection: Connection }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => disconnectApp(connection.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.connections }),
  });
  const { appName, connectedAt, usedAt } = connection;
  // The time tells two connections of the same app apart.
  const connected = timeFormat.format(connectedAt);
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{appName}</p>
          <p className="text-[13px] text-muted">
            Connected {connected}, last used {dayFormat.format(usedAt)}
          </p>
        </div>
        <Button
          look="quiet"
          isBusy={remove.isPending}
          onClick={() => remove.mutate()}
          aria-label={`Disconnect ${appName}, connected ${connected}`}
        >
          {remove.isPending ? 'Disconnecting…' : 'Disconnect'}
        </Button>
      </div>
      <FormError error={remove.error} onClose={remove.reset} />
    </li>
  );
}

function Strong({ children }: { children: string }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}
