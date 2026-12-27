import {
  ArrowLeftIcon,
  CheckIcon,
  DotsThreeIcon,
  FileIcon,
  FileImageIcon,
  FilePdfIcon,
  FileTextIcon,
  FolderPlusIcon,
  FolderSimpleIcon,
  MicrophoneIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DropdownMenu } from 'radix-ui';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { DocumentInList, Folder } from '@driftline/shared';
import { DeleteFolderDialog, FolderNameDialog } from '../components/documents/FolderDialogs';
import { sizeText, typeName } from '../components/documents/FileView';
import { Button, buttonStyle } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { Spinner } from '../components/ui/Spinner';
import { FormError, LoadError } from '../components/ui/Messages';
import { moveDocument } from '../lib/api';
import { cn } from '../lib/cn';
import { menuItemStyle, menuStyle } from '../lib/menu-style';
import { queryKeys, useDocuments, useFolders } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';
import { countText } from '../lib/suggestions';
import { useUploads, type Upload } from '../lib/uploads';

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** What a document row carries while it is dragged onto a folder. */
const DRAGGED = 'application/x-driftline-document';

/** The documents, meetings, files and folders of a project. ?folder= opens one folder. */
export function DocsPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const documents = useDocuments(workspace.id, project.id);
  const folders = useFolders(workspace.id, project.id);
  const [search, setSearch] = useSearchParams();
  const { uploads, add, clear } = useUploads(workspace.id, project.id);
  const [isDropping, setIsDropping] = useState(false);

  if (documents.isPending || folders.isPending) return <LoadingDocuments />;
  if (!documents.data || !folders.data) {
    return (
      <LoadError
        error={(documents.error ?? folders.error)!}
        onRetry={() => void Promise.all([documents.refetch(), folders.refetch()])}
      />
    );
  }

  // A folder that was deleted in the meantime is the top again.
  const folder = folders.data.find(({ id }) => id === search.get('folder')) ?? null;
  const shown = documents.data.filter(({ folderId }) => folderId === (folder?.id ?? null));
  const openFolder = (id: string | null) => setSearch(id ? { folder: id } : {});

  // Files from the computer land in the folder that is open. Dropping a document of this page
  // here does nothing: it goes onto a folder.
  function dropFiles(event: DragEvent) {
    setIsDropping(false);
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    void add([...event.dataTransfer.files], folder?.id ?? null);
  }

  return (
    <div
      className="relative mt-7 min-h-80"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setIsDropping(true);
      }}
      onDragLeave={(event) => {
        // Moving onto a child also leaves the parent. Only leaving the area counts.
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDropping(false);
      }}
      onDrop={dropFiles}
    >
      {folder ? (
        <FolderHeader
          folder={folder}
          count={shown.length}
          onBack={() => openFolder(null)}
        />
      ) : null}
      <Toolbar folder={folder} onFiles={(files) => void add(files, folder?.id ?? null)} />
      <Uploads uploads={uploads} onClear={clear} />

      {!folder && folders.data.length > 0 && (
        <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2.5">
          {folders.data.map((one) => (
            <FolderCard
              key={one.id}
              folder={one}
              count={documents.data.filter(({ folderId }) => folderId === one.id).length}
              onOpen={() => openFolder(one.id)}
              onFiles={(files) => void add(files, one.id)}
            />
          ))}
        </ul>
      )}

      {shown.length === 0 ? (
        <Empty isFolder={folder !== null} hasFolders={folders.data.length > 0} />
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {shown.map((document) => (
            <DocumentRow key={document.id} document={document} folders={folders.data} />
          ))}
        </ul>
      )}

      <p className="mt-4 text-[13px] leading-relaxed text-pretty text-muted">
        Drop files anywhere on this page, up to 4 MB each. Markdown and text files become documents
        that you can edit.
      </p>

      {isDropping && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-3 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-panel/85 backdrop-blur-sm"
        >
          <p className="flex items-center gap-2 font-medium">
            <UploadSimpleIcon size={20} aria-hidden />
            {folder ? `Drop to add to ${folder.name}` : 'Drop to add to Docs'}
          </p>
        </div>
      )}
    </div>
  );
}

function Toolbar({ folder, onFiles }: { folder: Folder | null; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [isNaming, setIsNaming] = useState(false);
  const inFolder = folder ? `&folder=${folder.id}` : '';
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {!folder && (
        <Button look="ghost" onClick={() => setIsNaming(true)}>
          <FolderPlusIcon size={16} aria-hidden />
          New folder
        </Button>
      )}
      <Button look="quiet" onClick={() => input.current?.click()}>
        <UploadSimpleIcon size={16} aria-hidden />
        Upload files
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // The same file can be chosen again after an error.
          event.target.value = '';
        }}
      />
      <Link to={`new?kind=meeting${inFolder}`} className={buttonStyle({ look: 'quiet' })}>
        <MicrophoneIcon size={16} aria-hidden />
        Add a meeting
      </Link>
      <Link to={`new?${inFolder.slice(1)}`} className={buttonStyle()}>
        <PlusIcon size={16} aria-hidden />
        New document
      </Link>
      <FolderNameDialog open={isNaming} onOpenChange={setIsNaming} />
    </div>
  );
}

type HeaderProps = { folder: Folder; count: number; onBack: () => void };

function FolderHeader({ folder, count, onBack }: HeaderProps) {
  const [open, setOpen] = useState<'rename' | 'delete' | null>(null);
  const close = (isOpen: boolean) => !isOpen && setOpen(null);
  return (
    <div className="mb-5 flex items-center gap-2">
      <Button look="ghost" size="icon" onClick={onBack} aria-label="All docs">
        <ArrowLeftIcon size={18} aria-hidden />
      </Button>
      <FolderSimpleIcon size={22} weight="fill" className="shrink-0 text-accent" aria-hidden />
      <h2 className="heading min-w-0 truncate text-xl">{folder.name}</h2>
      <span className="text-muted">{count}</span>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          aria-label={`More for ${folder.name}`}
          className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink"
        >
          <DotsThreeIcon size={18} weight="bold" aria-hidden />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="start" sideOffset={4} className={menuStyle}>
            <DropdownMenu.Item onSelect={() => setOpen('rename')} className={menuItemStyle}>
              <PencilSimpleIcon size={17} className="text-muted" aria-hidden />
              Rename
            </DropdownMenu.Item>
            <DropdownMenu.Item
              onSelect={() => setOpen('delete')}
              className={`${menuItemStyle} text-danger`}
            >
              <TrashIcon size={17} aria-hidden />
              Delete folder
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <FolderNameDialog open={open === 'rename'} onOpenChange={close} folder={folder} />
      <DeleteFolderDialog
        open={open === 'delete'}
        onOpenChange={close}
        folder={folder}
        count={count}
        onDeleted={onBack}
      />
    </div>
  );
}

type CardProps = {
  folder: Folder;
  count: number;
  onOpen: () => void;
  onFiles: (files: File[]) => void;
};

/** Opens the folder. Files and documents can be dropped onto it. */
function FolderCard({ folder, count, onOpen, onFiles }: CardProps) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const [isTarget, setIsTarget] = useState(false);
  const move = useMutation({
    mutationFn: (documentId: string) => moveDocument(workspace.id, documentId, folder.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) }),
  });

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        onDragOver={(event) => {
          event.preventDefault();
          // The page around would show its own drop area.
          event.stopPropagation();
          setIsTarget(true);
        }}
        onDragLeave={() => setIsTarget(false)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setIsTarget(false);
          const documentId = event.dataTransfer.getData(DRAGGED);
          if (documentId) move.mutate(documentId);
          else onFiles([...event.dataTransfer.files]);
        }}
        className={cn(
          'raised flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition',
          isTarget && 'ring-2 ring-accent',
        )}
      >
        <FolderSimpleIcon size={22} weight="fill" className="shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{folder.name}</span>
          <span className="block text-[13px] text-muted">
            {move.isPending ? 'Moving…' : count === 0 ? 'Empty' : countText(count, 'item')}
          </span>
        </span>
      </button>
      <FormError error={move.error} onClose={move.reset} />
    </li>
  );
}

type RowProps = { document: DocumentInList; folders: Folder[] };

function DocumentRow({ document, folders }: RowProps) {
  const { id, kind, title, preview, file, updatedByName, updatedAt, decisionCount } = document;
  return (
    <li
      // Can be dragged onto a folder. "Move to" below does the same without a mouse.
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData(DRAGGED, id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      className="group relative flex gap-3.5 py-3.5"
    >
      <KindIcon document={document} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* The whole row opens it, but only the title is read out as the link. */}
          <Link
            to={id}
            draggable={false}
            className="min-w-0 font-medium wrap-anywhere underline-offset-3 group-hover:underline after:absolute after:inset-0"
          >
            {title}
          </Link>
          {decisionCount > 0 && <Chip tone="neutral">{countText(decisionCount, 'decision')}</Chip>}
        </div>
        {file ? (
          <p className="mt-0.5 text-muted">
            {typeName(file)}, {sizeText(file.size)}
          </p>
        ) : (
          kind !== 'file' &&
          preview.trim() !== '' && (
            <p className="mt-0.5 line-clamp-1 wrap-anywhere text-muted">{withoutSigns(preview)}</p>
          )
        )}
        <p className="mt-1 text-[13px] text-muted">
          {updatedByName}, <time dateTime={updatedAt.toISOString()}>{dayFormat.format(updatedAt)}</time>
        </p>
      </div>
      {folders.length > 0 && <MoveMenu document={document} folders={folders} />}
    </li>
  );
}

function KindIcon({ document: { kind, file } }: { document: DocumentInList }) {
  const style = 'mt-0.5 shrink-0 text-muted';
  if (kind === 'meeting') return <MicrophoneIcon size={19} className={style} aria-hidden />;
  if (!file) return <FileTextIcon size={19} className={style} aria-hidden />;
  if (file.contentType === 'application/pdf') {
    return <FilePdfIcon size={19} className={style} aria-hidden />;
  }
  if (file.contentType.startsWith('image/')) {
    return <FileImageIcon size={19} className={style} aria-hidden />;
  }
  return <FileIcon size={19} className={style} aria-hidden />;
}

/** "Move to" a folder, or out of one. Above the link of the row, so it can be clicked. */
function MoveMenu({ document, folders }: RowProps) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (folderId: string | null) => moveDocument(workspace.id, document.id, folderId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) }),
  });
  const places: { id: string | null; name: string }[] = [
    { id: null, name: 'Not in a folder' },
    ...folders,
  ];
  return (
    <div className="relative z-1 flex flex-col items-end gap-1">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          aria-label={`Move ${document.title}`}
          className="flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-hover hover:text-ink focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
        >
          {move.isPending ? <Spinner /> : <DotsThreeIcon size={18} weight="bold" aria-hidden />}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={14} className={menuStyle}>
            <DropdownMenu.Label className="px-2.5 py-1.5 text-[13px] text-muted">
              Move to
            </DropdownMenu.Label>
            {places.map((place) => {
              const isHere = place.id === document.folderId;
              return (
                <DropdownMenu.Item
                  key={place.id ?? 'top'}
                  disabled={isHere}
                  onSelect={() => move.mutate(place.id)}
                  className={menuItemStyle}
                >
                  {place.id ? (
                    <FolderSimpleIcon size={17} className="text-muted" aria-hidden />
                  ) : (
                    <ArrowLeftIcon size={17} className="text-muted" aria-hidden />
                  )}
                  <span className="max-w-56 truncate">{place.name}</span>
                  {isHere && <CheckIcon size={15} className="ml-auto text-muted" aria-hidden />}
                </DropdownMenu.Item>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <FormError error={move.error} onClose={move.reset} />
    </div>
  );
}

function Uploads({ uploads, onClear }: { uploads: Upload[]; onClear: () => void }) {
  if (uploads.length === 0) return null;
  const isBusy = uploads.some(({ state }) => state === 'busy');
  return (
    <section aria-label="Uploads" className="raised mt-4 rounded-xl p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <p role="status" className="text-[13px] font-medium">
          {isBusy ? 'Adding files…' : 'Files added'}
        </p>
        {!isBusy && (
          <Button look="ghost" size="icon" onClick={onClear} aria-label="Close the list">
            <XIcon size={16} aria-hidden />
          </Button>
        )}
      </div>
      <ul className="mt-1 flex flex-col">
        {uploads.map((upload) => (
          <li key={upload.key} className="flex items-start gap-2.5 rounded-lg px-1 py-1.5">
            <UploadState upload={upload} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{upload.name}</span>
              {upload.error && <span className="block text-[13px] text-danger">{upload.error}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UploadState({ upload: { state } }: { upload: Upload }): ReactNode {
  if (state === 'busy') {
    return (
      <span className="mt-0.5">
        <Spinner />
      </span>
    );
  }
  if (state === 'done') return <CheckIcon size={17} className="mt-0.5 text-accent" aria-hidden />;
  return <WarningIcon size={17} weight="fill" className="mt-0.5 text-danger" aria-hidden />;
}

function Empty({ isFolder, hasFolders }: { isFolder: boolean; hasFolders: boolean }) {
  if (hasFolders && !isFolder) return null;
  return (
    <div className="mx-auto mt-6 flex max-w-sm flex-col items-center rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <UploadSimpleIcon size={28} className="text-muted" aria-hidden />
      <h2 className="heading mt-3 text-lg">{isFolder ? 'This folder is empty' : 'No documents yet'}</h2>
      <p className="mt-2 leading-relaxed text-pretty text-muted">
        {isFolder
          ? 'Drop files here, or drag documents onto the folder on the Docs page.'
          : 'Drop PDFs, pictures or Markdown files here, write down how things work, or paste the transcript of a meeting.'}
      </p>
    </div>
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
