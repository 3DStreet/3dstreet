import PropTypes from 'prop-types';
import posthog from 'posthog-js';
import { defineMessages, useIntl } from 'react-intl';
import {
  useHasPlayable,
  useStartAction,
  useStartActionOptions
} from '@/editor/hooks';
import { setStartAction } from '@/editor/lib/shots/shotActions.js';

const optionLabels = defineMessages({
  explore: {
    id: 'startAction.explore',
    defaultMessage: 'Explore freely'
  },
  shots: { id: 'startAction.shots', defaultMessage: 'Play shots' },
  drive: { id: 'startAction.drive', defaultMessage: 'Drive' },
  fly: { id: 'startAction.fly', defaultMessage: 'Fly' }
});

/**
 * "When someone presses Start": a scene-wide choice of what the camera does
 * (#2230, docs/shots.md). Hidden while the scene has only one answer, or no
 * Start button to set.
 */
export const StartActionSelect = ({ className, children }) => {
  const intl = useIntl();
  const action = useStartAction();
  const options = useStartActionOptions();
  const hasStartButton = useHasPlayable();
  if (!hasStartButton || options.length < 2 || !action) return null;
  const title = intl.formatMessage({
    id: 'startAction.title',
    defaultMessage: 'What happens when someone presses Start in this scene'
  });
  return (
    <label className={className} title={title}>
      {children}
      <select
        value={action}
        onChange={(event) => {
          posthog.capture('start_action_changed', {
            action: event.target.value
          });
          setStartAction(event.target.value);
          // A focused control keeps the keys that move the camera.
          event.target.blur();
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {intl.formatMessage(optionLabels[option])}
          </option>
        ))}
      </select>
    </label>
  );
};
StartActionSelect.propTypes = {
  className: PropTypes.string,
  children: PropTypes.node
};
