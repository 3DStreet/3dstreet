import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import AIModelSelector from '@shared/components/AIModelSelector';
import RenderStyleSelector from '@shared/components/RenderStyleSelector';
import {
  REPLICATE_MODELS,
  getOutputTiers,
  getTierTokenCost
} from '@shared/constants/replicateModels.js';
import { allowedAiModelsOf } from '@shared/utils/aiModelPolicy.js';
import { describePromptStyle } from '@shared/constants/renderStyles.js';
import { Button } from '../../elements';
import { useAuthContext } from '../../../contexts';
import {
  setReviewModel,
  setReviewStyle
} from '../../../lib/aiRender/renderRequests.js';
import { getLocalizedStyleLabels } from '../ScreenshotModal/renderStyleMessages';
import styles from './AIRenderReviewSettings.module.scss';

/**
 * The model, resolution and style of the requests in a review (#2267); a
 * change applies to all of them. `run` runs an async edit and shows why it
 * failed.
 */
const AIRenderReviewSettings = ({ requests, run, disabled }) => {
  const intl = useIntl();
  const { currentUser } = useAuthContext();
  const [first] = requests;
  const ids = requests.map((r) => r.requestId);
  const model = REPLICATE_MODELS[first.modelId];
  const style = describePromptStyle(first.prompt);
  const isOneStyle = requests.every(
    (r) => describePromptStyle(r.prompt) === style
  );
  return (
    <div className={styles.settings}>
      <AIModelSelector
        value={first.modelId}
        onChange={(modelId) =>
          run(() => setReviewModel(ids, { model: modelId }))
        }
        disabled={disabled}
        allowedModels={allowedAiModelsOf(currentUser)}
      />
      <div
        className={styles.tiers}
        role="group"
        aria-label={intl.formatMessage({
          id: 'aiRenderRequest.resolution',
          defaultMessage: 'Output resolution'
        })}
      >
        {getOutputTiers(model).map((tier) => (
          <Button
            key={tier}
            variant="toolbtn"
            aria-pressed={first.resolution === tier}
            disabled={disabled}
            onClick={() =>
              run(() =>
                setReviewModel(ids, {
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
      <div className={styles.style}>
        {requests.length > 1 && (
          <span>
            <FormattedMessage
              id="aiRenderReview.style"
              defaultMessage="Style for all"
            />
          </span>
        )}
        <RenderStyleSelector
          activeStyleId={isOneStyle ? style : null}
          labels={getLocalizedStyleLabels(intl)}
          onSelect={(styleId) => setReviewStyle(ids, styleId)}
          disabled={disabled}
        />
      </div>
    </div>
  );
};
AIRenderReviewSettings.propTypes = {
  requests: PropTypes.array.isRequired,
  run: PropTypes.func.isRequired,
  disabled: PropTypes.bool.isRequired
};

export { AIRenderReviewSettings };
