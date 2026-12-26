import { MicrophoneIcon } from '@phosphor-icons/react';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { MOST_RECORDING_BYTES, recordingTypes } from '@driftline/shared';
import { transcribe } from '../../lib/api';
import { useProject, useWorkspace } from '../../lib/shell';
import { Button } from '../ui/Button';
import { FormError } from '../ui/Messages';

type Props = {
  isListening: boolean;
  onListening: (isListening: boolean) => void;
  onText: (text: string) => void;
};

/** Turns a recording into text. You correct it, and save it like any other transcript. */
export function RecordingField({ isListening, onListening, onText }: Props) {
  const workspace = useWorkspace();
  const project = useProject();
  const input = useRef<HTMLInputElement>(null);
  const listen = useMutation({
    mutationFn: (file: File) => transcribe(workspace.id, project.id, checkRecording(file)),
    onMutate: () => onListening(true),
    onSuccess: onText,
    onSettled: () => onListening(false),
  });
  return (
    <div className="mb-3 flex flex-col items-start gap-2">
      <input
        ref={input}
        type="file"
        aria-label="Recording"
        accept={[...Object.keys(recordingTypes), ...endings].join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // So that choosing the same file again counts as a change.
          event.target.value = '';
          if (file) listen.mutate(file);
        }}
        className="hidden"
      />
      <Button look="quiet" isBusy={isListening} onClick={() => input.current?.click()}>
        {!isListening && <MicrophoneIcon size={16} aria-hidden />}
        {isListening ? 'Listening…' : 'Upload a recording'}
      </Button>
      <p className="text-[13px] leading-relaxed text-pretty text-muted">
        The AI writes down what is said, but not by whom. Up to 4 MB, and the recording is not kept.
      </p>
      <FormError error={listen.error} onClose={listen.reset} />
    </div>
  );
}

const endings = [...new Set(Object.values(recordingTypes))].map((ending) => `.${ending}`);

/** Checks it before the upload. Throws what the person can do about it. */
function checkRecording(file: File): Blob {
  // Some systems do not know the type of an .m4a file, so its name has to be enough.
  const ending = file.name.split('.').at(-1)?.toLowerCase();
  const byName = Object.keys(recordingTypes).find((type) => recordingTypes[type] === ending);
  const type = file.type in recordingTypes ? file.type : byName;
  if (!type) throw new Error('This file is no recording that we can read. Try MP3 or M4A.');
  if (file.size > MOST_RECORDING_BYTES) {
    throw new Error('This recording is larger than 4 MB. Save it as a smaller MP3, or cut it in two.');
  }
  return new Blob([file], { type });
}
