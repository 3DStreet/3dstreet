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
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut as firebaseSignOut
} from 'firebase/auth';
import { formatSharedMessage } from '../../i18n/sharedMessages';
import { getActiveLocale } from '../../utils/format';
import { setLastSignInProvider } from '../lastSignInProvider';
import {
  clearPendingEmail,
  emailLinkReturnUrl,
  setPendingEmail
} from '../emailLinkLanding';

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

/** What every way of signing in does once it succeeded. */
const completeSignIn = (user, providerId, provider, onAnalytics) => {
  setLastSignInProvider(providerId);
  clearPendingEmail();

  // Check if this is a new user (sign up) or existing user (sign in)
  const isNewUser = user.metadata.creationTime === user.metadata.lastSignInTime;

  onAnalytics?.(isNewUser ? 'user_signed_up' : 'sign_in_completed', {
    email: user.email,
    name: user.displayName,
    provider,
    user_id: user.uid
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
    completeSignIn(user, providerId, `${providerId}.com`, onAnalytics);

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

// Refusals the user can act on, each with its own message. Anything else is
// unexpected, and logged.
const EMAIL_LINK_ERRORS = {
  'auth/invalid-email': 'emailSignInErrorEmail',
  'auth/missing-email': 'emailSignInErrorEmail',
  'auth/invalid-action-code': 'emailSignInErrorLink',
  'auth/expired-action-code': 'emailSignInErrorLink',
  'auth/too-many-requests': 'emailSignInErrorTooMany',
  'auth/quota-exceeded': 'emailSignInErrorTooMany',
  'auth/user-disabled': 'emailSignInErrorDisabled'
};

const emailLinkErrorMessage = (error) => {
  const key = EMAIL_LINK_ERRORS[error.code];
  if (key) {
    // Whether the quota runs out is ours to notice, not the user's.
    if (error.code === 'auth/quota-exceeded') console.error(error);
    return formatSharedMessage(key);
  }
  if (
    isUnauthorizedDomainError(error) ||
    error.code === 'auth/unauthorized-continue-uri'
  ) {
    return formatSharedMessage('signInErrorDomain');
  }
  console.error('Email-link sign-in failed:', error);
  return formatSharedMessage('emailSignInErrorUnexpected', {
    error: error.message
  });
};

/**
 * Email a sign-in link that brings the user back to the page they are on.
 * Rejects with an Error whose message can be shown to the user.
 */
export const sendEmailSignInLink = async (email, firebaseAuth, onAnalytics) => {
  try {
    firebaseAuth.languageCode = getActiveLocale();
    await sendSignInLinkToEmail(firebaseAuth, email, {
      url: emailLinkReturnUrl(),
      handleCodeInApp: true
    });
  } catch (error) {
    onAnalytics?.('sign_in_email_link_failed', {
      step: 'send',
      code: error.code
    });
    throw new Error(emailLinkErrorMessage(error), { cause: error });
  }
  setPendingEmail(email);
  onAnalytics?.('sign_in_email_link_sent');
};

/**
 * Finish sign-in from an emailed link, with the address it was sent to.
 * Rejects with an Error whose message can be shown to the user; its `cause`
 * is Firebase's error.
 */
export const completeEmailSignIn = async (
  email,
  link,
  firebaseAuth,
  onAnalytics
) => {
  try {
    const { user } = await signInWithEmailLink(firebaseAuth, email, link);
    completeSignIn(user, 'email', 'email_link', onAnalytics);
    return user;
  } catch (error) {
    onAnalytics?.('sign_in_email_link_failed', {
      step: 'complete',
      code: error.code
    });
    throw new Error(emailLinkErrorMessage(error), { cause: error });
  }
};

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
