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
  leftPanelVisible: true,
  leftPanelTab: 'scene',
  rightPanelVisible: true,
  rightPanelTab: 'properties',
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

  it('leads out of the Streets folder once the street is there', () => {
    const inFolder = (step, catalogCategory) =>
      guidanceFor(step, { ...EDITOR, leftPanelTab: 'assets', catalogCategory });
    const streets = 'Streets and Intersections';
    expect(inFolder('add', streets)).toEqual({
      body: 'addBack',
      target: 'catalog-back'
    });
    expect(inFolder('street', streets).target).toBe('street-card');
    expect(inFolder('street', 'Vehicles').target).toBe('catalog-back');
  });

  it('asks for a hidden panel, or the tab, before what is in it', () => {
    const target = (step, state) =>
      guidanceFor(step, { ...EDITOR, ...state }).target;
    expect(target('add', { leftPanelVisible: false })).toBe('panel-left');
    expect(target('geospatial', { leftPanelVisible: false })).toBe(
      'panel-left'
    );
    const lane = { selected: 'lane' };
    expect(target('lane', lane)).toBe('lane-type');
    expect(target('lane', { ...lane, rightPanelVisible: false })).toBe(
      'panel-right'
    );
    expect(target('lane', { ...lane, rightPanelTab: 'console' })).toBe(
      'tab-properties'
    );
    expect(target('capture', { leftPanelVisible: false })).toBe('capture');
  });

  it('points at Generate for a ray traced render, signed in or not', () => {
    const state = { ...EDITOR, modal: 'screenshot', isRayTraced: true };
    expect(guidanceFor('generate', state)).toEqual({
      body: 'generateRayTraced',
      target: 'generate'
    });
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
