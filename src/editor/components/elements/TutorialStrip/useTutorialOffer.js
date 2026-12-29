/**
 * Starts the basics tutorial for a new visitor, once they are looking at a
 * scene of their own (audience.js picks who). Both the tutorial and the
 * control group reach this moment, and `tutorial_eligible` records it, so the
 * two groups compared are the same kind of visitor.
 */
import { useEffect } from 'react';
import posthog from 'posthog-js';
import useStore from '@/store';
import { auth } from '@shared/services/firebase';
import {
  assignTutorialGroup,
  isAwaitingOffer,
  isEstablishedAccount,
  markOffered
} from '@/editor/lib/tutorials/audience.js';
import { useTutorialStore } from '@/editor/lib/tutorials/tutorialStore.js';
import { readContext } from './sceneState.js';

const CHECK_MS = 1000;
// Narrower, the strip no longer fits between the two side panels.
const MIN_WIDTH = 1120;

const isDesktop = () =>
  window.innerWidth >= MIN_WIDTH &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const isOwnScene = () =>
  !STREET.utils.getCurrentSceneId() ||
  (!!auth.currentUser && STREET.utils.getAuthorId() === auth.currentUser.uid);

/** A street is on its way from a link (or an agent is driving). */
const isSceneComing = () => /street(mix|plan)|coastmix|mcp/.test(location.hash);

function isRightMoment() {
  const { modal, isLoadingScene, isInspectorEnabled } = useStore.getState();
  if (modal || isLoadingScene || !isInspectorEnabled) return false;
  if (!isDesktop() || !isOwnScene()) return false;
  return readContext().hasStreet || !isSceneComing();
}

export function useTutorialOffer() {
  useEffect(() => {
    if (!isAwaitingOffer()) return undefined;
    let wasRight = false;
    const timer = setInterval(() => {
      // Twice in a row: dialogs follow each other as a scene starts.
      const isRight = isRightMoment();
      const settled = isRight && wasRight;
      wasRight = isRight;
      if (!settled) return;
      clearInterval(timer);
      markOffered();
      if (isEstablishedAccount(auth.currentUser)) return;
      const { active, start } = useTutorialStore.getState();
      // Already started one from the Help menu.
      if (active) return;
      const group = assignTutorialGroup();
      const context = readContext();
      posthog.capture('tutorial_eligible', {
        tutorial_group: group,
        has_street: context.hasStreet
      });
      if (group === 'tutorial') start('basics', 'auto', context);
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, []);
}
