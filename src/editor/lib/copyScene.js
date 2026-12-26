/**
 * Take a copy of a scene the user can't edit (#2196): signs in first when
 * signed out. Once the copy is theirs, ViewOnlyBar opens the editor on it.
 */
import posthog from 'posthog-js';
import useStore from '@/store';

/**
 * Playing changes the live scene (a driven car, traffic), so it ends before
 * the scene is copied or exported.
 */
export function endPlay() {
  if (!useStore.getState().isPlaying) return;
  document.querySelector('a-scene')?.systems?.['play-mode']?.stop();
}

export function makeSceneCopy(currentUser, reason) {
  posthog.capture('view_only_make_copy_clicked', { reason });
  endPlay();
  const store = useStore.getState();
  if (currentUser) store.saveScene(true, true);
  else store.openSignInToSave();
}
