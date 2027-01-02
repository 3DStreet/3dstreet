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
import {
  completeEmailSignIn,
  sendEmailSignInLink,
  signInWithProvider
} from '../api/auth';
import { getLastSignInProvider } from '../lastSignInProvider';
import {
  clearLandedEmailLink,
  clearPendingEmail,
  getLandedEmailLink,
  getPendingEmail,
  isEmailLinkEnabled
} from '../emailLinkLanding';
import { CheckEmail, EmailForm } from './EmailSignIn';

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
 * Opens by itself on a page opened from a sign-in email, to finish that
 * sign-in (docs/email-link-sign-in.md), so every app keeps it mounted.
 *
 * @param {boolean} isOpen - Whether the modal is open
 * @param {Function} onClose - Callback when modal is closed
 * @param {string} [message] - What signing in is for, shown under the title; it should not repeat it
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
  // Where the sign-in link went: shows "Check your email".
  const [sentTo, setSentTo] = useState(null);
  // This page was opened from a sign-in link: 'finishing' | 'confirm' (the
  // address isn't known on this device) | 'done' | 'failed'.
  const [landing, setLanding] = useState(() =>
    getLandedEmailLink() ? 'finishing' : null
  );
  const finishingRef = useRef(false);
  const landingStartedRef = useRef(false);
  const isShown = isOpen || !!landing;

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setLastProvider(getLastSignInProvider());
    } else {
      attemptRef.current++;
      setBusyProvider(null);
      setErrorMessage(null);
      setSentTo(null);
    }
  }, [isOpen]);

  const onAnalyticsRef = useRef(onAnalytics);
  useEffect(() => {
    onAnalyticsRef.current = onAnalytics;
  });
  useEffect(() => {
    if (isOpen) onAnalyticsRef.current?.('sign_in_opened');
  }, [isOpen]);

  useEffect(() => {
    if (!isShown || !prepareSignIn) return;
    let cancelled = false;
    setIsReady(false);
    prepareSignIn().then(() => {
      if (!cancelled) setIsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isShown, prepareSignIn]);

  // Firebase reports a closed popup only 10 to 18 s later. Free the buttons
  // when the user is back in this window instead; if the popup succeeds after
  // that, onSignInClick still finishes the sign-in.
  useEffect(() => {
    if (!busyProvider || busyProvider === 'email') return;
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

    await finish();
  };

  // Sign-in itself succeeded: run post-sign-in work (e.g. saving a scene
  // that may fail with SceneTooLargeError) without trapping the already-
  // signed-in user inside this modal (which would also hide SaveStatusBanner).
  const finish = async () => {
    setBusyProvider(null);
    // A popup and an emailed link can both succeed: finish once.
    if (finishingRef.current) return;
    finishingRef.current = true;
    if (onSuccess) {
      setIsFinishing(true);
      try {
        await onSuccess();
      } catch (postSignInError) {
        console.error('Post-sign-in action failed:', postSignInError);
      }
      setIsFinishing(false);
    }
    finishingRef.current = false;
    onClose();
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // The emailed link opens in another tab of this browser, and Firebase signs
  // every tab in. This one holds the user's work, so it finishes here.
  useEffect(() => {
    if (!sentTo) return;
    return firebaseAuth?.onAuthStateChanged?.((user) => {
      if (user) finishRef.current();
    });
  }, [sentTo, firebaseAuth]);

  /** @returns {Promise<boolean>} Whether the link was sent */
  const sendLink = async (email) => {
    const attempt = ++attemptRef.current;
    setErrorMessage(null);
    try {
      await sendEmailSignInLink(email, firebaseAuth, onAnalytics);
      return attempt === attemptRef.current;
    } catch (error) {
      if (attempt === attemptRef.current) setErrorMessage(error.message);
      return false;
    }
  };

  const onEmailSubmit = async (email) => {
    if (!canClick) return;
    setBusyProvider('email');
    onAnalytics?.('sign_in_provider_clicked', {
      provider: 'email',
      last_used_provider: lastProvider,
      is_last_used: lastProvider === 'email'
    });
    const sent = await sendLink(email);
    setBusyProvider((busy) => (busy === 'email' ? null : busy));
    if (!sent) return;
    // After an expired link this page has no one waiting behind it, but the
    // dialog stays to say where the new link went.
    setSentTo(email);
  };

  const backToOptions = () => {
    attemptRef.current++;
    clearPendingEmail();
    setSentTo(null);
    setErrorMessage(null);
  };

  const close = () => {
    clearLandedEmailLink();
    setLanding(null);
    setSentTo(null);
    setErrorMessage(null);
    if (isOpen) onClose();
  };

  const finishFromLink = async (email, isSameBrowser) => {
    setErrorMessage(null);
    setLanding('finishing');
    await prepareSignIn?.();
    try {
      await completeEmailSignIn(
        email,
        getLandedEmailLink(),
        firebaseAuth,
        onAnalytics
      );
    } catch (error) {
      // Opened twice: the first time signed them in.
      const isUsedLink = error.cause?.code === 'auth/invalid-action-code';
      await firebaseAuth?.authStateReady?.();
      if (isUsedLink && firebaseAuth?.currentUser) {
        close();
        return;
      }
      setErrorMessage(error.message);
      // A mistyped address can be corrected; otherwise it takes a new link.
      const canRetry = error.cause?.code === 'auth/invalid-email';
      if (!canRetry) clearLandedEmailLink();
      setLanding(canRetry ? 'confirm' : 'failed');
      return;
    }
    clearLandedEmailLink();
    onNotification?.('success', t('emailSignInSuccess'));
    // The tab that asked for the link may hold unsaved work: point to it.
    if (isSameBrowser) setLanding('done');
    else close();
  };

  useEffect(() => {
    if (landing !== 'finishing' || landingStartedRef.current) return;
    landingStartedRef.current = true;
    const email = getPendingEmail();
    onAnalytics?.('sign_in_email_link_opened', { same_browser: !!email });
    if (email) finishFromLink(email, true);
    else setLanding('confirm');
    // Once, for the link this page was opened from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const error = errorMessage && (
    <p role="alert" className={styles.error}>
      {errorMessage}
    </p>
  );

  const renderLanding = () => {
    if (landing === 'finishing') {
      return (
        <p role="status" className={styles.finishing}>
          <Loader className={classNames(styles.icon, styles.spinner)} />
          {t('emailSignInFinishing')}
        </p>
      );
    }
    if (landing === 'done') {
      return (
        <>
          <h2 className={styles.title}>{t('emailSignInDoneTitle')}</h2>
          <p className={styles.message}>{t('emailSignInDone')}</p>
          <div className={styles.providers}>
            <button
              type="button"
              className={classNames(styles.signInButton, styles.primary)}
              onClick={close}
            >
              {t('emailSignInContinueHere')}
            </button>
          </div>
        </>
      );
    }
    return (
      <>
        <h2 className={styles.title}>{t('emailSignInConfirmTitle')}</h2>
        <p className={styles.message}>{t('emailSignInConfirm')}</p>
        {error}
        <div className={styles.providers}>
          <EmailForm
            key="confirm"
            submitLabel={t('emailSignInFinish')}
            onSubmit={(email) => finishFromLink(email, false)}
            autoFocus
          />
        </div>
      </>
    );
  };

  const lastUsedLabel = (
    <span className={styles.lastUsedLabel}>{t('signInLastUsed')}</span>
  );

  return (
    <>
      <div className={classNames(landing && styles.landing)}>
        <Modal
          className={styles.modalWrapper}
          isOpen={isShown}
          onClose={close}
          titleElement={null}
        >
          <div className={styles.contentWrapper}>
            {sentTo ? (
              <>
                <h2 className={styles.title}>{t('emailSignInCheckTitle')}</h2>
                {error}
                <CheckEmail
                  email={sentTo}
                  onResend={() => sendLink(sentTo)}
                  onBack={backToOptions}
                />
              </>
            ) : landing && landing !== 'failed' ? (
              renderLanding()
            ) : (
              <>
                <h2 className={styles.title}>{t('signInOrCreateAccount')}</h2>
                {message && <p className={styles.message}>{message}</p>}
                {error}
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
                        <span>
                          {t('continueWithProvider', { provider: name })}
                        </span>
                        {isLastUsed && lastUsedLabel}
                      </button>
                    );
                  })}
                  {isEmailLinkEnabled() && (
                    <>
                      <div className={styles.divider}>{t('emailSignInOr')}</div>
                      <EmailForm
                        submitLabel={t('emailSignInSend')}
                        onSubmit={onEmailSubmit}
                        isBusy={busyProvider === 'email'}
                        isDisabled={!canClick}
                        badge={lastProvider === 'email' && lastUsedLabel}
                      />
                    </>
                  )}
                </div>
              </>
            )}
            {!isReady && landing !== 'finishing' && landing !== 'done' && (
              <div role="status" className={styles.preparing}>
                {t('signInPreparing')}
              </div>
            )}
          </div>
        </Modal>
      </div>
      {isFinishing && LoadingComponent && <LoadingComponent />}
    </>
  );
};

export { SignInModal };
