import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import { TokenDisplayInner } from '@shared/auth/components';
import { ImgComparisonSlider } from '@img-comparison-slider/react';
import 'img-comparison-slider/dist/styles.css';
import promptFieldStyles from '@shared/styles/promptFields.module.scss';
import useStore from '@/store';
import { REPLICATE_MODELS } from '@shared/constants/replicateModels.js';
import { RENDER_STATES } from '@/tested/render-request-model.js';
import { Button } from '../../elements';
import { useAuthContext } from '../../../contexts';
import {
  RENDER_MODAL,
  approveRenderRequest,
  cancelRenderRequest,
  retryRenderRequest,
  setReviewPrompt,
  useRenderRequests
} from '../../../lib/aiRender/renderRequests.js';
import { AIRenderReviewSettings } from '../AIRenderReviewSettings';
import styles from './AIRenderRequestModal.module.scss';

const S = RENDER_STATES;

const CHANGE_LABELS = {
  modelId: { id: 'aiRenderRequest.change.model', defaultMessage: 'model' },
  resolution: {
    id: 'aiRenderRequest.change.resolution',
    defaultMessage: 'resolution'
  },
  prompt: { id: 'aiRenderRequest.change.prompt', defaultMessage: 'prompt' },
  sourceKey: { id: 'aiRenderRequest.change.source', defaultMessage: 'source' }
};

function SourceLabel({ source }) {
  if (source.type === 'shot') {
    return (
      <FormattedMessage
        id="aiRenderRequest.source.shot"
        defaultMessage="Shot “{name}”"
        values={{ name: source.shotName || source.shotId }}
      />
    );
  }
  if (source.type === 'capture') {
    return (
      <FormattedMessage
        id="aiRenderRequest.source.capture"
        defaultMessage="Gallery capture"
      />
    );
  }
  return (
    <FormattedMessage
      id="aiRenderRequest.source.viewport"
      defaultMessage="Current view"
    />
  );
}

function Elapsed({ since }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.round((now - since) / 1000));
}

/**
 * The review of an agent's render request (#2231): the exact image the model
 * receives, the model, resolution, prompt and token cost, which the user can
 * edit. Approve sends it
 * and closes the review (AIRenderProgress follows it from there); Cancel (or
 * closing before approval) spends nothing. Also the details of any approved
 * render, opened from AIRenderProgress.
 */
function AIRenderRequestModal() {
  const intl = useIntl();
  const modal = useStore((state) => state.modal);
  const setModal = useStore((state) => state.setModal);
  const { currentUser } = useAuthContext();
  const request = useRenderRequests((state) =>
    state.activeRequestId ? state.requests[state.activeRequestId] : null
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const isOpen = modal === RENDER_MODAL && !!request;
  const state = request?.state;

  useEffect(() => setProblem(null), [request?.revision]);

  if (!isOpen) return null;

  const close = () => {
    // Closing an unapproved request declines it: nothing is spent.
    if (request.state === S.AWAITING_APPROVAL) {
      cancelRenderRequest(request.requestId, 'cancelled by the user');
    }
    setModal(null);
  };

  const approve = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await approveRenderRequest(
        request.requestId,
        request.fingerprint,
        currentUser
      );
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };

  const edit = async (action) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      console.error('AI render request edit failed:', error);
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };

  const retry = () => {
    try {
      retryRenderRequest(request.requestId);
    } catch (error) {
      setProblem(error.message);
    }
  };

  const model = REPLICATE_MODELS[request.modelId];
  const awaiting = state === S.AWAITING_APPROVAL;

  return (
    <Modal
      className={styles.wrapper}
      isOpen={isOpen}
      onClose={close}
      closeOnClickOutside={false}
      titleElement={
        <div className="flex pr-4 pt-5">
          <div className="font-large text-2xl">
            {request.requestedBy === 'user' ? (
              <FormattedMessage
                id="aiRenderRequest.titleUser"
                defaultMessage="AI render"
              />
            ) : (
              <FormattedMessage
                id="aiRenderRequest.title"
                defaultMessage="AI render requested by your agent"
              />
            )}
          </div>
        </div>
      }
    >
      <div className={styles.content}>
        <div className={styles.imageArea}>
          {state === S.SUCCEEDED && request.imageUrl ? (
            <ImgComparisonSlider className={styles.comparison}>
              <img slot="first" src={request.inputImage} alt="" />
              <img slot="second" src={request.imageUrl} alt="" />
            </ImgComparisonSlider>
          ) : (
            <img
              className={styles.image}
              src={request.inputImage}
              alt={intl.formatMessage({
                id: 'aiRenderRequest.sourceAlt',
                defaultMessage: 'The image the model receives'
              })}
            />
          )}
        </div>
        <div className={styles.sidebar}>
          {request.changes.length > 0 && awaiting && (
            <div className={styles.changed}>
              <FormattedMessage
                id="aiRenderRequest.changed"
                defaultMessage="Your agent changed the {fields}. Review it again."
                values={{
                  fields: request.changes
                    .map((field) => intl.formatMessage(CHANGE_LABELS[field]))
                    .join(', ')
                }}
              />
            </div>
          )}
          {awaiting && (
            <AIRenderReviewSettings
              requests={[request]}
              run={edit}
              disabled={busy}
            />
          )}
          <dl className={styles.details}>
            {!awaiting && (
              <>
                <dt>
                  <FormattedMessage
                    id="aiRenderRequest.model"
                    defaultMessage="Model"
                  />
                </dt>
                <dd className={styles.model}>
                  {model?.logo && <img src={model.logo} alt="" />}
                  {request.modelName}
                </dd>
              </>
            )}
            {!awaiting && request.resolution && (
              <>
                <dt>
                  <FormattedMessage
                    id="aiRenderRequest.resolution"
                    defaultMessage="Output resolution"
                  />
                </dt>
                <dd>{request.resolution}</dd>
              </>
            )}
            <dt>
              <FormattedMessage
                id="aiRenderRequest.source"
                defaultMessage="Source"
              />
            </dt>
            <dd>
              <SourceLabel source={request.source} /> ·{' '}
              {request.inputSize?.width}×{request.inputSize?.height}
            </dd>
            <dt>
              <FormattedMessage
                id="aiRenderRequest.prompt"
                defaultMessage="Prompt"
              />
            </dt>
            {awaiting ? (
              <dd>
                <textarea
                  className={`${promptFieldStyles.textarea} ${promptFieldStyles.userText}`}
                  rows={6}
                  value={request.prompt}
                  aria-label={intl.formatMessage({
                    id: 'aiRenderRequest.prompt',
                    defaultMessage: 'Prompt'
                  })}
                  onChange={(event) =>
                    setReviewPrompt([request.requestId], event.target.value)
                  }
                  disabled={busy}
                />
              </dd>
            ) : (
              <dd className={styles.prompt}>{request.prompt}</dd>
            )}
            <dt>
              <FormattedMessage
                id="aiRenderRequest.cost"
                defaultMessage="Cost"
              />
            </dt>
            <dd>
              <TokenDisplayInner count={request.tokenCost} inline />
              <span className={styles.balance}>
                <FormattedMessage
                  id="aiRenderRequest.balance"
                  defaultMessage="Your balance:"
                />{' '}
                <TokenDisplayInner inline />
              </span>
            </dd>
          </dl>

          {request.warnings.map((warning) => (
            <p key={warning} className={styles.warning}>
              {warning}
            </p>
          ))}

          {request.blocked === 'insufficient-tokens' && awaiting && (
            <p className={styles.warning}>
              <FormattedMessage
                id="aiRenderRequest.blockedTokens"
                defaultMessage="Not enough tokens for this render. Nothing was charged."
              />
            </p>
          )}
          {request.blocked === 'signed-out' && awaiting && (
            <p className={styles.warning}>
              <FormattedMessage
                id="aiRenderRequest.blockedSignIn"
                defaultMessage="Sign in to render. Nothing was charged."
              />
            </p>
          )}
          {problem && <p className={styles.error}>{problem}</p>}

          {(state === S.QUEUED || state === S.SUBMITTING) && (
            <p className={styles.status}>
              <FormattedMessage
                id="aiRenderRequest.submitting"
                defaultMessage="Sending…"
              />
            </p>
          )}
          {state === S.RENDERING && request.longRunning && (
            <p className={styles.status}>
              <FormattedMessage
                id="aiRenderRequest.longRunning"
                defaultMessage="This render is taking longer than expected. It keeps going and is saved to your gallery when it finishes; we'll email you if this tab is closed."
              />
            </p>
          )}
          {state === S.RENDERING && !request.longRunning && (
            <p className={styles.status}>
              <FormattedMessage
                id="aiRenderRequest.rendering"
                defaultMessage="Rendering… {elapsed}s of about {estimate}s. You can close this window: the render finishes and is saved to your gallery."
                values={{
                  elapsed: <Elapsed since={request.startedAt} />,
                  estimate: model?.estimatedTime || 30
                }}
              />
            </p>
          )}
          {state === S.SUCCEEDED && (
            <p className={styles.status}>
              <FormattedMessage
                id="aiRenderRequest.succeeded"
                defaultMessage="Saved to your gallery."
              />
            </p>
          )}
          {state === S.FAILED && (
            <p className={styles.error}>
              {request.error?.code === 'render-failed' ? (
                <FormattedMessage
                  id="aiRenderRequest.failedRefunded"
                  defaultMessage="The render failed. Its tokens were refunded."
                />
              ) : request.error?.code === 'still-rendering' ? (
                <FormattedMessage
                  id="aiRenderRequest.stillRendering"
                  defaultMessage="This render is taking longer than expected. It will be saved to your gallery when it finishes."
                />
              ) : (
                request.error?.message
              )}
            </p>
          )}
          {state === S.CANCELLED && (
            <p className={styles.status}>
              <FormattedMessage
                id="aiRenderRequest.cancelled"
                defaultMessage="Cancelled. Nothing was charged."
              />
            </p>
          )}

          <div className={styles.actions}>
            {awaiting && (
              <>
                <Button
                  variant="filled"
                  onClick={approve}
                  disabled={busy || !currentUser}
                >
                  <FormattedMessage
                    id="aiRenderRequest.approve"
                    defaultMessage="Render · {count, plural, one {# token} other {# tokens}}"
                    values={{ count: request.tokenCost }}
                  />
                </Button>
                <Button variant="outline" onClick={close} disabled={busy}>
                  <FormattedMessage
                    id="aiRenderRequest.cancel"
                    defaultMessage="Cancel"
                  />
                </Button>
              </>
            )}
            {state === S.FAILED &&
              request.error?.code !== 'still-rendering' && (
                <Button variant="filled" onClick={retry}>
                  <FormattedMessage
                    id="aiRenderRequest.retry"
                    defaultMessage="Try again"
                  />
                </Button>
              )}
            {!awaiting && (
              <Button variant="outline" onClick={close}>
                <FormattedMessage
                  id="aiRenderRequest.close"
                  defaultMessage="Close"
                />
              </Button>
            )}
          </div>
          {awaiting && (
            <p className={styles.note}>
              <FormattedMessage
                id="aiRenderRequest.note"
                defaultMessage="Nothing is charged until you approve. Your scene is not changed."
              />
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

export { AIRenderRequestModal };
