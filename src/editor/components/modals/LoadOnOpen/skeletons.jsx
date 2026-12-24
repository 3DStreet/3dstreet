/**
 * What the Open and the Screenshot & Render modals show while their code
 * loads: the same window, title and close button, with sheens where the
 * content goes. Sizes follow ScenesModal.module.scss and
 * ScreenshotModal.module.scss, so nothing jumps when the real modal lands.
 * In the main bundle: import nothing from the modals themselves.
 */
import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import { SceneCardsSkeleton, Sheen } from './Sheen.jsx';
import styles from './LoadOnOpen.module.scss';

export const ScenesSkeleton = ({ onClose }) => {
  const intl = useIntl();
  return (
    <Modal
      className={styles.scenesWindow}
      isOpen
      onClose={onClose}
      title={intl.formatMessage({
        id: 'scenesModal.title',
        defaultMessage: 'Open scene'
      })}
      titleElement={
        <>
          <h3 className={styles.scenesTitle}>
            <FormattedMessage
              id="scenesModal.title"
              defaultMessage="Open scene"
            />
          </h3>
          <Sheen className={styles.scenesTabs} />
        </>
      }
    >
      <SceneCardsSkeleton />
    </Modal>
  );
};
ScenesSkeleton.propTypes = { onClose: PropTypes.func.isRequired };

export const ScreenshotSkeleton = ({ onClose }) => (
  <Modal
    className={styles.screenshotWindow}
    isOpen
    onClose={onClose}
    titleElement={
      <div className="flex pr-4 pt-5">
        <div className="font-large text-center text-2xl">
          <FormattedMessage
            id="screenshotModal.title"
            defaultMessage="Screenshot & Render"
          />
        </div>
      </div>
    }
  >
    <div className={styles.screenshotContent} role="status" aria-busy="true">
      <div className={styles.screenshotSidebar}>
        <Sheen className={styles.controlRow} />
        <Sheen className={styles.controlRow} />
        <Sheen className={styles.controlBlock} />
        <Sheen className={styles.controlRow} />
      </div>
      <Sheen className={styles.screenshotImage} />
    </div>
  </Modal>
);
ScreenshotSkeleton.propTypes = { onClose: PropTypes.func.isRequired };
