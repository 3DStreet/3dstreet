import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import AIModelSelector from '@shared/components/AIModelSelector';
import { TokenDisplayInner } from '@shared/auth/components';
import {
  REPLICATE_MODELS,
  getOutputTiers,
  getTierTokenCost
} from '@shared/constants/replicateModels.js';
import promptFieldStyles from '@shared/styles/promptFields.module.scss';
import useStore from '@/store';
import { RENDER_STATES } from '@/tested/render-request-model.js';
import { Button } from '../../elements';
import { useAuthContext } from '../../../contexts';
import {
  RENDER_MODAL,
  approveRenderBatch,
  batchRequests,
  cancelRenderBatch,
  setBatchModel,
  setReviewPrompt,
  useRenderRequests
} from '../../../lib/aiRender/renderRequests.js';
import styles from './AIRenderBatchModal.module.scss';

const specOf = (request) =>
  [request.modelName, request.resolution].filter(Boolean).join(' · ');

const BatchRow = ({
  request,
  isSelected,
  onToggle,
  showSpec,
  isEditable,
  onCopyPrompt,
  disabled
}) => {
  const intl = useIntl();
  const name = request.source.shotName;
  const promptLabel = intl.formatMessage(
    { id: 'aiRenderBatch.promptFor', defaultMessage: 'Prompt for {name}' },
    { name }
  );
  return (
    <li className={classNames(styles.row, { [styles.off]: !isSelected })}>
      <label className={styles.pick}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggle}
          disabled={disabled}
          aria-label={name}
        />
        <img src={request.inputImage} alt="" />
      </label>
      <div className={styles.rowText}>
        <div className={styles.rowHead}>
          <span className={styles.name}>{name}</span>
          <TokenDisplayInner count={request.tokenCost} inline />
        </div>
        {showSpec && <span className={styles.spec}>{specOf(request)}</span>}
        {request.changes.length > 0 && (
          <p className={styles.warning}>
            <FormattedMessage
              id="aiRenderBatch.changed"
              defaultMessage="Your agent changed this render. Review it again."
            />
          </p>
        )}
        {isEditable ? (
          <>
            <textarea
              className={classNames(
                promptFieldStyles.textarea,
                promptFieldStyles.userText
              )}
              rows={3}
              value={request.prompt}
              aria-label={promptLabel}
              onChange={(event) =>
                setReviewPrompt(request.requestId, event.target.value)
              }
              disabled={disabled}
            />
            {onCopyPrompt && (
              <button
                type="button"
                className={styles.link}
                onClick={onCopyPrompt}
                disabled={disabled}
              >
                <FormattedMessage
                  id="aiRenderBatch.copyPrompt"
                  defaultMessage="Use this prompt for all"
                />
              </button>
            )}
          </>
        ) : (
          <p className={styles.prompt}>{request.prompt}</p>
        )}
        {request.warnings.map((warning) => (
          <p key={warning} className={styles.warning}>
            {warning}
          </p>
        ))}
      </div>
    </li>
  );
};
BatchRow.propTypes = {
  request: PropTypes.object.isRequired,
  isSelected: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  showSpec: PropTypes.bool.isRequired,
  isEditable: PropTypes.bool.isRequired,
  onCopyPrompt: PropTypes.func,
  disabled: PropTypes.bool.isRequired
};

/**
 * One review for several renders (#2267): each shot's exact image, prompt and
 * cost, the total, and one approval for those left selected. An agent's batch
 * is shown as it asked for it; in a batch the user started from the Story tab
 * the model, resolution and prompts can be edited here. Closing it cancels:
 * nothing is spent.
 */
function AIRenderBatchModal() {
  const intl = useIntl();
  const modal = useStore((state) => state.modal);
  const { currentUser } = useAuthContext();
  const rendering = useRenderRequests();
  const batchId = rendering.activeBatchId;
  const [deselected, setDeselected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    setDeselected(new Set());
    setProblem(null);
  }, [batchId]);

  if (modal !== RENDER_MODAL || !batchId) return null;

  const waiting = batchRequests(rendering, batchId).filter(
    (r) => r.state === RENDER_STATES.AWAITING_APPROVAL
  );
  const selected = waiting.filter((r) => !deselected.has(r.requestId));
  const isUserBatch = rendering.batches[batchId].requestedBy === 'user';
  const total = selected.reduce((sum, r) => sum + r.tokenCost, 0);
  const [first] = waiting;
  const isMixed = waiting.some((r) => specOf(r) !== specOf(first));
  const blocked = selected.find((r) => r.blocked)?.blocked;

  const close = () => {
    waiting.length && cancelRenderBatch(batchId, 'cancelled by the user');
    useStore.getState().setModal(null);
  };

  const run = async (action) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      console.error('AI render batch review failed:', error);
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    run(() =>
      approveRenderBatch(
        batchId,
        selected.map(({ requestId, fingerprint }) => ({
          requestId,
          fingerprint
        })),
        currentUser
      )
    );

  const toggle = (requestId) => {
    const next = new Set(deselected);
    if (!next.delete(requestId)) next.add(requestId);
    setDeselected(next);
  };

  const model = first && REPLICATE_MODELS[first.modelId];
  const tiers = getOutputTiers(model);

  return (
    <Modal
      className={styles.wrapper}
      isOpen
      onClose={close}
      closeOnClickOutside={false}
      titleElement={
        <div className="flex pr-4 pt-5">
          <div className="font-large text-2xl">
            {isUserBatch ? (
              <FormattedMessage
                id="aiRenderBatch.titleUser"
                defaultMessage="AI render shots"
              />
            ) : (
              <FormattedMessage
                id="aiRenderBatch.titleAgent"
                defaultMessage="AI renders requested by your agent"
              />
            )}
          </div>
        </div>
      }
    >
      {!first ? (
        <div className={styles.footer}>
          <p className={styles.note}>
            <FormattedMessage
              id="aiRenderBatch.cancelled"
              defaultMessage="Your agent cancelled this request. Nothing was charged."
            />
          </p>
          <div className={styles.actions}>
            <Button variant="outline" onClick={close}>
              <FormattedMessage
                id="aiRenderRequest.close"
                defaultMessage="Close"
              />
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.content}>
          {isUserBatch ? (
            <div className={styles.settings}>
              <AIModelSelector
                value={first.modelId}
                onChange={(modelId) =>
                  run(() => setBatchModel(batchId, { model: modelId }))
                }
                disabled={busy}
              />
              {tiers.length > 0 && (
                <div
                  className={styles.tiers}
                  role="group"
                  aria-label={intl.formatMessage({
                    id: 'aiRenderRequest.resolution',
                    defaultMessage: 'Output resolution'
                  })}
                >
                  {tiers.map((tier) => (
                    <Button
                      key={tier}
                      variant="toolbtn"
                      aria-pressed={first.resolution === tier}
                      disabled={busy}
                      onClick={() =>
                        run(() =>
                          setBatchModel(batchId, {
                            model: first.modelId,
                            resolution: tier
                          })
                        )
                      }
                    >
                      {tier} ·{' '}
                      <FormattedMessage
                        id="screenshotModal.tierTokens"
                        defaultMessage="{count, plural, one {# token} other {# tokens}}"
                        values={{ count: getTierTokenCost(model, tier) }}
                      />
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            !isMixed && (
              <div className={styles.model}>
                {model?.logo && <img src={model.logo} alt="" />}
                {specOf(first)}
              </div>
            )
          )}
          <ul className={styles.list}>
            {waiting.map((request) => (
              <BatchRow
                key={request.requestId}
                request={request}
                isSelected={!deselected.has(request.requestId)}
                onToggle={() => toggle(request.requestId)}
                showSpec={isMixed}
                isEditable={isUserBatch}
                onCopyPrompt={
                  waiting.length > 1
                    ? () =>
                        waiting.forEach((r) =>
                          setReviewPrompt(r.requestId, request.prompt)
                        )
                    : undefined
                }
                disabled={busy}
              />
            ))}
          </ul>
          <div className={styles.footer}>
            {blocked === 'insufficient-tokens' && (
              <p className={styles.warning}>
                <FormattedMessage
                  id="aiRenderBatch.blockedTokens"
                  defaultMessage="Not enough tokens for these renders. Nothing was charged. Deselect some, or get more tokens."
                />
              </p>
            )}
            {blocked === 'signed-out' && (
              <p className={styles.warning}>
                <FormattedMessage
                  id="aiRenderRequest.blockedSignIn"
                  defaultMessage="Sign in to render. Nothing was charged."
                />
              </p>
            )}
            {problem && <p className={styles.error}>{problem}</p>}
            <div className={styles.actions}>
              <Button
                variant="filled"
                onClick={approve}
                disabled={busy || !currentUser || !selected.length}
              >
                <FormattedMessage
                  id="aiRenderBatch.approve"
                  defaultMessage="Approve {renders, plural, one {# render} other {# renders}} — {tokens, plural, one {# token} other {# tokens}}"
                  values={{ renders: selected.length, tokens: total }}
                />
              </Button>
              <Button variant="outline" onClick={close} disabled={busy}>
                <FormattedMessage
                  id="aiRenderRequest.cancel"
                  defaultMessage="Cancel"
                />
              </Button>
              <span className={styles.balance}>
                <FormattedMessage
                  id="aiRenderRequest.balance"
                  defaultMessage="Your balance:"
                />{' '}
                <TokenDisplayInner inline />
              </span>
            </div>
            <p className={styles.note}>
              <FormattedMessage
                id="aiRenderBatch.note"
                defaultMessage="Nothing is charged until you approve. You can keep working while the renders are made; they are saved to your gallery and listed under their shots."
              />
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

export { AIRenderBatchModal };
