import { useCurrentUser } from './queries';
import { forget, remember, useRemembered } from './remember';

export type Draft = {
  title: string;
  body: string;
  /** The version of the document you started from. 0 for a new one. */
  version: number;
};

/** What you typed but did not save yet. This browser remembers it, so a closed tab or a
    lost connection costs no work. No draft means that you are not editing. */
export function useDraft(name: string) {
  const key = `driftline-draft-${useCurrentUser().data?.id}-${name}`;
  const [text] = useRemembered([key]);
  return {
    draft: text ? (JSON.parse(text) as Draft) : null,
    write: (draft: Draft) => remember(key, JSON.stringify(draft)),
    forgetDraft: () => forget(key),
  };
}
