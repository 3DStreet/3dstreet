/**
 * The provider last used to sign in on this device, so the sign-in dialog can
 * point it out (#2223). Kept after sign-out, since that's when it helps.
 * Stores the provider only: never an email, name or uid.
 */
const STORAGE_KEY = '3dstreet.lastSignInProvider';

/** @returns {'google'|'microsoft'|'apple'|'email'|null|string} */
export function getLastSignInProvider() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage unavailable (private mode, sandboxed iframe)
  }
}

export function setLastSignInProvider(provider) {
  try {
    localStorage.setItem(STORAGE_KEY, provider);
  } catch {
    // storage unavailable: the dialog just shows no "Last used" label
  }
}
