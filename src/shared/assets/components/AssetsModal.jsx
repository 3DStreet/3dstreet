/**
 * AssetsModal Component - Detail view modal
 * Uses Firebase Storage URLs with browser HTTP caching
 */

import { useState, useEffect, useRef } from 'react';
import TeamLibraryActions from './TeamLibraryActions.jsx';
import { createPortal } from 'react-dom';
import { TrashIcon } from '@shared/icons';
import styles from './Assets.module.scss';
import { REPLICATE_MODELS } from '@shared/constants/replicateModels.js';
import { getAssetTitle, formatBytes, formatDate } from '../utils.js';
import { isEditableTarget } from '@shared/utils/dom.js';
import { dialog, dialogStore } from '@shared/dialog';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';

const METADATA_VISIBILITY_KEY = 'galleryModalMetadataVisible';

// Default so simple hosts (e.g. the editor's per-entity Details button) don't
// have to re-wire identical behavior. Hosts that want richer UX (toasts,
// optimistic gallery removal, etc.) override by passing onDownload.
const defaultOnDownload = (item) => {
  const url = item?.fullImageURL || item?.storageUrl || item?.objectURL;
  if (url) window.open(url);
};

const AssetsModal = ({
  item,
  currentIndex,
  totalItems,
  onClose,
  onNavigate,
  onDownload = defaultOnDownload,
  onDelete,
  onAddedToTeam,
  onUseForGenerator,
  onUseForVideo,
  // Editor-only: open the snapshot's scene (if not active) and return the
  // camera to the captured pose (#1605). Omitted by hosts without a viewport
  // (generator), which fall back to a plain scene link.
  onFocusScene
}) => {
  // Initialize metadata visibility from sessionStorage
  const [isMetadataVisible, setIsMetadataVisible] = useState(() => {
    const stored = sessionStorage.getItem(METADATA_VISIBILITY_KEY);
    return stored !== null ? stored === 'true' : true;
  });

  // Use full image URL directly - browser HTTP cache handles caching
  const fullImageUrl =
    item?.fullImageURL || item?.storageUrl || item?.objectURL;
  const videoRef = useRef(null);
  // A team asset's "Remove from library" button (TeamLibraryActions).
  const teamRemoveRef = useRef(null);

  // Image load state — reset when navigating to a new item so we don't show
  // the previous image inside the new (correctly-sized) frame.
  const [imageLoaded, setImageLoaded] = useState(false);
  useEffect(() => {
    setImageLoaded(false);
  }, [item?.id]);

  // Save metadata visibility to sessionStorage when it changes
  useEffect(() => {
    sessionStorage.setItem(METADATA_VISIBILITY_KEY, String(isMetadataVisible));
  }, [isMetadataVisible]);

  // Autoplay video when item changes
  useEffect(() => {
    if (videoRef.current && item.type === 'video') {
      videoRef.current.play().catch((error) => {
        console.warn('Autoplay prevented:', error);
      });
    }
  }, [item]);

  const handleDelete = async () => {
    const ok = await dialog.confirm({
      message: formatSharedMessage('deleteItemConfirm'),
      confirmLabel: formatSharedMessage('dialogDelete'),
      danger: true
    });
    if (ok) {
      onDelete(item.id);
      onClose();
    }
  };

  // Keyboard shortcuts. No dependency list: they act on the item now shown.
  useEffect(() => {
    const handleKeyDown = (e) => {
      // A dialog over the modal (e.g. the delete confirmation) has the keys.
      if (dialogStore.getState().queue.length) return;
      // Don't hijack arrow keys while the user is typing in a field (e.g.
      // editing the title) — let the caret move within the input instead.
      if (e.key !== 'Escape' && isEditableTarget(e.target)) return;
      if (e.key === 'ArrowLeft' && onNavigate) {
        onNavigate('prev');
      } else if (e.key === 'ArrowRight' && onNavigate) {
        onNavigate('next');
      } else if (e.key === 'Escape') {
        onClose();
      } else if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        // A team asset has no onDelete: it is removed from the library.
        if (onDelete) handleDelete();
        else teamRemoveRef.current?.click();
      } else if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        onDownload(item);
      }
    };

    // Capture phase: the editor's SceneGraph panel has an onKeyDown that
    // stopPropagation()s arrow keys to block native scroll. If we listen in
    // bubble phase, the modal never sees arrows until the user clicks inside
    // it (which moves focus out of the scenegraph subtree).
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  });

  // Keys pressed here stay here: the editor's shortcuts listen on window, and
  // Delete or Escape would act on the selection behind the modal. Stopped at
  // document, so that dialogs opened from here still get theirs. A key held
  // since before the modal opened keeps its key-up, or it would seem stuck.
  useEffect(() => {
    const pressed = new Set();
    const onKeyDown = (e) => {
      pressed.add(e.code);
      e.stopPropagation();
    };
    const onKeyUp = (e) => {
      if (pressed.delete(e.code)) e.stopPropagation();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    return () => {
      // Later: the Escape that closes the modal is still on its way here.
      setTimeout(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
      });
    };
  }, []);

  if (!item) return null;

  // Use mousedown, not click: a `click` fires on the common ancestor of
  // mousedown+mouseup, so dragging from an input inside the modal to a
  // mouseup on the backdrop would land `click` on the backdrop and close.
  // Closing on mousedown only triggers when the press itself starts here.
  const handleBackgroundMouseDown = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const toggleMetadataVisibility = () => {
    setIsMetadataVisible(!isMetadataVisible);
  };

  // Format metadata
  const { model, prompt, width, height, seed, sceneId, sceneTitle } =
    item.metadata || {};
  const durationSeconds = item.metadata?.duration_seconds;
  const aspectRatio = item.metadata?.aspect_ratio;
  // Generator-created assets stamp timestamp in metadata; user-uploaded
  // assets only have the Firestore `uploadedAt`/`createdAt` field. Fall
  // through so the overlay always shows a date when one is available.
  const dateSource =
    item.metadata?.timestamp || item.uploadedAt || item.createdAt;
  const date = dateSource ? formatDate(dateSource) : 'Unknown';
  const isVideo = item.type === 'video';
  const modalTitle = getAssetTitle(item);
  // Snapshots captured after #1605 carry the camera pose; older ones don't, so
  // only offer the combined open-scene-and-focus action when the host supports
  // it and a pose exists. Older snapshots keep the plain scene link.
  const canFocusScene = !!(
    onFocusScene &&
    sceneId &&
    item.metadata?.cameraState
  );
  // Surfaced for user-uploaded images (generator-created items don't set
  // these top-level fields, but they have model/prompt/seed instead).
  const filename = item.originalFilename;
  const fileSize = typeof item.size === 'number' ? item.size : null;
  const mimeType = item.mimeType;

  // Pre-size the media frame to the asset's known dimensions so the modal
  // doesn't pop from "small placeholder" to "full image" on every load.
  // Falls back to a minimum frame when dimensions are missing.
  const frameStyle =
    width && height
      ? { aspectRatio: `${width} / ${height}`, width: `${width}px` }
      : undefined;

  // Generate scene URL for linking back to the editor (path form, #1970)
  const sceneUrl = sceneId
    ? `${window.location.origin}/scenes/${sceneId}`
    : null;

  return createPortal(
    <div className={styles.modal} onMouseDown={handleBackgroundMouseDown}>
      {/* Navigation Buttons - Outside Modal */}
      {onNavigate && totalItems > 1 && (
        <>
          {/* Previous Button */}
          {currentIndex > 0 && (
            <button
              className={`${styles.navButton} ${styles.navButtonPrev}`}
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('prev');
              }}
              title="Previous (←)"
              aria-label="Previous item"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
          )}
          {/* Next Button */}
          {currentIndex < totalItems - 1 && (
            <button
              className={`${styles.navButton} ${styles.navButtonNext}`}
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('next');
              }}
              title="Next (→)"
              aria-label="Next item"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          )}
        </>
      )}

      <div className={styles.modalContent}>
        {/* Header with Title */}
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>{modalTitle}</h2>
          <div className={styles.modalHeaderActions}>
            <button
              className={styles.infoToggleBtn}
              onClick={toggleMetadataVisibility}
              title={isMetadataVisible ? 'Hide info' : 'Show info'}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
                <polyline points="11 12 12 12 12 16 13 16" />
                {isMetadataVisible && <line x1="4" y1="4" x2="20" y2="20" />}
              </svg>
              <span>{isMetadataVisible ? 'Hide Info' : 'Show Info'}</span>
            </button>
            <button
              className={styles.modalCloseBtn}
              onClick={onClose}
              title="Close"
            >
              ×
            </button>
          </div>
        </div>

        {/* Media Body Section with Overlay */}
        <div className={styles.modalMediaContainer}>
          {/* Media */}
          <div className={styles.modalBody}>
            <div className={styles.imageFrame} style={frameStyle}>
              {/* Blur-up: the gallery card just rendered this thumbnail, so
                  it's HTTP-cached and shows instantly while the full image
                  downloads. Hidden for videos (no thumbnail) and once the
                  real media is loaded. */}
              {!imageLoaded && !isVideo && item.thumbnailUrl && (
                <img
                  className={styles.thumbBlur}
                  src={item.thumbnailUrl}
                  alt=""
                  aria-hidden="true"
                />
              )}
              {!imageLoaded && (
                <div
                  className={styles.imageLoader}
                  aria-label={isVideo ? 'Loading video' : 'Loading image'}
                >
                  <div className={styles.spinner} />
                </div>
              )}
              {isVideo ? (
                <video
                  key={item.id}
                  ref={videoRef}
                  src={fullImageUrl}
                  controls
                  autoPlay
                  playsInline
                  onLoadedData={() => setImageLoaded(true)}
                  style={{
                    opacity: imageLoaded ? 1 : 0,
                    transition: 'opacity 0.15s ease-out'
                  }}
                />
              ) : (
                <img
                  // key forces a remount per item so the previous (loaded)
                  // media isn't visible inside the new frame while paging.
                  key={item.id}
                  src={fullImageUrl}
                  alt="Generated image"
                  onLoad={() => setImageLoaded(true)}
                  style={{
                    opacity: imageLoaded ? 1 : 0,
                    transition: 'opacity 0.15s ease-out'
                  }}
                />
              )}
            </div>
          </div>

          {/* Metadata Overlay - Toggleable */}
          {isMetadataVisible && (
            <div className={styles.metadataOverlay}>
              {/* Prompt Section */}
              {prompt && (
                <div className={styles.overlayPromptSection}>
                  <h3 className={styles.overlayPromptTitle}>Prompt</h3>
                  <div className={styles.overlayPromptText}>{prompt}</div>
                </div>
              )}

              {/* Metadata Row - Horizontal scrolling */}
              <div className={styles.overlayMetadataRow}>
                {model && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Model</span>
                    <span className={styles.metadataValue}>
                      {REPLICATE_MODELS[model]?.logo && (
                        <img
                          src={REPLICATE_MODELS[model].logo}
                          alt=""
                          className={styles.modelLogo}
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                      )}
                      {REPLICATE_MODELS[model]?.name || model}
                    </span>
                  </div>
                )}
                {isVideo ? (
                  <>
                    {aspectRatio && (
                      <div className={styles.metadataItem}>
                        <span className={styles.metadataLabel}>
                          Aspect Ratio
                        </span>
                        <span className={styles.metadataValue}>
                          {aspectRatio}
                        </span>
                      </div>
                    )}
                    {durationSeconds && (
                      <div className={styles.metadataItem}>
                        <span className={styles.metadataLabel}>Duration</span>
                        <span className={styles.metadataValue}>
                          {durationSeconds}s
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  width &&
                  height && (
                    <div className={styles.metadataItem}>
                      <span className={styles.metadataLabel}>Size</span>
                      <span className={styles.metadataValue}>
                        {width} × {height}
                      </span>
                    </div>
                  )
                )}
                {seed && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Seed</span>
                    <span className={styles.metadataValue}>{seed}</span>
                  </div>
                )}
                {filename && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>File</span>
                    <span className={styles.metadataValue}>{filename}</span>
                  </div>
                )}
                {fileSize != null && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Size on disk</span>
                    <span className={styles.metadataValue}>
                      {formatBytes(fileSize)}
                    </span>
                  </div>
                )}
                {mimeType && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Type</span>
                    <span className={styles.metadataValue}>{mimeType}</span>
                  </div>
                )}
                {dateSource && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Date</span>
                    <span className={styles.metadataValue}>{date}</span>
                  </div>
                )}
                {sceneUrl && (
                  <div className={styles.metadataItem}>
                    <span className={styles.metadataLabel}>Scene</span>
                    {canFocusScene ? (
                      <button
                        className={styles.sceneFocusBtn}
                        onClick={() => {
                          onFocusScene(item);
                          onClose();
                        }}
                        title="Open this scene and return the camera to where this snapshot was captured"
                        aria-label="Open scene at capture position"
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="12" r="7" />
                          <line x1="12" y1="1" x2="12" y2="4" />
                          <line x1="12" y1="20" x2="12" y2="23" />
                          <line x1="1" y1="12" x2="4" y2="12" />
                          <line x1="20" y1="12" x2="23" y2="12" />
                          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                        </svg>
                        <span>{sceneTitle || 'Untitled'}</span>
                      </button>
                    ) : (
                      <a
                        href={sceneUrl}
                        className={styles.metadataLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open scene in editor"
                      >
                        {sceneTitle || 'Untitled'}
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: '0 16px' }}>
          <TeamLibraryActions
            assetId={item.id}
            type={item.type}
            ownerUid={item.userId}
            addedBy={item.addedBy}
            addedByName={item.addedByName}
            onAdded={onAddedToTeam}
            onRemoved={onClose}
            removeButtonRef={teamRemoveRef}
          />
        </div>

        {/* Action Buttons - Right justified with most important on right */}
        <div className={styles.modalActions}>
          {/* Less important buttons on the left */}
          {onDelete && (
            <button
              className={`${styles.actionButton} ${styles.deleteButton}`}
              onClick={handleDelete}
              title="Delete"
            >
              <TrashIcon />
            </button>
          )}

          <div className={styles.actionButtonGroup}>
            {/* Optional action buttons */}
            {!isVideo && onUseForGenerator && (
              <button
                className={`${styles.actionButton} ${styles.secondaryButton}`}
                onClick={() => {
                  onUseForGenerator(item);
                  onClose();
                }}
              >
                Modify
              </button>
            )}
            {!isVideo && onUseForVideo && (
              <button
                className={`${styles.actionButton} ${styles.secondaryButton}`}
                onClick={() => {
                  onUseForVideo(item);
                  onClose();
                }}
              >
                Create Video
              </button>
            )}
            {/* Most important button on the right */}
            <button
              className={`${styles.actionButton} ${styles.primaryButton}`}
              onClick={() => onDownload(item)}
              title="Download (Shift+D)"
            >
              Download
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AssetsModal;
