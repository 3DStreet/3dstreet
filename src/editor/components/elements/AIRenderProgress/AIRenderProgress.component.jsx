import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
  faChevronDown,
  faChevronUp,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import {
  RENDER_STATES,
  isInProgress,
  isRetryable
} from '@/tested/render-request-model.js';
import { useAuthContext } from '../../../contexts';
import {
  dismissFinishedRenders,
  openRenderRequest,
  refreshLongRunning,
  retryRenderBatch,
  useRenderRequests
} from '../../../lib/aiRender/renderRequests.js';
import { AwesomeIcon } from '../AwesomeIcon';
import styles from './AIRenderProgress.module.scss';

const S = RENDER_STATES;
// How often a render the tab's poll gave up on is looked up again.
const LONG_RUNNING_CHECK_MS = 30000;

const stateMessages = defineMessages({
  [S.QUEUED]: { id: 'aiRenderProgress.queued', defaultMessage: 'Queued' },
  [S.SUBMITTING]: { id: 'aiRenderProgress.sending', defaultMessage: 'Sending' },
  [S.RENDERING]: {
    id: 'aiRenderProgress.generating',
    defaultMessage: 'Generating'
  },
  [S.SUCCEEDED]: { id: 'aiRenderProgress.done', defaultMessage: 'Done' },
  [S.FAILED]: { id: 'aiRenderProgress.failed', defaultMessage: 'Failed' }
});

/**
 * The approved AI renders of this browser tab (#2267), at the bottom of the
 * left panel: nothing is blocked while they are made. Click one to see it, or
 * why it failed. `isHidden` (the panel is collapsed) draws nothing but keeps
 * following them, so it stays mounted.
 */
function AIRenderProgress({ isHidden }) {
  const intl = useIntl();
  const { refreshTokenProfile } = useAuthContext();
  const requests = useRenderRequests((state) => state.requests);
  const [isOpen, setIsOpen] = useState(true);
  const shown = Object.values(requests).filter(
    (r) =>
      r.approvedAt &&
      !r.dismissed &&
      r.state !== S.AWAITING_APPROVAL &&
      r.state !== S.CANCELLED
  );

  // The balance moves when a render is charged, and when one is refunded.
  const charges = shown
    .filter((r) => r.state === S.RENDERING || r.state === S.FAILED)
    .map((r) => `${r.requestId}:${r.attempt}:${r.state}`)
    .join();
  useEffect(() => {
    if (charges) refreshTokenProfile?.();
  }, [charges, refreshTokenProfile]);

  const longRunning = shown
    .filter((r) => r.state === S.RENDERING && r.longRunning)
    .map((r) => r.requestId)
    .join();
  useEffect(() => {
    if (!longRunning) return undefined;
    const timer = setInterval(() => {
      // Asking counts as having seen the result, which stops its email.
      if (document.hidden) return;
      longRunning.split(',').forEach((id) => refreshLongRunning(id));
    }, LONG_RUNNING_CHECK_MS);
    return () => clearInterval(timer);
  }, [longRunning]);

  if (isHidden || !shown.length) return null;

  const active = shown.filter((r) => isInProgress(r.state)).length;
  const toggleLabel = isOpen
    ? intl.formatMessage({
        id: 'aiRenderProgress.collapse',
        defaultMessage: 'Collapse'
      })
    : intl.formatMessage({
        id: 'aiRenderProgress.expand',
        defaultMessage: 'Expand'
      });
  const dismissLabel = intl.formatMessage({
    id: 'aiRenderProgress.dismiss',
    defaultMessage: 'Dismiss finished renders'
  });
  const failedByBatch = {};
  for (const r of shown) {
    if (r.batchId && isRetryable(r)) {
      failedByBatch[r.batchId] = (failedByBatch[r.batchId] || 0) + 1;
    }
  }

  return (
    <section className={styles.tray}>
      <header className={styles.header}>
        <span role="status">
          {active ? (
            <FormattedMessage
              id="aiRenderProgress.title"
              defaultMessage="Renders: {done} of {total} finished"
              values={{ done: shown.length - active, total: shown.length }}
            />
          ) : (
            <FormattedMessage
              id="aiRenderProgress.titleDone"
              defaultMessage="Renders finished"
            />
          )}
        </span>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => setIsOpen(!isOpen)}
        >
          <AwesomeIcon icon={isOpen ? faChevronDown : faChevronUp} size={12} />
        </button>
        {active < shown.length && (
          <button
            type="button"
            aria-label={dismissLabel}
            title={dismissLabel}
            onClick={dismissFinishedRenders}
          >
            <AwesomeIcon icon={faXmark} size={14} />
          </button>
        )}
      </header>
      {isOpen && (
        <ul className={styles.list}>
          {shown.map((r) => (
            <li key={r.requestId}>
              <button
                type="button"
                className={styles.item}
                onClick={() => openRenderRequest(r.requestId)}
              >
                <img src={r.imageUrl || r.inputImage} alt="" />
                <span className={styles.name}>
                  {r.source.shotName || r.modelName}
                </span>
                <span
                  className={classNames(styles.state, {
                    [styles.busy]: isInProgress(r.state),
                    [styles.failed]: r.state === S.FAILED
                  })}
                >
                  {intl.formatMessage(stateMessages[r.state])}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {isOpen &&
        !active &&
        Object.entries(failedByBatch).map(([batchId, count]) => (
          <button
            key={batchId}
            type="button"
            className={styles.retry}
            onClick={() => retryRenderBatch(batchId)}
          >
            <FormattedMessage
              id="aiRenderProgress.retry"
              defaultMessage="Retry {count, plural, one {# failed render} other {# failed renders}}…"
              values={{ count }}
            />
          </button>
        ))}
    </section>
  );
}
AIRenderProgress.propTypes = {
  isHidden: PropTypes.bool.isRequired
};

export { AIRenderProgress };
