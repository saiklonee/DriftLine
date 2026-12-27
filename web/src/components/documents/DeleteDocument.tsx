import { TrashIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { can, type Document } from '@driftline/shared';
import { deleteDocument } from '../../lib/api';
import { queryKeys, useCurrentUser } from '../../lib/queries';
import { useProject, useWorkspace } from '../../lib/shell';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { FormError } from '../ui/Messages';

/** Only for the person who wrote it, and for people who may delete what others wrote. */
export function DeleteDocument({ document }: { document: Document }) {
  const workspace = useWorkspace();
  const project = useProject();
  const me = useCurrentUser().data;
  const [isAsking, setIsAsking] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteDocument(workspace.id, document.id),
    onSuccess: async () => {
      // Leave first: this page would ask for a document that is gone.
      const folder = document.folderId ? `?folder=${document.folderId}` : '';
      await navigate(`/w/${workspace.slug}/p/${project.slug}/docs${folder}`, { replace: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.suggestions(workspace.id) });
    },
  });
  if (document.createdBy !== me?.id && !can(workspace, 'discussion.moderate')) return null;

  const name = document.kind === 'doc' ? 'document' : document.kind;
  return (
    <>
      <Button
        look="ghost"
        size="icon"
        onClick={() => setIsAsking(true)}
        aria-label={`Delete ${name}`}
      >
        <TrashIcon size={18} aria-hidden />
      </Button>
      <Dialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title={`Delete this ${name}?`}
        description={`"${document.title}" disappears for everyone${document.decisions.length > 0 ? ', with its decisions' : ''}.${document.kind === 'file' ? '' : ' Tasks that came from it stay.'}`}
      >
        <div className="mt-6 flex flex-col gap-3">
          <FormError error={remove.error} />
          <div className="flex justify-end gap-2">
            <Button look="ghost" onClick={() => setIsAsking(false)}>
              Cancel
            </Button>
            <Button look="danger" isBusy={remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Deleting…' : `Delete ${name}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
