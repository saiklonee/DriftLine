import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import type { NewDocument } from '@driftline/shared';
import { DocumentForm } from '../components/documents/DocumentForm';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { createDocument } from '../lib/api';
import { useDraft } from '../lib/draft';
import { queryKeys } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';

export function NewDocumentPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const [search] = useSearchParams();
  const kind = search.get('kind') === 'meeting' ? 'meeting' : 'doc';
  // Made from inside a folder, it goes into that folder.
  const folderId = search.get('folder');
  const name = kind === 'meeting' ? 'New meeting' : 'New document';
  const address = `/w/${workspace.slug}/p/${project.slug}`;

  const { draft, write, forgetDraft } = useDraft(`new-${kind}-${project.id}`);
  const current = draft ?? { title: '', body: '', version: 0 };
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (document: NewDocument) => createDocument(workspace.id, project.id, document),
    onSuccess: async (id) => {
      forgetDraft();
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) });
      // Replaces this page, so Back does not open an empty form.
      await navigate(`${address}/docs/${id}`, { replace: true });
    },
  });

  return (
    <>
      <title>{`${name} | Driftline`}</title>
      <WorkspaceBar
        path={[
          { name: project.name, to: address },
          { name: 'Docs', to: `${address}/docs` },
          { name },
        ]}
      />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading mb-6 text-2xl">{name}</h1>
        <DocumentForm
          kind={kind}
          draft={current}
          onChange={write}
          onSave={() =>
            create.mutate({ kind, title: current.title, body: current.body, folderId })
          }
          onCancel={() => {
            forgetDraft();
            void navigate(`${address}/docs${folderId ? `?folder=${folderId}` : ''}`);
          }}
          withRecording={kind === 'meeting' && workspace.isAiEnabled}
          isSaving={create.isPending}
          error={create.error}
        />
      </div>
    </>
  );
}
