/**
 * The email parts of the sign-in dialog (#2193): the address form, used to ask
 * for a link and to confirm the address on another device, and the "Check your
 * email" view. SignInModal owns the state.
 */
import { useEffect, useId, useState } from 'react';
import classNames from 'classnames';
import { Loader } from '@shared/icons';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import styles from './SignInModal.module.scss';

const RESEND_DELAY_S = 30;

/**
 * @param {string} submitLabel
 * @param {Function} onSubmit - Called with the trimmed address
 * @param {boolean} isBusy - This form's own work is running
 * @param {boolean} isDisabled - Something else in the dialog is running
 * @param {boolean} [autoFocus]
 * @param {React.ReactNode} [badge] - e.g. the "Last used" label
 */
export const EmailForm = ({
  submitLabel,
  onSubmit,
  isBusy,
  isDisabled,
  autoFocus,
  badge
}) => {
  const t = useSharedMessages();
  const id = useId();
  const [email, setEmail] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!isBusy && !isDisabled) onSubmit(email.trim());
  };

  return (
    <form className={styles.emailForm} onSubmit={handleSubmit}>
      <label htmlFor={id} className={styles.visuallyHidden}>
        {t('emailSignInLabel')}
      </label>
      <input
        id={id}
        type="email"
        name="email"
        autoComplete="email"
        required
        autoFocus={autoFocus}
        placeholder={t('emailSignInLabel')}
        className={styles.emailInput}
        value={email}
        readOnly={isBusy}
        onChange={(event) => setEmail(event.target.value)}
      />
      <button
        type="submit"
        className={classNames(styles.signInButton, styles.primary)}
        aria-disabled={isBusy || isDisabled}
        aria-busy={isBusy}
      >
        {isBusy && (
          <Loader className={classNames(styles.icon, styles.spinner)} />
        )}
        <span>{submitLabel}</span>
        {badge}
      </button>
    </form>
  );
};

/**
 * @param {string} email - Where the link went
 * @param {Function} onResend - Returns a promise of whether it was sent
 * @param {Function} onBack
 */
export const CheckEmail = ({ email, onResend, onBack }) => {
  const t = useSharedMessages();
  const [isSending, setIsSending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_DELAY_S);
  const canResend = !isSending && secondsLeft === 0;

  useEffect(() => {
    if (secondsLeft === 0) return;
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const resend = async () => {
    if (!canResend) return;
    setIsSending(true);
    const sent = await onResend();
    setIsSending(false);
    if (sent) setSecondsLeft(RESEND_DELAY_S);
  };

  // The address stands out, wherever the translation puts it.
  const [before, after] = t('emailSignInSentTo', { email: '\n' }).split('\n');

  return (
    <>
      <p role="status" className={styles.message}>
        {before}
        <strong className={styles.address}>{email}</strong>
        {after}
      </p>
      <p className={styles.hint}>{t('emailSignInKeepOpen')}</p>
      <div className={styles.providers}>
        <button
          type="button"
          className={styles.signInButton}
          aria-disabled={!canResend}
          aria-busy={isSending}
          onClick={resend}
        >
          {secondsLeft > 0
            ? t('emailSignInResendIn', { seconds: secondsLeft })
            : t('emailSignInResend')}
        </button>
        <button type="button" className={styles.textButton} onClick={onBack}>
          {t('emailSignInOtherOptions')}
        </button>
      </div>
    </>
  );
};
