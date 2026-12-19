/**
 * Shared SignInModal component
 * Reusable sign-in modal for both main app and image generator
 *
 * @author 3DStreet Team
 * @category Shared Components
 */

import { useEffect, useState } from 'react';
import {
  GoogleSignInButtonSVG,
  SignInMicrosoftIconSVG,
  SignInAppleIconSVG
} from '@shared/icons';
import Modal from '../../components/Modal/Modal.jsx';
import styles from './SignInModal.module.scss';
import {
  signInWithGoogle,
  signInWithMicrosoft,
  signInWithApple
} from '../api/auth';

/**
 * SignInModal Component
 *
 * @param {boolean} isOpen - Whether the modal is open
 * @param {Function} onClose - Callback when modal is closed
 * @param {string} [message] - Custom message to display (default: "Sign in to continue")
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [prepareSignIn] - Optional async work to finish before the buttons accept clicks, so the popup opens straight from the click; must not reject
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message)
 * @param {Function} [onSuccess] - Optional callback after successful sign-in
 * @param {React.Component} [LoadingComponent] - Optional custom loading component
 * @param {string} [loadingMessage] - Message to show while authenticating (default: "Signing in...")
 */
const SignInModal = ({
  isOpen,
  onClose,
  message = 'Sign in to continue',
  firebaseAuth,
  prepareSignIn,
  onAnalytics,
  onNotification,
  onSuccess,
  LoadingComponent,
  loadingMessage = 'Signing in...'
}) => {
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isReady, setIsReady] = useState(!prepareSignIn);

  useEffect(() => {
    if (!isOpen || !prepareSignIn) return;
    let cancelled = false;
    setIsReady(false);
    prepareSignIn().then(() => {
      if (!cancelled) setIsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, prepareSignIn]);

  const onSignInClick = async (provider = 'google') => {
    if (!isReady) return;
    setIsAuthenticating(true);
    try {
      if (provider === 'google') {
        await signInWithGoogle(firebaseAuth, onAnalytics, onNotification);
      } else if (provider === 'microsoft') {
        await signInWithMicrosoft(firebaseAuth, onAnalytics, onNotification);
      } else if (provider === 'apple') {
        await signInWithApple(firebaseAuth, onAnalytics, onNotification);
      }

      // Sign-in itself succeeded: run post-sign-in work (e.g. saving a scene
      // that may fail with SceneTooLargeError) without trapping the already-
      // signed-in user inside this modal (which would also hide SaveStatusBanner).
      try {
        if (onSuccess) {
          await onSuccess();
        }
      } catch (postSignInError) {
        console.error('Post-sign-in action failed:', postSignInError);
      }

      // Successfully signed in, close modal
      onClose();
    } catch (error) {
      // Don't close modal on error so user can retry
    } finally {
      setIsAuthenticating(false);
    }
  };

  return (
    <>
      <Modal className={styles.modalWrapper} isOpen={isOpen} onClose={onClose}>
        <div className={styles.contentWrapper}>
          <h2 className={styles.title}>Sign in</h2>
          <div className={styles.content}>
            <p className={styles.p1}>{message}</p>
          </div>
          <div
            onClick={() => onSignInClick('google')}
            onKeyDown={(e) => e.key === 'Enter' && onSignInClick('google')}
            role="button"
            tabIndex={0}
            aria-disabled={!isReady}
            aria-label="Sign in with Google"
            className={styles.signInButton}
          >
            <GoogleSignInButtonSVG />
          </div>
          <div
            onClick={() => onSignInClick('microsoft')}
            onKeyDown={(e) => e.key === 'Enter' && onSignInClick('microsoft')}
            role="button"
            tabIndex={0}
            aria-disabled={!isReady}
            aria-label="Sign in with Microsoft"
            className={styles.signInButton}
            style={{ transform: 'scale(0.85)' }}
          >
            <SignInMicrosoftIconSVG />
          </div>
          <div
            onClick={() => onSignInClick('apple')}
            onKeyDown={(e) => e.key === 'Enter' && onSignInClick('apple')}
            role="button"
            tabIndex={0}
            aria-disabled={!isReady}
            aria-label="Sign in with Apple"
            className={styles.signInButton}
          >
            <SignInAppleIconSVG />
          </div>
          {!isReady && (
            <div role="status" style={{ textAlign: 'center' }}>
              Preparing sign-in...
            </div>
          )}
          {isAuthenticating && !LoadingComponent && (
            <div style={{ marginTop: '20px', textAlign: 'center' }}>
              {loadingMessage}
            </div>
          )}
        </div>
      </Modal>
      {isAuthenticating && LoadingComponent && <LoadingComponent />}
    </>
  );
};

export { SignInModal };
