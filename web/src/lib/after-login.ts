import { useLocation } from 'react-router';

/** What another page can hand to the login and sign-up pages. */
export type AfterLogin = {
  /** Where to go once logged in. */
  from?: string;
  /** Fills in the email field, for someone who opened an invite. */
  email?: string;
};

export function useAfterLogin(): AfterLogin {
  return (useLocation().state as AfterLogin | null) ?? {};
}
