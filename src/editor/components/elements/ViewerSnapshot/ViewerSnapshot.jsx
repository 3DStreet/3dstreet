/* global STREET */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { faCamera } from '@fortawesome/free-solid-svg-icons';
import posthog from 'posthog-js';
import useStore from '@/store';
import { useAuthContext } from '@/editor/contexts';
import {
  captureScreenshotAsJpeg,
  saveScreenshotToGallery,
  snapshotLibraryOrgId
} from '@/editor/api/snapshot';
import {
  CAPTURE_KINDS,
  captureFilename,
  downloadUrl
} from '@shared/utils/captureDownload.js';
import { Button } from '../Button';
import { AwesomeIcon } from '../AwesomeIcon';
import { ToolTip } from '../PrimaryToolbar/PrimaryToolbar';
import styles from './ViewerSnapshot.module.scss';

const TOAST_MS = 6000;

/**
 * Capture-only snapshot for the Viewer (#1824 Q2): instant capture, a
 * non-blocking toast with the thumbnail, and a background save to the
 * gallery when signed in (the team library for a team, see
 * snapshotLibraryOrgId). AI rendering is deferred to the
 * gallery (the editor keeps the richer Capture & Render modal). The
 * thumbnail is always click-to-download, which doubles as the
 * signed-out story.
 */
export const ViewerSnapshot = () => {
  const intl = useIntl();
  const { currentUser } = useAuthContext() || {};
  const isPro = currentUser?.isPro || currentUser?.isProTeam;
  // toast: null | { dataUrl, capturedAt, savedToGallery, toTeam }
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const timeoutRef = useRef(null);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  const handleCapture = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { dataUrl, width, height } = await captureScreenshotAsJpeg(isPro);
      setToast({
        dataUrl,
        capturedAt: new Date(),
        savedToGallery: !!currentUser?.uid,
        toTeam: !!currentUser?.uid && !!snapshotLibraryOrgId(currentUser)
      });
      clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setToast(null), TOAST_MS);

      posthog.capture('viewer_snapshot_taken', {
        scene_id: STREET.utils.getCurrentSceneId(),
        is_playing: useStore.getState().isPlaying,
        signed_in: !!currentUser?.uid
      });

      // Background gallery save — never blocks the toast or the sim.
      if (currentUser?.uid) {
        saveScreenshotToGallery(
          dataUrl,
          {
            source: 'viewer-snapshot',
            model: 'Viewer Snapshot',
            width,
            height,
            isPro
          },
          currentUser
        ).catch((error) => {
          console.error('Failed to save snapshot to gallery:', error);
        });
      }
    } catch (error) {
      console.error('Viewer snapshot failed:', error);
      STREET.notify?.errorMessage(
        intl.formatMessage({
          id: 'viewer.snapshotFailed',
          defaultMessage: 'Capture failed. Please try again.'
        })
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!toast) return;
    downloadUrl(toast.dataUrl, (extension) =>
      captureFilename({
        kind: CAPTURE_KINDS.SNAPSHOT,
        extension,
        sceneTitle: useStore.getState().sceneTitle,
        capturedAt: toast.capturedAt
      })
    );
    posthog.capture('viewer_snapshot_downloaded', {
      scene_id: STREET.utils.getCurrentSceneId()
    });
  };

  const captureTitle = intl.formatMessage({
    id: 'viewer.snapshotTitle',
    defaultMessage: 'Capture this view'
  });

  return (
    <>
      {/* Radix tooltip (provider supplied by the viewer toolbar dock) —
          replaces the slow native `title`, matching the other buttons. */}
      <ToolTip content={captureTitle}>
        <Button
          variant="toolbtn"
          onClick={handleCapture}
          disabled={busy}
          aria-label={captureTitle}
          leadingIcon={<AwesomeIcon icon={faCamera} size={16} />}
        />
      </ToolTip>
      {/* On the body: the centered dock's transform would be what the toast is
          fixed to. */}
      {toast &&
        createPortal(
          <div className={styles.toast}>
            <img
              className={styles.thumb}
              src={toast.dataUrl}
              alt={intl.formatMessage({
                id: 'viewer.snapshotThumbAlt',
                defaultMessage: 'Captured image — click to download'
              })}
              onClick={handleDownload}
            />
            <span className={styles.caption}>
              {toast.toTeam ? (
                <FormattedMessage
                  id="viewer.snapshotSavedTeam"
                  defaultMessage="Saved to the team library — click to download"
                />
              ) : toast.savedToGallery ? (
                <FormattedMessage
                  id="viewer.snapshotSaved"
                  defaultMessage="Saved to your gallery — click to download"
                />
              ) : (
                <FormattedMessage
                  id="viewer.snapshotDownloadHint"
                  defaultMessage="Click to download — sign in to save to your gallery"
                />
              )}
            </span>
          </div>,
          document.body
        )}
    </>
  );
};
