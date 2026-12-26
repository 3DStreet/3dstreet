import { describe, expect, it } from 'vitest';
import {
  guidanceFor,
  showsOver
} from '@/editor/components/elements/TutorialStrip/guidance.js';
import {
  bodies,
  stepTitles
} from '@/editor/components/elements/TutorialStrip/messages.js';
import { TUTORIAL_IDS, stepsFor } from '@/editor/lib/tutorials/definitions.js';

const EDITOR = {
  modal: null,
  leftPanelTab: 'scene',
  catalogCategory: null,
  isSignedIn: false,
  selected: null,
  hasParkingLane: true,
  fromStreetmix: false
};

describe('tutorial guidance', () => {
  it('has a title and a text for every step, whatever is open', () => {
    const states = [null, 'street', 'lane', 'geospatial', 'object'].flatMap(
      (selected) =>
        [null, 'screenshot', 'geo'].map((modal) => ({
          ...EDITOR,
          selected,
          modal
        }))
    );
    for (const tutorial of TUTORIAL_IDS) {
      for (const step of stepsFor(tutorial, { hasStreet: false })) {
        expect(stepTitles[step], step).toBeTruthy();
        for (const state of states) {
          expect(bodies[guidanceFor(step, state).body], step).toBeTruthy();
        }
      }
    }
  });

  it('follows the catalog: tab, folder, card', () => {
    const target = (state) =>
      guidanceFor('add', { ...EDITOR, ...state }).target;
    expect(target({})).toBe('tab-assets');
    expect(target({ leftPanelTab: 'assets' })).toBe('folder-Vehicles');
    expect(target({ leftPanelTab: 'assets', catalogCategory: 'Signs' })).toBe(
      'catalog-cards'
    );
  });

  it('sends someone who closed the capture dialog back to it', () => {
    expect(guidanceFor('style', EDITOR).target).toBe('capture');
  });

  it('offers sign-in for an AI render only when signed out', () => {
    const state = { ...EDITOR, modal: 'screenshot' };
    expect(guidanceFor('generate', state).signIn).toBe(true);
    expect(
      guidanceFor('generate', { ...state, isSignedIn: true }).signIn
    ).toBeUndefined();
  });

  it('shows over the dialogs a tutorial uses and hides under the rest', () => {
    expect(showsOver('screenshot', 'basics', null)).toBe(true);
    expect(showsOver('screenshot', 'basics', 'move')).toBe(false);
    expect(showsOver('screenshot', 'render', 'style')).toBe(true);
    expect(showsOver('geo', 'location', 'setLocation')).toBe(true);
    expect(showsOver('signin', 'render', 'generate')).toBe(false);
  });
});
