import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { can, type Comment, type Member } from '@driftline/shared';
import { addComment, deleteComment, editComment } from '../../lib/api';
import { queryKeys, useComments, useCurrentUser, useMembers } from '../../lib/queries';
import { useWorkspace } from '../../lib/shell';
import { Said, SaidText } from '../chat/Said';
import { SaidMenu } from '../chat/SaidMenu';
import { Button } from '../ui/Button';
import { FormError } from '../ui/Messages';
import { isSendKey, TextArea } from '../ui/TextArea';

export function Comments({ taskId }: { taskId: string }) {
  const workspace = useWorkspace();
  const me = useCurrentUser().data;
  const comments = useComments(workspace.id, taskId);
  const members = useMembers(workspace.id).data ?? [];
  const refresh = useRefreshComments(taskId);
  const remove = useMutation({
    mutationFn: (commentId: string) => deleteComment(workspace.id, commentId),
    onSettled: refresh,
  });

  return (
    <section>
      <h3 className="font-medium">Comments</h3>
      {comments.isPending && (
        <div role="status" className="mt-3 flex animate-pulse flex-col gap-4">
          <span className="sr-only">Loading comments</span>
          {['w-3/4', 'w-1/2'].map((width) => (
            <div key={width} className="flex gap-2.5">
              <div className="size-7 shrink-0 rounded-full bg-hover" />
              <div className="flex flex-1 flex-col gap-2 pt-1">
                <div className="h-3 w-24 rounded bg-hover" />
                <div className={`h-3.5 rounded bg-hover ${width}`} />
              </div>
            </div>
          ))}
        </div>
      )}
      {!comments.data && comments.isError && (
        <div className="mt-2 flex flex-col items-start gap-2">
          <FormError error={comments.error} />
          <Button look="quiet" onClick={() => void comments.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {comments.data && comments.data.length > 0 && (
        <ul className="mt-3 flex flex-col gap-4">
          {comments.data.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              member={members.find((member) => member.userId === comment.authorId)}
              isMine={comment.authorId === me?.id}
              mayDelete={comment.authorId === me?.id || can(workspace, 'discussion.moderate')}
              onDelete={() => remove.mutate(comment.id)}
              onEdited={refresh}
            />
          ))}
        </ul>
      )}
      {remove.isError && (
        <div className="mt-3">
          <FormError error={remove.error} onClose={remove.reset} />
        </div>
      )}
      <NewComment taskId={taskId} onAdded={refresh} />
    </section>
  );
}

function useRefreshComments(taskId: string) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  return async () => {
    // The list and the board show how many comments a task has.
    void queryClient.invalidateQueries({ queryKey: ['workspaces', workspace.id, 'tasks'] });
    await queryClient.invalidateQueries({ queryKey: queryKeys.comments(workspace.id, taskId) });
  };
}

type ItemProps = {
  comment: Comment;
  member?: Member;
  isMine: boolean;
  mayDelete: boolean;
  onDelete: () => void;
  onEdited: () => Promise<void>;
};

function CommentItem({ comment, member, isMine, mayDelete, onDelete, onEdited }: ItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  return (
    <li>
      <Said
        name={comment.authorName}
        member={member}
        at={comment.createdAt}
        withDay
        note={comment.editedAt ? 'edited' : undefined}
        actions={
          mayDelete && (
            <SaidMenu
              label={`Comment by ${comment.authorName}: options`}
              onEdit={isMine ? () => setIsEditing(true) : undefined}
              onDelete={onDelete}
            />
          )
        }
      >
        {isEditing ? (
          <EditComment comment={comment} onEdited={onEdited} onClose={() => setIsEditing(false)} />
        ) : (
          <SaidText>{comment.body}</SaidText>
        )}
      </Said>
    </li>
  );
}

type EditProps = { comment: Comment; onEdited: () => Promise<void>; onClose: () => void };

function EditComment({ comment, onEdited, onClose }: EditProps) {
  const workspace = useWorkspace();
  const [body, setBody] = useState(comment.body);
  const save = useMutation({
    mutationFn: () => editComment(workspace.id, comment.id, body),
    onSuccess: async () => {
      await onEdited();
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className="mt-1 flex flex-col gap-2"
    >
      <TextArea
        label="Edit your comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={2000}
        data-editing="" // see onEscapeKeyDown in TaskPanel
        autoFocus
      />
      <FormError error={save.error} />
      <div className="flex gap-2">
        <Button type="submit" isBusy={save.isPending} disabled={body.trim() === ''}>
          Save
        </Button>
        <Button look="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function NewComment({ taskId, onAdded }: { taskId: string; onAdded: () => Promise<void> }) {
  const workspace = useWorkspace();
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => addComment(workspace.id, taskId, body),
    onSuccess: async () => {
      await onAdded();
      setBody('');
    },
  });
  const isEmpty = body.trim() === '';

  function submit() {
    if (!isEmpty && !add.isPending) add.mutate();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="mt-4 flex flex-col gap-2"
    >
      <TextArea
        label="Write a comment"
        placeholder="Write a comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (!isSendKey(event)) return;
          event.preventDefault();
          submit();
        }}
        maxLength={2000}
      />
      <FormError error={add.error} onClose={add.reset} />
      {!isEmpty && (
        <Button type="submit" isBusy={add.isPending} className="self-start">
          {add.isPending ? 'Adding…' : 'Add comment'}
        </Button>
      )}
    </form>
  );
}
