import { useEffect, useState } from 'react';
import useStore from '@/store';
import Events from '../lib/Events';

/**
 * True when the scene has anything for Play to actually do — i.e. at
 * least one playable capability registered with the mode-manager
 * system reports itself present in the scene (a driveable vehicle, an
 * animated street, a traffic replay layer, ...).
 *
 * With no capabilities registered (the foundation state) this is
 * always false and play controls stay hidden.
 *
 * Watches the scene via MutationObserver, plus the editor Events bus'
 * 'entityupdate' — A-Frame's setAttribute for component property
 * updates doesn't always rewrite the DOM attribute string immediately,
 * so property toggles from the inspector panel can be missed by the
 * observer alone.
 */
export function useHasPlayable() {
  return usePlayableCheck((modeManager) => modeManager.hasPlayable());
}

/**
 * True when the scene has a buildable area for Visitor Build
 * (build-area registered as a playable capability). Same watchers as
 * useHasPlayable.
 */
export function useHasBuildArea() {
  return usePlayableCheck((modeManager) =>
    modeManager.getPlayableCapabilities().includes('build-area')
  );
}

/** True when the scene has traffic, simulated or replayed. */
export function useHasTraffic() {
  return usePlayableCheck((modeManager) => modeManager.hasTraffic());
}

/** What follows the last shot (docs/shots.md). */
export function useEnding() {
  return usePlayableCheck((modeManager) => modeManager.getEnding());
}

/** The endings the scene supports. */
export function useEndingOptions() {
  const options = usePlayableCheck((modeManager) =>
    modeManager.getEndingOptions().join()
  );
  return options ? options.split(',') : [];
}

// `check` returns a primitive, so an unchanged answer does not re-render.
function usePlayableCheck(check) {
  const [answer, setAnswer] = useState(false);
  useEffect(() => {
    const sceneEl = document.querySelector('a-scene');
    if (!sceneEl) return undefined;
    const runCheck = () => {
      const modeManager = sceneEl.systems?.['mode-manager'];
      setAnswer(modeManager ? check(modeManager) : false);
    };
    // hasPlayable() runs several full-scene querySelectorAll sweeps. A managed
    // street generation inserts hundreds of nodes in one burst, and both the
    // MutationObserver and the entityupdate bus can fire per node — coalesce a
    // burst into a single rAF-deferred check so we don't re-scan the whole
    // scene O(mutations) times on the load hot path.
    let scheduled = 0;
    const recheck = () => {
      if (scheduled) return;
      scheduled = requestAnimationFrame(() => {
        scheduled = 0;
        runCheck();
      });
    };
    runCheck();
    const obs = new MutationObserver(recheck);
    obs.observe(sceneEl, { childList: true, subtree: true });
    Events.on('entityupdate', recheck);
    // Adding/removing a role component (focus-hotspot) through the
    // properties panel is an attribute change, no DOM mutation and no
    // entityupdate.
    Events.on('componentadd', recheck);
    Events.on('componentremove', recheck);
    // The story lives in an attribute too.
    const offStory = useStore.subscribe((s) => s.story, recheck);
    return () => {
      offStory();
      if (scheduled) cancelAnimationFrame(scheduled);
      obs.disconnect();
      Events.off('entityupdate', recheck);
      Events.off('componentadd', recheck);
      Events.off('componentremove', recheck);
    };
    // `check` is an inline predicate that only reads mode-manager state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return answer;
}
