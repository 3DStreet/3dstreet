import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import { dialogStore, settleDialog, cancelValue } from './dialogStore';
import styles from './DialogHost.module.scss';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Renders the head of the dialog queue (#2192). Mounted once per page by
 * `ensureDialogHost()` in ./dialog.js, so callers never mount it themselves.
 */
export function DialogHost() {
  const request = useStore(dialogStore, (s) => s.queue[0]);
  if (!request) return null;
  // Keyed by id so each dialog starts with fresh input/error state.
  return <DialogView key={request.id} request={request} />;
}

function DialogView({ request }) {
  const t = useSharedMessages();
  const { id, kind, options } = request;
  const {
    title,
    message,
    label,
    placeholder,
    defaultValue = '',
    multiline = false,
    required = true,
    validate,
    confirmLabel,
    cancelLabel,
    danger = false
  } = options;

  const [value, setValue] = useState(String(defaultValue ?? ''));
  const [error, setError] = useState(null);
  const cardRef = useRef(null);
  const inputRef = useRef(null);
  const primaryRef = useRef(null);
  const titleId = useId();
  const messageId = useId();
  const inputId = useId();
  const errorId = useId();

  const isPrompt = kind === 'prompt';
  const isAlert = kind === 'alert';

  // Focus the input (text selected, like a native prompt) or the primary
  // button; hand focus back to whatever had it when the dialog closes.
  useEffect(() => {
    const previous = document.activeElement;
    if (isPrompt && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    } else {
      primaryRef.current?.focus();
    }
    return () => {
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus({ preventScroll: true });
        } catch {
          // element gone
        }
      }
    };
  }, [isPrompt]);

  const cancel = () => settleDialog(id, cancelValue(kind));

  const submit = () => {
    if (!isPrompt) {
      settleDialog(id, isAlert ? undefined : true);
      return;
    }
    const trimmed = value.trim();
    if (required && !trimmed) {
      setError(t('dialogRequired'));
      inputRef.current?.focus();
      return;
    }
    if (validate) {
      let result;
      try {
        result = validate(trimmed);
      } catch (err) {
        result = err?.message || false;
      }
      if (result !== true && result !== undefined && result !== null) {
        setError(typeof result === 'string' ? result : t('dialogInvalid'));
        inputRef.current?.focus();
        return;
      }
    }
    settleDialog(id, trimmed);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if (e.key === 'Enter' && !e.isComposing) {
      // A multi-line field keeps plain Enter for newlines; Ctrl/Cmd+Enter
      // submits. Enter on a focused Cancel button activates Cancel instead.
      if (multiline && e.target === inputRef.current) {
        if (!(e.metaKey || e.ctrlKey)) return;
      } else if (e.target.tagName === 'BUTTON') {
        return;
      }
      e.preventDefault();
      submit();
    } else if (e.key === 'Tab') {
      // Keep focus inside the dialog.
      const items = cardRef.current?.querySelectorAll(FOCUSABLE);
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onBackdropMouseDown = (e) => {
    if (e.target === e.currentTarget) cancel();
  };

  const primaryLabel =
    confirmLabel || (kind === 'confirm' ? t('dialogConfirm') : t('dialogOk'));
  const InputTag = multiline ? 'textarea' : 'input';

  return (
    <div
      className={styles.overlay}
      onMouseDown={onBackdropMouseDown}
      data-app-dialog=""
    >
      <div
        ref={cardRef}
        className={styles.card}
        role={isPrompt ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={message ? messageId : undefined}
        onKeyDown={onKeyDown}
      >
        {title && (
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
        )}
        {message && (
          <p id={messageId} className={styles.message}>
            {message}
          </p>
        )}
        {isPrompt && (
          <div className={styles.field}>
            <label htmlFor={inputId} className={styles.label}>
              {label || title}
            </label>
            <InputTag
              id={inputId}
              ref={inputRef}
              className={multiline ? styles.textarea : styles.input}
              type={multiline ? undefined : 'text'}
              rows={multiline ? 6 : undefined}
              value={value}
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
            />
            {error && (
              <p id={errorId} className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>
        )}
        <div className={styles.actions}>
          {!isAlert && (
            <button
              type="button"
              className={styles.cancelButton}
              onClick={cancel}
            >
              {cancelLabel || t('cancel')}
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            className={danger ? styles.dangerButton : styles.primaryButton}
            onClick={submit}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default DialogHost;
