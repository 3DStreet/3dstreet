/**
 * Shared SignInModal component
 * Reusable sign-in modal for the editor, the generator and Bollard Buddy
 *
 * @author 3DStreet Team
 * @category Shared Components
 */

import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { AppleLogo, GoogleLogo, Loader, MicrosoftLogo } from '@shared/icons';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import Modal from '../../components/Modal/Modal.jsx';
import styles from './SignInModal.module.scss';
import { signInWithProvider } from '../api/auth';
import { getLastSignInProvider } from '../lastSignInProvider';

const PROVIDERS = [
  { id: 'google', name: 'Google', Logo: GoogleLogo },
  { id: 'microsoft', name: 'Microsoft', Logo: MicrosoftLogo },
  { id: 'apple', name: 'Apple', Logo: AppleLogo }
];

// After a successful sign-in the popup closes, and focus returns here, a
// moment before Firebase resolves. Wait that out before treating the return
// of focus as a cancel.
const FOCUS_RETURN_GRACE_MS = 1000;

/**
 * SignInModal Component
 *
 * @param {boolean} isOpen - Whether the modal is open
 * @param {Function} onClose - Callback when modal is closed
 * @param {string} [message] - Why to sign in (default: "Sign in to continue", localized)
 * @param {Object} firebaseAuth - Firebase auth instance
 * @param {Function} [prepareSignIn] - Optional async work to finish before the buttons accept clicks, so the popup opens straight from the click; must not reject
 * @param {Function} [onAnalytics] - Optional analytics callback (eventName, properties)
 * @param {Function} [onNotification] - Optional notification callback (type, message) for success; errors show in the dialog
 * @param {Function} [onSuccess] - Optional work to run after sign-in, before the modal closes
 * @param {React.Component} [LoadingComponent] - Optional overlay shown while onSuccess runs
 */
const SignInModal = ({
  isOpen,
  onClose,
  message,
  firebaseAuth,
  prepareSignIn,
  onAnalytics,
  onNotification,
  onSuccess,
  LoadingComponent
}) => {
  const t = useSharedMessages();
  const [busyProvider, setBusyProvider] = useState(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [lastProvider, setLastProvider] = useState(null);
  const [isReady, setIsReady] = useState(!prepareSignIn);
  // Identifies the latest click: an earlier popup may still settle after the
  // user picked another provider.
  const attemptRef = useRef(0);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setLastProvider(getLastSignInProvider());
    } else {
      attemptRef.current++;
      setBusyProvider(null);
      setErrorMessage(null);
    }
  }, [isOpen]);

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

  // Firebase reports a closed popup only 10 to 18 s later. Free the buttons
  // when the user is back in this window instead; if the popup succeeds after
  // that, onSignInClick still finishes the sign-in.
  useEffect(() => {
    if (!busyProvider) return;
    let timer;
    const onFocus = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setBusyProvider(null), FOCUS_RETURN_GRACE_MS);
    };
    const onBlur = () => clearTimeout(timer);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [busyProvider]);

  const canClick = isReady && !busyProvider && !isFinishing;

  const onSignInClick = async (provider) => {
    if (!canClick) return;
    const attempt = ++attemptRef.current;
    setErrorMessage(null);
    setBusyProvider(provider);
    onAnalytics?.('sign_in_provider_clicked', {
      provider,
      last_used_provider: lastProvider,
      is_last_used: provider === lastProvider
    });

    try {
      await signInWithProvider(
        provider,
        firebaseAuth,
        onAnalytics,
        (type, text) => {
          if (type !== 'error') onNotification?.(type, text);
          else if (attempt === attemptRef.current) setErrorMessage(text);
        }
      );
    } catch {
      // Shown in the dialog, which stays open so the user can retry
      if (attempt === attemptRef.current) setBusyProvider(null);
      return;
    }

    // The user closed the dialog meanwhile: they're signed in, but what they
    // opened it for was cancelled, and another modal may be open by now.
    if (!isOpenRef.current) return;

    // Sign-in itself succeeded: run post-sign-in work (e.g. saving a scene
    // that may fail with SceneTooLargeError) without trapping the already-
    // signed-in user inside this modal (which would also hide SaveStatusBanner).
    setBusyProvider(null);
    if (onSuccess) {
      setIsFinishing(true);
      try {
        await onSuccess();
      } catch (postSignInError) {
        console.error('Post-sign-in action failed:', postSignInError);
      }
      setIsFinishing(false);
    }
    onClose();
  };

  return (
    <>
      <Modal
        className={styles.modalWrapper}
        isOpen={isOpen}
        onClose={onClose}
        titleElement={null}
      >
        <div className={styles.contentWrapper}>
          <h2 className={styles.title}>{t('signInOrCreateAccount')}</h2>
          <p className={styles.message}>{message ?? t('signInToContinue')}</p>
          {errorMessage && (
            <p role="alert" className={styles.error}>
              {errorMessage}
            </p>
          )}
          <div className={styles.providers}>
            {PROVIDERS.map(({ id, name, Logo }) => {
              const isBusy = busyProvider === id;
              const isLastUsed = lastProvider === id;
              return (
                // aria-disabled, not disabled: the clicked button keeps
                // keyboard focus while its popup is open.
                <button
                  key={id}
                  type="button"
                  className={classNames(
                    styles.signInButton,
                    isLastUsed && styles.lastUsed
                  )}
                  aria-disabled={!canClick}
                  aria-busy={isBusy}
                  onClick={() => onSignInClick(id)}
                >
                  {isBusy ? (
                    <Loader
                      className={classNames(styles.icon, styles.spinner)}
                    />
                  ) : (
                    <Logo className={styles.icon} />
                  )}
                  <span>{t('continueWithProvider', { provider: name })}</span>
                  {isLastUsed && (
                    <span className={styles.lastUsedLabel}>
                      {t('signInLastUsed')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!isReady && (
            <div role="status" className={styles.preparing}>
              {t('signInPreparing')}
            </div>
          )}
        </div>
      </Modal>
      {isFinishing && LoadingComponent && <LoadingComponent />}
    </>
  );
};

export { SignInModal };
