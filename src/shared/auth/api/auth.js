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

// Firebase only completes OAuth sign-in on domains in the project's authorized
// list. On a community / self-hosted build Firebase throws either
// auth/unauthorized-domain or auth/requests-from-referer-...-are-blocked
// depending on the browser/flow — catch both.
const isUnauthorizedDomainError = (error) =>
  error.code === 'auth/unauthorized-domain' ||
  (typeof error.code === 'string' &&
    error.code.startsWith('auth/requests-from-referer-'));

const UNAUTHORIZED_DOMAIN_MESSAGE =
  'Sign-in isn’t available on this deployment. This is a community or self-hosted build of 3DStreet. ' +
  'For cloud services use the official site (3dstreet.app)';

// The popup opens only after async SDK work, so a slow connection can use up
// the click. That work is done by the time this shows, so a second click
// normally succeeds.
const POPUP_BLOCKED_MESSAGE =
  'Your browser blocked the sign-in window. Please click the sign-in button again. ' +
  'If it keeps happening, allow pop-ups for this site.';

/**
 * Sign in with Google
 *
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @returns {Promise<Object>} Firebase user object
 */
export const signInWithGoogle = async (
  firebaseAuth,
  onAnalytics,
  onNotification
) => {
  try {
    const { user } = await signInWithPopup(
      firebaseAuth,
      new GoogleAuthProvider()
    );

    // Check if this is a new user (sign up) or existing user (sign in)
    const isNewUser =
      user.metadata.creationTime === user.metadata.lastSignInTime;

    // Fire analytics event if callback provided
    if (onAnalytics) {
      const eventName = isNewUser ? 'user_signed_up' : 'sign_in_completed';
      onAnalytics(eventName, {
        email: user.email,
        name: user.displayName,
        provider: 'google.com',
        user_id: user.uid
      });
    }

    onNotification?.('success', 'Successfully signed in with Google!');

    return user;
  } catch (error) {
    // Handle specific error for account-exists-with-different-credential
    if (error.code === 'auth/account-exists-with-different-credential') {
      onNotification?.(
        'error',
        'Cannot use Google login with your email, try using Microsoft login instead.'
      );
    } else if (isUnauthorizedDomainError(error)) {
      onNotification?.('error', UNAUTHORIZED_DOMAIN_MESSAGE);
    } else if (error.code === 'auth/popup-blocked') {
      onNotification?.('error', POPUP_BLOCKED_MESSAGE);
      console.error(error); // reaches Sentry, so we can see how often
    } else {
      onNotification?.(
        'error',
        `Unexpected error using Google for login: ${error.message}`
      );
      console.error(error);
    }
    throw error;
  }
};

/**
 * Sign in with Microsoft
 *
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @returns {Promise<Object>} Firebase user object
 */
export const signInWithMicrosoft = async (
  firebaseAuth,
  onAnalytics,
  onNotification
) => {
  try {
    const provider = new OAuthProvider('microsoft.com');
    const { user } = await signInWithPopup(firebaseAuth, provider);

    // Check if this is a new user (sign up) or existing user (sign in)
    const isNewUser =
      user.metadata.creationTime === user.metadata.lastSignInTime;

    // Fire analytics event if callback provided
    if (onAnalytics) {
      const eventName = isNewUser ? 'user_signed_up' : 'sign_in_completed';
      onAnalytics(eventName, {
        email: user.email,
        name: user.displayName,
        provider: 'microsoft.com',
        user_id: user.uid
      });
    }

    onNotification?.(
      'success',
      'Successful login with Microsoft authentication.'
    );

    return user;
  } catch (error) {
    // Handle specific error for account-exists-with-different-credential
    if (error.code === 'auth/account-exists-with-different-credential') {
      onNotification?.(
        'error',
        'Cannot use Microsoft login with your email, try using Google login instead.'
      );
    } else if (isUnauthorizedDomainError(error)) {
      onNotification?.('error', UNAUTHORIZED_DOMAIN_MESSAGE);
    } else if (error.code === 'auth/popup-blocked') {
      onNotification?.('error', POPUP_BLOCKED_MESSAGE);
      console.error(error); // reaches Sentry, so we can see how often
    } else {
      onNotification?.(
        'error',
        `Unexpected error using Microsoft for login: ${error.message}`
      );
      console.error(error);
    }
    throw error;
  }
};

/**
 * Sign in with Apple
 *
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @returns {Promise<Object>} Firebase user object
 */
export const signInWithApple = async (
  firebaseAuth,
  onAnalytics,
  onNotification
) => {
  try {
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    const { user } = await signInWithPopup(firebaseAuth, provider);

    // Check if this is a new user (sign up) or existing user (sign in)
    const isNewUser =
      user.metadata.creationTime === user.metadata.lastSignInTime;

    // Fire analytics event if callback provided
    if (onAnalytics) {
      const eventName = isNewUser ? 'user_signed_up' : 'sign_in_completed';
      onAnalytics(eventName, {
        email: user.email,
        name: user.displayName,
        provider: 'apple.com',
        user_id: user.uid
      });
    }

    onNotification?.('success', 'Successfully signed in with Apple!');

    return user;
  } catch (error) {
    // Handle specific error for account-exists-with-different-credential
    if (error.code === 'auth/account-exists-with-different-credential') {
      onNotification?.(
        'error',
        'Cannot use Apple login with your email, try using Google or Microsoft login instead.'
      );
    } else if (isUnauthorizedDomainError(error)) {
      onNotification?.('error', UNAUTHORIZED_DOMAIN_MESSAGE);
    } else if (error.code === 'auth/popup-blocked') {
      onNotification?.('error', POPUP_BLOCKED_MESSAGE);
      console.error(error); // reaches Sentry, so we can see how often
    } else {
      onNotification?.(
        'error',
        `Unexpected error using Apple for login: ${error.message}`
      );
      console.error(error);
    }
    throw error;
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
