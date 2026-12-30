/**
 * What the Open, Screenshot & Render, Export and Share modals show while their code
 * loads: the same window, title and close button, with sheens where the
 * content goes. Sizes follow the resolved modals, so nothing jumps when they land.
 * In the main bundle: do not import the lazy modal components.
 */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import { SceneCardsSkeleton, Sheen } from './Sheen.jsx';
import styles from './LoadOnOpen.module.scss';
import exportStyles from '../ExportModal/ExportModal.module.scss';
import shareStyles from '../ShareModal/ShareModal.module.scss';

// Code that is already here arrives sooner than this.
const PLAIN_DELAY_MS = 150;

/** For a modal without a skeleton of its own: a window with a close button. */
export const DialogSkeleton = ({ onClose }) => {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsShown(true), PLAIN_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!isShown) return null;
  return (
    <Modal className={styles.dialogWindow} isOpen onClose={onClose} title="">
      <div className={styles.dialogContent} role="status" aria-busy="true">
        <Sheen className={styles.controlRow} />
        <Sheen className={styles.controlBlock} />
      </div>
    </Modal>
  );
};
DialogSkeleton.propTypes = { onClose: PropTypes.func.isRequired };

export const ShareSkeleton = ({ onClose }) => (
  <Modal
    className={shareStyles.shareModalWrapper}
    isOpen
    onClose={onClose}
    titleElement={
      <div className={shareStyles.header}>
        <h2 className={shareStyles.title}>
          <FormattedMessage
            id="shareModal.title"
            defaultMessage="Share Scene"
          />
        </h2>
      </div>
    }
  >
    <div className={styles.dialogContent} role="status" aria-busy="true">
      <Sheen className={styles.controlRow} />
      <Sheen className={styles.controlRow} />
      <Sheen className={styles.controlRow} />
    </div>
  </Modal>
);
ShareSkeleton.propTypes = { onClose: PropTypes.func.isRequired };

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
