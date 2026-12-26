import { CheckCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  can,
  findMentioned,
  type Member,
  type Message,
  type Suggestion,
} from '@driftline/shared';
import { Bubble } from '../components/chat/Bubble';
import { Composer } from '../components/chat/Composer';
import { SaidText } from '../components/chat/Said';
import { SaidMenu } from '../components/chat/SaidMenu';
import { SuggestionCard } from '../components/suggestions/SuggestionCard';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { deleteMessage } from '../lib/api';
import { markRead, useSendMessage, type Unsent } from '../lib/chat';
import { formatShortDay } from '../lib/days';
import { queryKeys, useCurrentUser, useMembers, useMessages, useSuggestions } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';

/** The conversation of one project. */
export function ChatPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const me = useCurrentUser().data;
  const members = useMembers(workspace.id).data ?? [];
  const chat = useMessages(workspace.id, project.id);
  const suggestions = useSuggestions(workspace.id).data;
  const { unsent, send, sendAgain, forget } = useSendMessage();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (messageId: string) => deleteMessage(workspace.id, messageId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(workspace.id, project.id) }),
  });

  const messages = chat.data?.pages.flatMap((page) => page.messages) ?? [];
  const lastMessageAt = messages[0]?.createdAt;
  useEffect(() => {
    if (lastMessageAt) markRead(project.id, lastMessageAt);
  }, [project.id, lastMessageAt]);

  const waiting = unsent.filter(({ id }) => !messages.some((message) => message.id === id));
  const isEmpty = chat.isSuccess && messages.length === 0 && waiting.length === 0;
  /** What the AI found in a message, and what was approved. Dismissed ones are gone. */
  const foundIn = (messageId: string) =>
    [...(suggestions?.pending ?? []), ...(suggestions?.decided ?? [])].filter(
      ({ messageId: from, status }) =>
        from === messageId && (status === 'pending' || status === 'approved'),
    );
  const memberOf = (userId: string) => members.find((member) => member.userId === userId);

  return (
    <div className="mt-2 flex min-h-0 flex-1 flex-col pb-5">
      {isEmpty && (
        <div className="m-auto max-w-sm py-10 text-center">
          <h2 className="heading text-lg">No messages yet</h2>
          <p className="mt-2 leading-relaxed text-pretty text-muted">
            Talk about {project.name} here. Everyone in {workspace.name} can read it, now and later.
          </p>
        </div>
      )}
      {!chat.data && chat.isError && (
        <LoadError error={chat.error} onRetry={() => void chat.refetch()} />
      )}
      {/* Upside down on purpose: the browser then keeps the newest message in view by
          itself, and older ones that load do not move what you are reading. */}
      {!isEmpty && (chat.data || chat.isPending) && (
        <div
          role="log"
          aria-label="Messages"
          tabIndex={0}
          className="-mx-3 flex min-h-0 flex-1 flex-col-reverse overflow-y-auto rounded-xl px-3 focus-visible:outline-offset-0"
        >
          <ol className="flex flex-col gap-4 py-4">
            {chat.isPending && <LoadingMessages />}
            {chat.hasNextPage && (
              // The browser keeps what you look at in place while older messages load.
              // It must hold on to a message, not to this button.
              <li className="flex flex-col items-center gap-2 [overflow-anchor:none]">
                <FormError error={chat.error} />
                <Button
                  look="quiet"
                  isBusy={chat.isFetchingNextPage}
                  onClick={() => void chat.fetchNextPage()}
                >
                  {chat.isFetchingNextPage ? 'Loading…' : 'Show older'}
                </Button>
              </li>
            )}
            {messages.toReversed().map((message, index, all) => (
              <MessageItem
                key={message.id}
                message={message}
                member={memberOf(message.authorId)}
                myId={me?.id}
                suggestions={foundIn(message.id)}
                startsDay={!isSameDay(all[index - 1]?.createdAt, message.createdAt)}
                mayDelete={
                  message.authorId === me?.id || can(workspace, 'discussion.moderate')
                }
                onDelete={() => remove.mutate(message.id)}
              />
            ))}
            {waiting.map((message) => (
              <UnsentItem
                key={message.id}
                message={message}
                name={me?.name ?? 'You'}
                mentions={findMentioned(message.body, members)}
                onSendAgain={() => sendAgain(message)}
                onForget={() => forget(message.id)}
              />
            ))}
          </ol>
        </div>
      )}
      {remove.isError && (
        <div className="mb-2">
          <FormError error={remove.error} onClose={remove.reset} />
        </div>
      )}
      <Composer
        projectName={project.name}
        people={members.filter((member) => member.userId !== me?.id)}
        onSend={send}
      />
    </div>
  );
}

type ItemProps = {
  message: Message;
  member?: Member;
  myId?: string;
  suggestions: Suggestion[];
  startsDay: boolean;
  mayDelete: boolean;
  onDelete: () => void;
};

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });

function MessageItem(props: ItemProps) {
  const { message, member, myId, suggestions, startsDay, mayDelete, onDelete } = props;
  const project = useProject();
  return (
    <li>
      {startsDay && (
        <p className="mb-4 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          {dayFormat.format(message.createdAt)}
        </p>
      )}
      <Bubble
        isMine={message.authorId === myId}
        name={message.authorName}
        member={member}
        at={message.createdAt}
        actions={
          mayDelete && (
            <SaidMenu label={`Message by ${message.authorName}: options`} onDelete={onDelete} />
          )
        }
        footer={
          suggestions.length > 0 && (
            <ul className="mt-2 flex w-[30rem] max-w-full flex-col gap-2">
              {suggestions.map((suggestion) => (
                <li key={suggestion.id}>
                  {suggestion.status === 'pending' ? (
                    <SuggestionCard suggestion={suggestion} project={project} />
                  ) : (
                    <Approved suggestion={suggestion} />
                  )}
                </li>
              ))}
            </ul>
          )
        }
      >
        <SaidText mentions={message.mentions} myId={myId}>
          {message.body}
        </SaidText>
      </Bubble>
    </li>
  );
}

function Approved({ suggestion }: { suggestion: Suggestion }) {
  const { kind, task, waitsFor, expectedOn, decidedBy } = suggestion;
  return (
    <p className="flex gap-1.5 text-[13px] leading-relaxed text-pretty text-muted">
      <CheckCircleIcon size={16} weight="fill" className="mt-0.5 shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 wrap-anywhere">
        {kind === 'delay'
          ? `${decidedBy} moved ${task?.title} to ${formatShortDay(expectedOn!)}`
          : `${decidedBy} made ${task?.title} wait for ${waitsFor?.title}`}
      </span>
    </p>
  );
}

type UnsentProps = {
  message: Unsent;
  name: string;
  mentions: Member[];
  onSendAgain: () => void;
  onForget: () => void;
};

function UnsentItem({ message, name, mentions, onSendAgain, onForget }: UnsentProps) {
  return (
    <li>
      <Bubble
        isMine
        name={name}
        at={message.at}
        note={message.hasFailed ? undefined : 'Sending…'}
        footer={
          message.hasFailed && (
            <div role="alert" className="mt-1 flex flex-wrap items-center gap-x-1 text-danger">
              Not sent.
              <Button look="ghost" className="h-7 px-2" onClick={onSendAgain}>
                Try again
              </Button>
              <Button look="ghost" className="h-7 px-2" onClick={onForget}>
                Delete
              </Button>
            </div>
          )
        }
      >
        <div className="opacity-75">
          <SaidText mentions={mentions}>{message.body}</SaidText>
        </div>
      </Bubble>
    </li>
  );
}

function isSameDay(one: Date | undefined, other: Date) {
  return one?.toDateString() === other.toDateString();
}

function LoadingMessages() {
  return (
    <li role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading messages</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="flex animate-pulse gap-3">
          <div className="size-8 rounded-full bg-hover" />
          <div className="flex-1">
            <div className="h-3.5 w-28 rounded bg-hover" />
            <div className="mt-2 h-3.5 w-72 max-w-full rounded bg-hover" />
          </div>
        </div>
      ))}
    </li>
  );
}
