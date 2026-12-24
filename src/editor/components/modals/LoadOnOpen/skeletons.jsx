/**
 * What the Open, Screenshot & Render, and Export modals show while their code
 * loads: the same window, title and close button, with sheens where the
 * content goes. Sizes follow the resolved modals, so nothing jumps when they land.
 * In the main bundle: do not import the lazy modal components.
 */
import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import { SceneCardsSkeleton, Sheen } from './Sheen.jsx';
import styles from './LoadOnOpen.module.scss';
import exportStyles from '../ExportModal/ExportModal.module.scss';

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

export const ExportSkeleton = ({ onClose }) => (
  <Modal
    className={exportStyles.exportModalWrapper}
    isOpen
    onClose={onClose}
    titleElement={
      <div className="flex pr-4 pt-5">
        <div className="font-large text-center text-2xl">
          <FormattedMessage
            id="exportModal.title"
            defaultMessage="Export Scene"
          />
        </div>
      </div>
    }
  >
    <div className={exportStyles.wrapper} role="status" aria-busy="true">
      <div className={exportStyles.controlsPanel}>
        <div className={exportStyles.formatPills}>
          <Sheen className={styles.exportPill} />
          <Sheen className={styles.exportPillShort} />
          <Sheen className={styles.exportPill} />
          <Sheen className={styles.exportPill} />
        </div>
        <Sheen className={styles.exportDescription} />
        <Sheen className={styles.exportSettings} />
        <Sheen className={styles.exportDownload} />
      </div>
      <div className={exportStyles.previewPanel}>
        <Sheen className={styles.exportPreview} />
      </div>
    </div>
  </Modal>
);
ExportSkeleton.propTypes = { onClose: PropTypes.func.isRequired };
