import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { MAX_JOB_TITLE, type Member } from '@driftline/shared';
import { changeJobTitle } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

const ideas = ['Web designer', 'Developer', 'Project manager', 'Marketing', 'Copywriter', 'Tester'];

type Props = { member: Member; isMe: boolean; onClose: () => void };

/** What someone does in this workspace, in their own words. It gives them no rights. */
export function JobTitleDialog({ member, isMe, onClose }: Props) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const [jobTitle, setJobTitle] = useState(member.jobTitle ?? '');
  const save = useMutation({
    mutationFn: () => changeJobTitle(workspace.id, member.userId, jobTitle),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.members(workspace.id) });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isMe ? 'Your job title' : `Job title of ${member.name}`}
      description={`Everyone in ${workspace.name} sees it. It does not change what ${isMe ? 'you' : 'they'} may do here.`}
    >
      <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
        <TextField
          label="Job title"
          value={jobTitle}
          onChange={(event) => setJobTitle(event.target.value)}
          maxLength={MAX_JOB_TITLE}
          placeholder="Write your own, or pick one"
          autoComplete="off"
        />
        <div role="group" aria-label="Ideas" className="flex flex-wrap gap-1.5">
          {ideas.map((idea) => (
            <Button
              key={idea}
              look="quiet"
              aria-pressed={idea === jobTitle}
              onClick={() => setJobTitle(idea)}
              className="h-8 px-2.5 text-[13px] aria-pressed:text-accent"
            >
              {idea}
            </Button>
          ))}
        </div>
        <FormError error={save.error} />
        <div className="mt-1 flex justify-end gap-2">
          <Button look="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isBusy={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
