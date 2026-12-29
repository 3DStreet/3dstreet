/**
 * What the strip says and marks for a step, given the editor right now. Pure,
 * so the wording rules are testable.
 *
 * editor: {
 *   modal, leftPanelVisible, leftPanelTab, rightPanelVisible, rightPanelTab,
 *   catalogCategory, isSignedIn, isRayTraced,
 *   selected: null | 'street' | 'lane' | 'geospatial' | 'object',
 *   hasParkingLane, fromStreetmix
 * }
 * Returns { body, target, signIn }: `body` a key of `bodies`; `target` a
 * `data-tutorial` name, or 'scene:lane' | 'scene:street' for a point in the
 * 3D view; `signIn` to offer the sign-in button.
 */
const SCREENSHOT_STEPS = ['style', 'generate', 'compare'];

const STREETS_FOLDER = 'Streets and Intersections';

// Which side panel a target is in.
const IN_LEFT_PANEL =
  /^(tab-assets|tab-scene|geospatial|folder-.*|catalog-.*|street-card)$/;
const IN_RIGHT_PANEL = /^(lane-type|set-location|base-maps)$/;

function catalogGuidance(editor, prefix, folder) {
  if (editor.leftPanelTab !== 'assets') {
    return { body: `${prefix}Tab`, target: 'tab-assets' };
  }
  if (!editor.catalogCategory) {
    return { body: `${prefix}Folder`, target: `folder-${folder}` };
  }
  if (prefix === 'street') {
    return editor.catalogCategory === folder
      ? // Not the whole list: some of its cards ask for a link or a plan.
        { body: 'streetCard', target: 'street-card' }
      : { body: 'streetBack', target: 'catalog-back' };
  }
  // Still open from adding the street; another street isn't something in it.
  return editor.catalogCategory === STREETS_FOLDER
    ? { body: 'addBack', target: 'catalog-back' }
    : { body: 'addCard', target: 'catalog-cards' };
}

/** The guidance of a step, or how to bring its control into view first. */
export function guidanceFor(step, editor) {
  const guidance = stepGuidance(step, editor);
  if (IN_LEFT_PANEL.test(guidance.target) && !editor.leftPanelVisible) {
    return { body: 'showLeftPanel', target: 'panel-left' };
  }
  if (IN_RIGHT_PANEL.test(guidance.target)) {
    if (!editor.rightPanelVisible) {
      return { body: 'showRightPanel', target: 'panel-right' };
    }
    if (editor.rightPanelTab !== 'properties') {
      return { body: 'openProperties', target: 'tab-properties' };
    }
  }
  return guidance;
}

function stepGuidance(step, editor) {
  if (SCREENSHOT_STEPS.includes(step) && editor.modal !== 'screenshot') {
    return { body: 'reopenCapture', target: 'capture' };
  }
  switch (step) {
    case 'street':
      return catalogGuidance(editor, 'street', STREETS_FOLDER);
    case 'orbit':
      return { body: editor.fromStreetmix ? 'orbitStreetmix' : 'orbit' };
    case 'lane':
      if (editor.selected === 'lane') {
        return { body: 'laneType', target: 'lane-type' };
      }
      return {
        body: editor.hasParkingLane ? 'laneParking' : 'laneAny',
        target: 'scene:lane'
      };
    case 'add':
      return catalogGuidance(editor, 'add', 'Vehicles');
    case 'move':
      return {
        body: editor.selected === 'object' ? 'moveDrag' : 'moveSelect'
      };
    case 'capture':
      return { body: 'capture', target: 'capture' };
    case 'geospatial':
      return {
        body: 'geospatial',
        target: editor.leftPanelTab === 'scene' ? 'geospatial' : 'tab-scene'
      };
    case 'setLocation':
      if (editor.modal === 'geo') return { body: 'setLocationPick' };
      if (editor.selected !== 'geospatial') {
        return stepGuidance('geospatial', editor);
      }
      return {
        body: editor.isSignedIn ? 'setLocation' : 'setLocationSignIn',
        target: 'set-location'
      };
    case 'baseMap':
      return editor.selected === 'geospatial'
        ? { body: 'baseMap', target: 'base-maps' }
        : stepGuidance('geospatial', editor);
    case 'align':
      return editor.selected === 'street'
        ? { body: 'alignDrag' }
        : { body: 'alignSelect', target: 'scene:street' };
    case 'angle':
      return { body: 'angle' };
    case 'openCapture':
      return { body: 'openCapture', target: 'capture' };
    case 'style':
      return { body: 'style', target: 'render-styles' };
    case 'generate':
      if (editor.isRayTraced) {
        return { body: 'generateRayTraced', target: 'generate' };
      }
      return editor.isSignedIn
        ? { body: 'generate', target: 'generate' }
        : { body: 'generateSignIn', target: 'ai-model', signIn: true };
    case 'compare':
      return { body: 'compare', target: 'compare' };
    default:
      return {};
  }
}

/** Dialogs a tutorial goes on working in. Any other one hides the strip. */
export function showsOver(modal, tutorial, step) {
  if (!modal) return true;
  if (modal === 'screenshot') {
    // Basics ends here, on the picture to download.
    return tutorial === 'render' || (tutorial === 'basics' && !step);
  }
  return modal === 'geo' && tutorial === 'location';
}
