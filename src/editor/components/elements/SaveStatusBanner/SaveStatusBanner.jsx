/**
 * Stays up while the open scene's last save failed, with a way to keep the
 * work (download the JSON), or while the scene nears the size a scene can be
 * saved at. State: store.saveFailure / store.sceneSizeWarning, set by
 * saveScene (editor/lib/SceneUtils.js).
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage } from 'react-intl';
import useStore from '@/store';
import { convertToObject } from '@/editor/lib/SceneUtils';
import { MAX_SCENE_BYTES } from '@/editor/lib/sceneDocSize';
import { Button } from '../Button';
import styles from './SaveStatusBanner.module.scss';

const percentOfLimit = (bytes) => Math.round((bytes / MAX_SCENE_BYTES) * 100);
const layerNames = (layers) => layers.map((layer) => layer.name).join(', ');

export function SaveStatusBanner() {
  const failure = useStore((state) => state.saveFailure);
  const warning = useStore((state) => state.sceneSizeWarning);
  const isSaving = useStore((state) => state.isSavingScene);
  const isTeamScene = useStore((state) => !!state.sceneOrgId);
  // Hidden behind modals: it sits above the side panels, not above dialogs.
  const isModalOpen = useStore((state) => !!state.modal);

  // Another scene replaced this one: neither notice is about it.
  useEffect(() => {
    const sceneEl = document.querySelector('a-scene');
    const clear = () => useStore.getState().clearSaveStatus();
    sceneEl?.addEventListener('newScene', clear);
    return () => sceneEl?.removeEventListener('newScene', clear);
  }, []);

  if (isModalOpen || (!failure && (!warning || warning.dismissed))) return null;

  const className = [
    styles.banner,
    failure && styles.failed,
    isTeamScene && styles.teamScene
  ]
    .filter(Boolean)
    .join(' ');

  return createPortal(
    <div className={className} role={failure ? 'alert' : 'status'}>
      <span>
        {!failure ? (
          <FormattedMessage
            id="saveStatus.nearLimit"
            defaultMessage="This scene is at {percent}% of the size that can be saved. Largest layers: {layers}."
            values={{
              percent: percentOfLimit(warning.bytes),
              layers: layerNames(warning.layers)
            }}
          />
        ) : failure.tooLarge && failure.layers?.length ? (
          <FormattedMessage
            id="saveStatus.tooLargeLayers"
            defaultMessage="Not saved: this scene is too large to save. Remove or simplify its largest layers ({layers}), or download a copy to keep your work."
            values={{ layers: layerNames(failure.layers) }}
          />
        ) : failure.tooLarge ? (
          <FormattedMessage
            id="saveStatus.tooLarge"
            defaultMessage="Not saved: this scene is too large to save. Remove some layers, or download a copy to keep your work."
          />
        ) : (
          <FormattedMessage
            id="saveStatus.failed"
            defaultMessage="Not saved: your latest changes could not be saved. Try again, or download a copy to keep your work."
          />
        )}
      </span>
      <div className={styles.actions}>
        {failure ? (
          <>
            <Button variant="toolbtn" onClick={() => convertToObject()}>
              <FormattedMessage
                id="saveStatus.download"
                defaultMessage="Download JSON"
              />
            </Button>
            <Button
              disabled={isSaving}
              onClick={() =>
                useStore.getState().saveScene(failure.saveAs, failure.saveAs)
              }
            >
              <FormattedMessage
                id="saveStatus.retry"
                defaultMessage="Try again"
              />
            </Button>
          </>
        ) : (
          <Button
            variant="toolbtn"
            onClick={() => useStore.getState().dismissSceneSizeWarning()}
          >
            <FormattedMessage
              id="saveStatus.dismiss"
              defaultMessage="Dismiss"
            />
          </Button>
        )}
      </div>
    </div>,
    document.body
  );
}
