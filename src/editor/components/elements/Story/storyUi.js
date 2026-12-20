import { useEffect, useRef } from 'react';
import posthog from 'posthog-js';
import { defineMessages } from 'react-intl';
import useStore from '@/store';
import { ShotThumbnails } from '@/editor/lib/shots/shotThumbnails.js';

/** Run a Story action from the UI: count it, and show why it was refused. */
export function act(action, run) {
  posthog.capture('shot_action', { action });
  return Promise.resolve()
    .then(run)
    .catch((error) => {
      console.error(`shot ${action} failed:`, error);
      STREET.notify.errorMessage(error.message);
    });
}

export const storyMessages = defineMessages({
  afterLastShot: {
    id: 'story.afterLastShot',
    defaultMessage: 'After the last shot'
  },
  update: { id: 'shots.update', defaultMessage: 'Update to current view' },
  opensHere: { id: 'story.opensHere', defaultMessage: 'Scene opens here' }
});

export const endingMessages = defineMessages({
  explore: { id: 'story.explore', defaultMessage: 'Explore freely' },
  drive: { id: 'story.drive', defaultMessage: 'Drive the car' },
  fly: { id: 'story.fly', defaultMessage: 'Fly the helicopter' }
});

/**
 * Keep store.shotImages drawn while the calling list is on screen. Returns a
 * function that redraws one shot.
 */
export function useShotThumbnails(shots) {
  const ref = useRef(null);
  useEffect(() => {
    // Old pictures stay up until the new ones are drawn.
    const thumbnails = new ShotThumbnails((images) =>
      useStore.setState((s) => ({
        shotImages: { ...s.shotImages, ...Object.fromEntries(images) }
      }))
    );
    ref.current = thumbnails;
    // Models and textures that arrive later change every picture.
    const off = useStore.subscribe(
      (s) => s.assetLoadSummary.pending,
      (pending, before) => {
        if (pending === 0 && before > 0) thumbnails.refresh();
      }
    );
    return () => {
      off();
      thumbnails.dispose();
    };
  }, []);
  useEffect(() => ref.current?.setShots(shots), [shots]);
  return (id) => ref.current?.refresh(id);
}
