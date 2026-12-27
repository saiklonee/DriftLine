import { PencilSimpleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import type { Document, DocumentChange } from '@driftline/shared';
import { DeleteDocument } from '../components/documents/DeleteDocument';
import { DocumentForm } from '../components/documents/DocumentForm';
import { FileView } from '../components/documents/FileView';
import { Markdown } from '../components/documents/Markdown';
import { MeetingResults } from '../components/documents/MeetingResults';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { LoadError } from '../components/ui/Messages';
import { changeDocument } from '../lib/api';
import { useDraft } from '../lib/draft';
import { queryKeys, useDocument, useFolders } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';

/** One document or meeting, to read or to change. */
export function DocumentPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const { documentId = '' } = useParams();
  const document = useDocument(workspace.id, documentId);
  const folders = useFolders(workspace.id, project.id).data ?? [];
  const folder = folders.find(({ id }) => id === document.data?.folderId);
  const address = `/w/${workspace.slug}/p/${project.slug}`;

  return (
    <>
      <title>{`${document.data?.title ?? 'Document'} | Driftline`}</title>
      <WorkspaceBar
        path={[
          { name: project.name, to: address },
          { name: 'Docs', to: `${address}/docs` },
          ...(folder ? [{ name: folder.name, to: `${address}/docs?folder=${folder.id}` }] : []),
          { name: document.data?.title ?? 'Document' },
        ]}
      />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        {document.isPending && <LoadingDocument />}
        {/* After an error while refreshing, the text that is there stays. */}
        {!document.data && document.isError && (
          <LoadError error={document.error} onRetry={() => void document.refetch()} />
        )}
        {document.data && <DocumentView key={documentId} document={document.data} />}
      </div>
    </>
  );
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function DocumentView({ document }: { document: Document }) {
  const { id, kind, title, body, version, updatedByName, updatedAt, file } = document;
  const { draft, write } = useDraft(id);
  if (draft) return <EditDocument document={document} />;

  if (file) {
    return (
      <article>
        <div className="flex items-start gap-3">
          <h1 className="heading min-w-0 flex-1 text-2xl wrap-anywhere">{title}</h1>
          <DeleteDocument document={document} />
        </div>
        <p className="mt-1.5 text-muted">
          Added by {updatedByName},{' '}
          <time dateTime={updatedAt.toISOString()}>{timeFormat.format(updatedAt)}</time>
        </p>
        <FileView document={document} file={file} />
      </article>
    );
  }

  return (
    <article>
      <div className="flex items-start gap-3">
        <h1 className="heading min-w-0 flex-1 text-2xl wrap-anywhere">{title}</h1>
        <DeleteDocument document={document} />
        <Button look="quiet" onClick={() => write({ title, body, version })}>
          <PencilSimpleIcon size={16} aria-hidden />
          Edit
        </Button>
      </div>
      <p className="mt-1.5 text-muted">
        {updatedByName},{' '}
        <time dateTime={updatedAt.toISOString()}>{timeFormat.format(updatedAt)}</time>
      </p>
      {kind === 'meeting' && <MeetingResults document={document} />}
      <div className="mt-7">
        {body.trim() === '' && <p className="text-muted">Nothing is written here yet.</p>}
        {kind === 'doc' ? (
          <Markdown>{body}</Markdown>
        ) : (
          <p className="max-w-prose text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere">
            {body}
          </p>
        )}
      </div>
    </article>
  );
}

function EditDocument({ document }: { document: Document }) {
  const workspace = useWorkspace();
  const { draft, write, forgetDraft } = useDraft(document.id);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (change: DocumentChange) => changeDocument(workspace.id, document.id, change),
    // Also after an error: if someone else was faster, their version has to come here.
    onSettled: async (_data, error) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) });
      if (!error) forgetDraft();
    },
  });
  if (!draft) return null;
  const isOutdated = draft.version !== document.version && !save.isPending;

  return (
    <>
      <h1 className="heading mb-6 text-2xl">
        {document.kind === 'meeting' ? 'Edit meeting' : 'Edit document'}
      </h1>
      <DocumentForm
        kind={document.kind}
        draft={draft}
        onChange={write}
        onSave={() => save.mutate(draft)}
        onCancel={forgetDraft}
        isSaving={save.isPending}
        // The box below says the same, and what you can do.
        error={isOutdated ? null : save.error}
      >
        {isOutdated && (
          <div role="alert" className="rounded-xl bg-hover p-4">
            <p className="leading-relaxed text-pretty">
              {document.updatedByName} saved a newer version while you were writing. Nothing is
              lost: copy what you need, then choose which one counts.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button look="quiet" onClick={() => write({ ...draft, version: document.version })}>
                Keep mine
              </Button>
              <Button look="ghost" onClick={forgetDraft}>
                Show the newer one
              </Button>
            </div>
          </div>
        )}
      </DocumentForm>
    </>
  );
}

function LoadingDocument() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading document</span>
      <div className="h-8 w-72 max-w-full rounded-lg bg-hover" />
      <div className="mt-8 flex flex-col gap-3">
        {['w-full', 'w-11/12', 'w-4/5', 'w-2/3'].map((width) => (
          <div key={width} className={`h-4 rounded bg-hover ${width}`} />
        ))}
      </div>
    </div>
  );
}
