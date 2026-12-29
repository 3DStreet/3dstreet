import PropTypes from 'prop-types';
import { defineMessages, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import useStore from '@/store';
import { PanelsIcon } from '@shared/icons';
import { Button } from '../Button';
import { ToolTip } from '../PrimaryToolbar/PrimaryToolbar';
import toolbarStyles from '../PrimaryToolbar/PrimaryToolbar.module.scss';
import styles from './SidePanelToggle.module.scss';

const messages = defineMessages({
  hideLeft: {
    id: 'sidePanelToggle.hideLeft',
    defaultMessage: 'Hide left panel'
  },
  showLeft: {
    id: 'sidePanelToggle.showLeft',
    defaultMessage: 'Show left panel'
  },
  hideRight: {
    id: 'sidePanelToggle.hideRight',
    defaultMessage: 'Hide right panel'
  },
  showRight: {
    id: 'sidePanelToggle.showRight',
    defaultMessage: 'Show right panel'
  }
});

/**
 * Shows or hides one side panel. It sits in that panel's header row, on the
 * edge nearest the scene, and stays in the header's pill while the panel is
 * hidden. The keys are handled in lib/shortcuts.js.
 */
export const SidePanelToggle = ({ side }) => {
  const intl = useIntl();
  const isLeft = side === 'left';
  const visible = useStore((s) =>
    isLeft ? s.leftPanelVisible : s.rightPanelVisible
  );
  const toggle = useStore((s) =>
    isLeft ? s.toggleLeftPanelVisible : s.toggleRightPanelVisible
  );
  const label = intl.formatMessage(
    isLeft
      ? visible
        ? messages.hideLeft
        : messages.showLeft
      : visible
        ? messages.hideRight
        : messages.showRight
  );

  return (
    <Tooltip.Provider>
      <ToolTip
        content={
          <>
            {label}{' '}
            <span className={toolbarStyles.tooltipKbd}>
              {isLeft ? '[' : ']'}
            </span>
          </>
        }
      >
        <Button
          variant="toolbtn"
          className={styles.toggle}
          onClick={toggle}
          aria-label={label}
          data-tutorial={`panel-${side}`}
          leadingIcon={<PanelsIcon side={side} filled={visible} size={20} />}
        />
      </ToolTip>
    </Tooltip.Provider>
  );
};

SidePanelToggle.propTypes = {
  side: PropTypes.oneOf(['left', 'right']).isRequired
};
