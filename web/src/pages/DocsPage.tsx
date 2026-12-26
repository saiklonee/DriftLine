import { FileTextIcon, MicrophoneIcon, PlusIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import type { DocumentInList } from '@driftline/shared';
import { Chip } from '../components/ui/Chip';
import { buttonStyle } from '../components/ui/Button';
import { LoadError } from '../components/ui/Messages';
import { useDocuments } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';
import { countText } from '../lib/suggestions';

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** The documents and meetings of a project. */
export function DocsPage() {
  const documents = useDocuments(useWorkspace().id, useProject().id);
  if (documents.isPending) return <LoadingDocuments />;
  if (!documents.data) {
    return <LoadError error={documents.error} onRetry={() => void documents.refetch()} />;
  }
  if (documents.data.length === 0) {
    return (
      <div className="mx-auto max-w-sm py-16 text-center">
        <h2 className="heading text-lg">No documents yet</h2>
        <p className="mt-2 mb-5 leading-relaxed text-pretty text-muted">
          Write down how things work, or paste the transcript of a meeting and let the AI find its
          decisions and tasks.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <NewButtons />
        </div>
      </div>
    );
  }
  return (
    <div className="mt-7">
      <div className="flex flex-wrap justify-end gap-2">
        <NewButtons />
      </div>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {documents.data.map((document) => (
          <DocumentRow key={document.id} document={document} />
        ))}
      </ul>
    </div>
  );
}

function NewButtons() {
  return (
    <>
      <Link to="new?kind=meeting" className={buttonStyle({ look: 'quiet' })}>
        <MicrophoneIcon size={16} aria-hidden />
        Add a meeting
      </Link>
      <Link to="new" className={buttonStyle()}>
        <PlusIcon size={16} aria-hidden />
        New document
      </Link>
    </>
  );
}

function DocumentRow({ document }: { document: DocumentInList }) {
  const { id, kind, title, preview, updatedByName, updatedAt, decisionCount } = document;
  const Icon = kind === 'meeting' ? MicrophoneIcon : FileTextIcon;
  return (
    <li className="group relative flex gap-3.5 py-3.5">
      <Icon size={19} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* The whole row opens it, but only the title is read out as the link. */}
          <Link
            to={id}
            className="min-w-0 font-medium wrap-anywhere underline-offset-3 group-hover:underline after:absolute after:inset-0"
          >
            {title}
          </Link>
          {decisionCount > 0 && <Chip tone="neutral">{countText(decisionCount, 'decision')}</Chip>}
        </div>
        {preview.trim() !== '' && (
          <p className="mt-0.5 line-clamp-1 wrap-anywhere text-muted">{withoutSigns(preview)}</p>
        )}
        <p className="mt-1 text-[13px] text-muted">
          {updatedByName}, <time dateTime={updatedAt.toISOString()}>{dayFormat.format(updatedAt)}</time>
        </p>
      </div>
    </li>
  );
}

/** The signs of Markdown say nothing in a preview. */
function withoutSigns(text: string) {
  return text
    .replace(/^[#>\-*\s]+/gm, '')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1') // only the words of a link
    .replace(/\*\*|`/g, '');
}

function LoadingDocuments() {
  return (
    <div role="status" className="mt-7 divide-y divide-line border-y border-line">
      <span className="sr-only">Loading documents</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="flex animate-pulse flex-col gap-2 py-4">
          <div className="h-4 w-56 max-w-full rounded bg-hover" />
          <div className="h-3.5 w-96 max-w-full rounded bg-hover" />
        </div>
      ))}
    </div>
  );
}
