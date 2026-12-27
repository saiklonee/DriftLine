import { DownloadSimpleIcon, FileIcon } from '@phosphor-icons/react';
import { SHOWN_FILE_TYPES, type Document, type FileInfo } from '@driftline/shared';
import { fileAddress } from '../../lib/api';
import { useWorkspace } from '../../lib/shell';
import { buttonStyle } from '../ui/Button';

/** An uploaded file: a preview of PDFs and pictures, and a download for every file. */
export function FileView({ document, file }: { document: Document; file: FileInfo }) {
  const workspace = useWorkspace();
  const address = fileAddress(workspace.id, document.id);
  const isPicture = file.contentType.startsWith('image/');
  const isShown = SHOWN_FILE_TYPES.includes(file.contentType);
  return (
    <div className="mt-7 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-muted">
          {typeName(file)}, {sizeText(file.size)}
        </p>
        <span className="flex-1" />
        <a href={fileAddress(workspace.id, document.id, true)} className={buttonStyle()}>
          <DownloadSimpleIcon size={16} aria-hidden />
          Download
        </a>
      </div>
      {isShown && isPicture && (
        <img
          src={address}
          alt={document.title}
          className="max-h-[70vh] w-full rounded-xl bg-hover object-contain"
        />
      )}
      {isShown && !isPicture && (
        <iframe
          src={address}
          title={document.title}
          className="h-[75vh] w-full rounded-xl border border-line bg-white"
        />
      )}
      {!isShown && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line py-12 text-center">
          <FileIcon size={32} className="text-muted" aria-hidden />
          <p className="text-muted">There is no preview for this kind of file. Download it to open it.</p>
        </div>
      )}
    </div>
  );
}

/** "PDF" or "PNG", from the end of the name. */
export function typeName({ name, contentType }: FileInfo) {
  const ending = /\.([a-z0-9]{1,6})$/i.exec(name)?.[1];
  if (ending) return ending.toUpperCase();
  return contentType === 'application/octet-stream' ? 'File' : contentType;
}

export function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
