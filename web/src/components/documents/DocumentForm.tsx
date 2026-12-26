import { useState, type FormEvent, type ReactNode } from 'react';
import {
  MOST_DOCUMENT_CHARACTERS,
  MOST_MEETING_CHARACTERS,
  type DocumentKind,
} from '@driftline/shared';
import type { Draft } from '../../lib/draft';
import { Button } from '../ui/Button';
import { FormError } from '../ui/Messages';
import { TextArea } from '../ui/TextArea';
import { TextField } from '../ui/TextField';
import { RecordingField } from './RecordingField';

type Props = {
  kind: DocumentKind;
  draft: Draft;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  isSaving: boolean;
  error: Error | null;
  /** Adds a button that turns a recording into a transcript. */
  withRecording?: boolean;
  /** Something that has to be decided before saving. */
  children?: ReactNode;
};

/** Writing a document, new or not. */
export function DocumentForm(props: Props) {
  const { kind, draft, onChange, onSave, onCancel, isSaving, error, withRecording, children } =
    props;
  const [isListening, setIsListening] = useState(false);
  // What you type while the AI listens would be lost when its text arrives.
  const isLocked = isSaving || isListening;
  const isMeeting = kind === 'meeting';
  const isTooLongForAi = isMeeting && draft.body.length > MOST_MEETING_CHARACTERS;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isLocked) onSave();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <TextField
        label="Title"
        value={draft.title}
        onChange={(event) => onChange({ ...draft, title: event.target.value })}
        placeholder={isMeeting ? 'Kickoff with the client' : 'What this is about'}
        readOnly={isLocked}
        maxLength={200}
        required
        autoFocus={draft.title === ''}
      />
      <div>
        <p aria-hidden className="mb-1.5 font-medium">
          {isMeeting ? 'Transcript' : 'Text'}
        </p>
        {withRecording && (
          <RecordingField
            isListening={isListening}
            onListening={setIsListening}
            onText={(text) =>
              onChange({ ...draft, body: draft.body ? `${draft.body}\n\n${text}` : text })
            }
          />
        )}
        <TextArea
          label={isMeeting ? 'Transcript' : 'Text'}
          placeholder={
            isMeeting
              ? 'Sara: We launch on the 14th.\nTom: Then I finish the photos by Wednesday.'
              : undefined
          }
          value={draft.body}
          onChange={(event) => onChange({ ...draft, body: event.target.value })}
          readOnly={isLocked}
          maxLength={MOST_DOCUMENT_CHARACTERS}
          className="max-h-[60vh] min-h-72"
        />
        <p className="mt-1.5 text-[13px] leading-relaxed text-pretty text-muted">
          {isMeeting
            ? 'Paste what was said, with the names. Notes work too.'
            : '# makes a heading, - makes a list, **two stars** make text bold.'}
        </p>
        {isTooLongForAi && (
          <p role="status" className="mt-1.5 text-[13px] leading-relaxed text-pretty">
            The AI can read up to 15,000 characters at once. This has{' '}
            {draft.body.length.toLocaleString()}. Split it into two meetings to get decisions and
            tasks from it.
          </p>
        )}
      </div>
      {children}
      <FormError error={error} />
      <div className="flex items-center gap-2">
        <Button type="submit" isBusy={isSaving} disabled={draft.title.trim() === '' || isListening}>
          {isSaving ? 'Saving…' : 'Save'}
        </Button>
        <Button look="ghost" onClick={onCancel} disabled={isSaving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
