import { useState } from 'react';
import { isSendKey, TextArea } from '../ui/TextArea';

type Props = {
  label: string;
  saved: string;
  onSave: (text: string) => Promise<unknown>;
  placeholder?: string;
  maxLength: number;
  /** Enter saves. For text of one line, such as a title. It cannot be empty either. */
  isTitle?: boolean;
  className?: string;
};

/** Text you change where it stands. It saves when you leave it. */
export function EditableText({ label, saved, onSave, placeholder, maxLength, isTitle, className }: Props) {
  // Null while you are not typing. Then it shows what is saved, also when a teammate
  // changes it. What you are typing is never overwritten.
  const [draft, setDraft] = useState<string | null>(null);

  async function save() {
    if (draft === null) return;
    const text = draft.trim();
    if (text === saved || (isTitle && text === '')) return setDraft(null);
    try {
      await onSave(text);
      setDraft(null);
    } catch {
      // Keep what they typed. The panel shows what went wrong.
    }
  }

  return (
    <TextArea
      label={label}
      value={draft ?? saved}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        if (isTitle && isSendKey(event)) {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape' && draft !== null) {
          // The first Escape stops typing. The next one closes the panel.
          event.stopPropagation();
          setDraft(null);
        }
      }}
      className={className}
    />
  );
}
