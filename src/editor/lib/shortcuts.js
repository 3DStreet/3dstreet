import Events from './Events';
import { removeSelectedEntity, cloneSelectedEntity } from './entity';
import {
  copySelectedEntity,
  cutSelectedEntity,
  pasteFromClipboard
} from './clipboard';
import { deleteShot, selectStoryRow } from './shots/shotActions.js';
import { getOS } from './utils';
import useStore from '@/store';
import { isWasdNav } from './nav-experimental/flag.js';
import { shouldCaptureKeyEvent } from './keyCapture.js';

const os = getOS();

// While the first-person kit (?wasd=on) is off, the nav controls do not
// claim w/a/s/d, so the legacy s/d shortcuts (scale/clone) stay live
// ALONGSIDE their l/c replacements — launch keeps the legacy keymap, and the
// eventual flag flip removes only the legacy keys.
const wasdNav = isWasdNav();

export const Shortcuts = {
  enabled: false,
  shortcuts: {
    default: {},
    modules: {}
  },
  // Escape acts on key-up, but only for a press whose key-down the editor
  // accepted. The viewer returns to the editor on Escape's key-down, and the
  // key-up of that same press must not then also leave a group level or
  // clear the selection.
  //
  // The key-down record is read and cleared in the CAPTURE phase, because
  // tools that act on Escape stop its key-up before the bubble phase (see
  // docs/groups.md). Stopping propagation does not keep other listeners on
  // the same target and phase from running, so this listener sees every
  // Escape key-up whatever the order tools registered in. The bubble listener
  // reads escapePressAccepted: whether the press now ending had a key-down the
  // editor accepted.
  escapeDown: false,
  escapePressAccepted: false,
  resetEscape: function () {
    this.escapeDown = false;
    this.escapePressAccepted = false;
  },
  onKeyUpCapture: function (event) {
    if (event.keyCode !== 27) return;
    this.escapePressAccepted = this.escapeDown;
    this.escapeDown = false;
  },
  onKeyUp: function (event) {
    // escapePressAccepted is cleared before the gate below, so a gated key-up
    // does not leave it set.
    const pressAccepted = event.keyCode === 27 && this.escapePressAccepted;
    if (event.keyCode === 27) this.escapePressAccepted = false;

    if (!shouldCaptureKeyEvent(event) || !AFRAME.INSPECTOR.opened) {
      return;
    }

    var keyCode = event.keyCode;

    // esc: leave one open group level if a group is open, else unselect entity
    if (
      keyCode === 27 &&
      pressAccepted &&
      !this.inspector.groupScope.escape()
    ) {
      if (this.inspector.selectedEntity) {
        this.inspector.selectEntity(null);
      } else {
        selectStoryRow(null);
      }
    }

    // r: shape draw tool (was the ruler until 2026-08; shapes measure now)
    if (keyCode === 82) {
      Events.emit('toolchange', 'shape');
    }

    // h: hand
    if (keyCode === 72) {
      Events.emit('toolchange', 'hand');
    }

    // l: scale (was 's' until 2026-05-09; remapped for nav controls).
    // 's' still scales while the WASD kit is gated off.
    if (keyCode === 76 || (!wasdNav && keyCode === 83)) {
      Events.emit('transformmodechange', 'scale');
    }

    // m: step through the move gizmos in menu order. The toolbar resolves
    // the next one, because only it knows when the hand or shape tool is on.
    if (keyCode === 77) {
      Events.emit('transformmodecycle');
    }

    // o: transform space
    if (keyCode === 79) {
      Events.emit('transformspacechange');
    }

    // g: toggle grid
    if (keyCode === 71) {
      const { isGridVisible, setIsGridVisible } = useStore.getState();
      setIsGridVisible(!isGridVisible);
    }

    // backspace & delete: remove selected entity. Suppressed while the shape
    // draw tool is active — there Backspace/Delete steps back the pending
    // vertex (handled on keydown in ShapeDrawAction), and this keyup must not
    // also delete whatever entity happened to be selected when drawing began.
    // Suppressed too while a single vertex of a selected shape is
    // sub-selected, where the key means "delete that vertex" and is handled
    // there; this is the fail-safe for that interception missing. With nothing
    // sub-selected the shortcut stays live, so Delete on a selected shape
    // deletes the shape as it does for any other entity.
    if (
      (keyCode === 8 || keyCode === 46) &&
      !useStore.getState().shapeDrawActive &&
      !useStore.getState().shapeVertexSelected
    ) {
      const { activeShotId, story } = useStore.getState();
      if (AFRAME.INSPECTOR.selectedEntity) removeSelectedEntity();
      else if (story.shots.some((s) => s.id === activeShotId)) {
        deleteShot(activeShotId);
      }
    }

    // d: clone selected entity (legacy binding, live while the WASD kit
    // is gated off). Its 'c' replacement fires in onKeyDown — see there.
    if (!wasdNav && keyCode === 68) {
      cloneSelectedEntity();
    }

    // f: Focus on selected entity.
    if (keyCode === 70) {
      const selectedEntity = AFRAME.INSPECTOR.selectedEntity;
      if (selectedEntity !== undefined && selectedEntity !== null) {
        Events.emit('objectfocus', selectedEntity.object3D);
      }
    }

    // 1: return to the perspective camera. The ortho-view shortcuts
    // (2/3/4/6/7 → cameraorthographictoggle) were removed 2026-07-17:
    // ExperimentalControls has no ortho navigation, so ortho views froze
    // the camera with no menu path back (PR #1851 review). The cameras.js
    // machinery is intact if ortho views return later; '1' stays as a
    // recovery hatch should the editor ever land on an ortho camera.
    if (keyCode === 49) {
      Events.emit('cameraperspectivetoggle');
    }

    for (var moduleName in this.shortcuts.modules) {
      var shortcutsModule = this.shortcuts.modules[moduleName];
      if (
        shortcutsModule[keyCode] &&
        (!shortcutsModule[keyCode].mustBeActive ||
          (shortcutsModule[keyCode].mustBeActive &&
            AFRAME.INSPECTOR.modules[moduleName].active))
      ) {
        this.shortcuts.modules[moduleName][keyCode].callback();
      }
    }
  },
  onKeyDown: function (event) {
    if (!shouldCaptureKeyEvent(event) || !AFRAME.INSPECTOR.opened) {
      return;
    }

    // Not on auto-repeat: holding the Escape that left the viewer repeats
    // key-downs once the editor is back, and those must not arm it.
    if (event.keyCode === 27 && !event.repeat) this.escapeDown = true;

    if (
      (event.ctrlKey && os !== 'macos') ||
      (event.metaKey && os === 'macos')
    ) {
      // ctrl+z: undo
      // ctrl+shift+z: redo
      if (event.keyCode === 90) {
        event.preventDefault(); // Prevent browser specific hotkeys
        event.stopPropagation();
        if (event.shiftKey) {
          AFRAME.INSPECTOR.redo();
        } else {
          AFRAME.INSPECTOR.undo();
        }
      }

      if (document.activeElement.tagName !== 'INPUT') {
        // Let the browser handle a native text-selection copy (e.g. text
        // highlighted in a panel) instead of hijacking it for the entity.
        const hasTextSelection = !!window.getSelection()?.toString();

        // c: copy selected entity to clipboard
        if (
          event.keyCode === 67 &&
          AFRAME.INSPECTOR.selectedEntity &&
          !hasTextSelection
        ) {
          event.preventDefault();
          copySelectedEntity();
        }

        // x: cut selected entity (copy + undoable delete)
        if (
          event.keyCode === 88 &&
          AFRAME.INSPECTOR.selectedEntity &&
          !hasTextSelection
        ) {
          event.preventDefault();
          cutSelectedEntity();
        }

        // v: paste entity from clipboard
        if (event.keyCode === 86) {
          event.preventDefault();
          pasteFromClipboard();
        }
      }
    }

    // c: clone selected entity (was 'd' until 2026-05-09; remapped for
    // nav controls). On keydown so the Ctrl/Cmd state of the SAME press
    // gates it — a keyup check misfired when Ctrl was released a beat
    // before C on a copy, cloning the entity as a side effect.
    if (
      event.keyCode === 67 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.repeat
    ) {
      cloneSelectedEntity();
    }

    // [ and ]: toggle the left or the right panel. By position on the
    // keyboard, since many layouts have no unmodified bracket keys. Not with
    // a modifier: Cmd+[ and Cmd+] are the browser's back and forward.
    if (
      (event.code === 'BracketLeft' || event.code === 'BracketRight') &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.repeat
    ) {
      const state = useStore.getState();
      if (event.code === 'BracketLeft') state.toggleLeftPanelVisible();
      else state.toggleRightPanelVisible();
      event.preventDefault();
      event.stopPropagation();
    }

    // `: hide both panels, or show both when both are hidden
    if (event.keyCode === 192) {
      useStore.getState().togglePanelsVisible();
      event.preventDefault();
      event.stopPropagation();
    }

    // p: enter the Viewer and start playing. Gated to non-input focus +
    // a registered playable capability in the scene (driveable vehicle,
    // playable managed-street, ...). Mirrors the toolbar Play button.
    if (
      event.keyCode === 80 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      document.activeElement.tagName !== 'INPUT' &&
      document.activeElement.tagName !== 'TEXTAREA'
    ) {
      const sceneEl = document.querySelector('a-scene');
      if (sceneEl?.systems?.['mode-manager']?.hasPlayable()) {
        useStore.getState().enterViewerMode();
        sceneEl.systems['play-mode'].start({ origin: 'editor' });
        event.preventDefault();
        event.stopPropagation();
      }
    }
  },
  enable: function () {
    if (this.enabled) {
      this.disable();
    }

    this.resetEscape();
    window.addEventListener('keydown', this.onKeyDown, false);
    window.addEventListener('keyup', this.onKeyUpCapture, true);
    window.addEventListener('keyup', this.onKeyUp, false);
    window.addEventListener('blur', this.onBlur, false);
    this.enabled = true;
  },
  disable: function () {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUpCapture, true);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.resetEscape();
    this.enabled = false;
  },
  onBlur: function () {
    this.resetEscape();
  },
  checkModuleShortcutCollision: function (keyCode, moduleName, mustBeActive) {
    if (
      this.shortcuts.modules[moduleName] &&
      this.shortcuts.modules[moduleName][keyCode]
    ) {
      console.warn(
        'Keycode <%s> already registered as shortcut within the same module',
        keyCode
      );
    }
  },
  registerModuleShortcut: function (
    keyCode,
    callback,
    moduleName,
    mustBeActive
  ) {
    if (this.checkModuleShortcutCollision(keyCode, moduleName, mustBeActive)) {
      return;
    }

    if (!this.shortcuts.modules[moduleName]) {
      this.shortcuts.modules[moduleName] = {};
    }

    if (mustBeActive !== false) {
      mustBeActive = true;
    }

    this.shortcuts.modules[moduleName][keyCode] = {
      callback,
      mustBeActive
    };
  },
  init: function (inspector) {
    this.inspector = inspector;
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUpCapture = this.onKeyUpCapture.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
  }
};
