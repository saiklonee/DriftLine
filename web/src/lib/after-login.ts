import { useLocation } from 'react-router';

/** What another page can hand to the login and sign-up pages. */
export type AfterLogin = {
  /** Where to go once logged in. */
  from?: string;
  /** Fills in the email field, for someone who opened an invite. */
  email?: string;
};

export function useAfterLogin(): AfterLogin {
  const { state, search } = useLocation();
  return (state as AfterLogin | null) ?? connectAfterLogin(search) ?? {};
}

/**
 * An app such as Claude sent this person, and the API sent them here to log in first. It
 * added a signature and some notes to the question of the app. Once they are logged in, we
 * ask the same question again, so those are left out.
 */
function connectAfterLogin(search: string): AfterLogin | null {
  const question = new URLSearchParams(search);
  if (!question.has('client_id') || !question.has('sig')) return null;
  for (const name of [...question.keys()]) {
    if (name === 'sig' || name === 'exp' || name.startsWith('ba_')) question.delete(name);
  }
  // They have just done that.
  if (question.get('prompt') === 'login') question.delete('prompt');
  return { from: `/api/auth/oauth2/authorize?${question}` };
}

/** This address belongs to the API, so the browser has to load it like a new page. */
export function isOfApi(address: string) {
  return address.startsWith('/api/');
}
