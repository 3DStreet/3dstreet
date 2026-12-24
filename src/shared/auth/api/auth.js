/**
 * Shared authentication API with dependency injection
 * No hard dependencies on STREET, PostHog, or app-specific infrastructure
 *
 * @author 3DStreet Team
 * @category Shared API
 */

import {
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut
} from 'firebase/auth';
import { formatSharedMessage } from '../../i18n/sharedMessages';
import { setLastSignInProvider } from '../lastSignInProvider';

// Firebase only completes OAuth sign-in on domains in the project's authorized
// list. On a community / self-hosted build Firebase throws either
// auth/unauthorized-domain or auth/requests-from-referer-...-are-blocked
// depending on the browser/flow — catch both.
const isUnauthorizedDomainError = (error) =>
  error.code === 'auth/unauthorized-domain' ||
  (typeof error.code === 'string' &&
    error.code.startsWith('auth/requests-from-referer-'));

// The user closed the provider's window, declined there, or picked another
// provider: not an error to report.
const CANCELLED_CODES = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled'
];

const PROVIDERS = {
  google: {
    name: 'Google',
    create: () => new GoogleAuthProvider()
  },
  microsoft: {
    name: 'Microsoft',
    create: () => new OAuthProvider('microsoft.com')
  },
  apple: {
    name: 'Apple',
    create: () => {
      const provider = new OAuthProvider('apple.com');
      provider.addScope('email');
      provider.addScope('name');
      return provider;
    }
  }
};

const signInErrorMessage = (error, name) => {
  if (error.code === 'auth/account-exists-with-different-credential') {
    return formatSharedMessage('signInErrorOtherProvider', { provider: name });
  }
  if (isUnauthorizedDomainError(error)) {
    return formatSharedMessage('signInErrorDomain');
  }
  // The popup opens only after async SDK work, so a slow connection can use up
  // the click. That work is done by the time this shows, so a second click
  // normally succeeds.
  if (error.code === 'auth/popup-blocked') {
    return formatSharedMessage('signInErrorPopupBlocked');
  }
  return formatSharedMessage('signInErrorUnexpected', {
    provider: name,
    error: error.message
  });
};

/**
 * Sign in with a provider's popup. Rejects when sign-in fails or is
 * cancelled; a cancel notifies nothing.
 *
 * @param {'google'|'microsoft'|'apple'} providerId
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @returns {Promise<Object>} Firebase user object
 */
export const signInWithProvider = async (
  providerId,
  firebaseAuth,
  onAnalytics,
  onNotification
) => {
  const { name, create } = PROVIDERS[providerId];
  try {
    const { user } = await signInWithPopup(firebaseAuth, create());
    setLastSignInProvider(providerId);

    // Check if this is a new user (sign up) or existing user (sign in)
    const isNewUser =
      user.metadata.creationTime === user.metadata.lastSignInTime;

    onAnalytics?.(isNewUser ? 'user_signed_up' : 'sign_in_completed', {
      email: user.email,
      name: user.displayName,
      provider: `${providerId}.com`,
      user_id: user.uid
    });

    onNotification?.(
      'success',
      formatSharedMessage('signInSuccess', { provider: name })
    );

    return user;
  } catch (error) {
    if (!CANCELLED_CODES.includes(error.code)) {
      onNotification?.('error', signInErrorMessage(error, name));
      // Expected refusals stay out of Sentry; a blocked popup is logged so we
      // can see how often it happens.
      if (
        error.code !== 'auth/account-exists-with-different-credential' &&
        !isUnauthorizedDomainError(error)
      ) {
        console.error(error);
      }
    }
    throw error;
  }
};

export const signInWithGoogle = (...args) =>
  signInWithProvider('google', ...args);

export const signInWithMicrosoft = (...args) =>
  signInWithProvider('microsoft', ...args);

export const signInWithApple = (...args) =>
  signInWithProvider('apple', ...args);

/**
 * Sign out the current user
 *
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @returns {Promise<void>}
 */
export const signOut = async (firebaseAuth, onAnalytics, onNotification) => {
  try {
    await firebaseSignOut(firebaseAuth);
    onAnalytics?.('sign_out_completed');
    onNotification?.('success', 'Successfully signed out');
  } catch (error) {
    onNotification?.('error', `Error signing out: ${error.message}`);
    console.error(error);
    throw error;
  }
};
