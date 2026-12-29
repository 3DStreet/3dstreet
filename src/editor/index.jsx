import './instrument';
import '@shared/utils/translateGuard';
import '../styles/tailwind.css';
import posthog from 'posthog-js';
import { createRoot } from 'react-dom/client';
import MainWrapper from './components/MainWrapper';
import { onTeamsJoined } from '@shared/utils/teamsJoined';
import { AuthProvider, GeoProvider } from './contexts';
import Events from './lib/Events';
import { AssetsLoader } from './lib/assetsLoader';
import { initCameras } from './lib/cameras';
import { Config } from './lib/config';
import { History } from './lib/history';
import { Shortcuts } from './lib/shortcuts';
import { Viewport } from './lib/viewport';
import './style/index.scss';
import { initPostHog } from '@shared/analytics/posthog';
import { assignTutorialGroup } from './lib/tutorials/audience.js';
import { assignStatusBarGroup } from './lib/statusBar/statusBarStore.js';
import { TRANSFORM_REFUSED, notifyRefusal } from './lib/transformGuard.js';
import { resolveCommand } from './lib/resolveCommand.js';
import { isEditingBlocked, refuseIfViewOnly } from './lib/viewOnly.js';
import { LocaleProvider } from './i18n/LocaleProvider';
import useStore from '@/store';
import { initializeLocationSync } from './lib/location-sync';

// Helper function to check if viewer mode is requested via URL parameter
function isViewerModeRequested() {
  const urlParams = new URLSearchParams(window.location.search);
  return (
    urlParams.get('viewer') === 'true' || urlParams.get('embed') === 'true'
  );
}

// ?embed=true: the viewer with minimal chrome for an <iframe> on another
// site (docs/visitor-build.md). Implies viewer mode.
function isEmbedRequested() {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('embed') === 'true';
}

function Inspector(configOverrides) {
  this.assetsLoader = new AssetsLoader();
  this.config = new Config(configOverrides);
  this.history = new History();
  this.isFirstOpen = true;
  this.modules = {};
  this.opened = false;
  // Wait for stuff.
  const doInit = () => {
    if (!AFRAME.scenes.length) {
      setTimeout(() => {
        doInit();
      }, 100);
      return;
    }

    this.sceneEl = AFRAME.scenes[0];
    if (this.sceneEl.hasLoaded) {
      this.init();
      return;
    }
    this.sceneEl.addEventListener('loaded', this.init.bind(this), {
      once: true
    });
  };
  doInit();
}

Inspector.prototype = {
  init: function () {
    // Wait for camera.
    if (!this.sceneEl.camera) {
      this.sceneEl.addEventListener(
        'camera-set-active',
        () => {
          this.init();
        },
        { once: true }
      );
      return;
    }

    this.container = document.querySelector('.a-canvas');
    initCameras(this);
    this.initUI();
  },

  initUI: function () {
    Shortcuts.init(this);
    this.initEvents();

    // Initialize location sync
    initializeLocationSync();

    this.selected = null;

    // Notyf renders HTML, and the message holds the team's name.
    onTeamsJoined((message) => {
      const text = document.createElement('span');
      text.textContent = message;
      STREET.notify?.infoMessage(text.innerHTML);
    });

    // Init React.

    const div = document.createElement('div');
    div.id = 'aframeInspector';
    div.setAttribute('data-aframe-inspector', 'app');
    document.body.appendChild(div);
    const root = createRoot(div);
    root.render(
      <LocaleProvider>
        <AuthProvider>
          <GeoProvider>
            <MainWrapper />
          </GeoProvider>
        </AuthProvider>
      </LocaleProvider>
    );

    this.scene = this.sceneEl.object3D;
    this.helpers = {};
    this.sceneHelpers = new THREE.Scene();
    this.sceneHelpers.userData.source = 'INSPECTOR';

    this.viewport = new Viewport(this);

    this.sceneEl.object3D.traverse((node) => {
      this.addHelper(node);
    });

    this.scene.add(this.sceneHelpers);
    this.open();

    // If viewer mode is requested, switch to it after initialization is
    // complete. The camera flies to the scene's saved start view via
    // the newScene camera animation once it loads.
    if (isEmbedRequested()) {
      useStore.getState().setIsEmbed(true);
    }
    if (isViewerModeRequested()) {
      useStore.getState().enterViewerMode();
    }
  },

  removeObject: function (object) {
    // Remove just the helper as the object will be deleted by A-Frame
    this.removeHelpers(object);
    Events.emit('objectremove', object);
  },

  addHelper: function (object) {
    let helper;

    if (object instanceof THREE.Camera) {
      this.cameraHelper = helper = new THREE.CameraHelper(object);
    } else if (object instanceof THREE.PointLight) {
      helper = new THREE.PointLightHelper(object, 1);
    } else if (object instanceof THREE.DirectionalLight) {
      helper = new THREE.DirectionalLightHelper(object, 1);
    } else if (object instanceof THREE.SpotLight) {
      helper = new THREE.SpotLightHelper(object, 1);
    } else if (object instanceof THREE.HemisphereLight) {
      helper = new THREE.HemisphereLightHelper(object, 1);
    } else if (object instanceof THREE.SkinnedMesh) {
      helper = new THREE.SkeletonHelper(object);
    } else {
      // no helper for this object type
      return;
    }

    helper.visible = false;
    this.sceneHelpers.add(helper);
    this.helpers[object.uuid] = helper;
    // SkeletonHelper doesn't have an update method
    if (helper.update) {
      helper.update();
    }
  },

  removeHelpers: function (object) {
    object.traverse((node) => {
      const helper = this.helpers[node.uuid];
      if (helper) {
        this.sceneHelpers.remove(helper);
        helper.dispose();
        delete this.helpers[node.uuid];
        Events.emit('helperremove', this.helpers[node.uuid]);
      }
    });
  },

  selectEntity: function (entity, emit) {
    this.selectedEntity = entity;
    useStore.setState({ baseMapSelected: false });
    if (entity) {
      // One selection at a time: an object or a Story row (selectStoryRow).
      useStore.setState({ activeShotId: null });
      this.select(entity.object3D);
    } else {
      this.select(null);
    }

    if (emit === undefined) {
      Events.emit('entityselect', entity);
    }

    // Update helper visibilities.
    for (const id in this.helpers) {
      this.helpers[id].visible = false;
    }

    if (entity === this.sceneEl) {
      return;
    }

    if (entity) {
      entity.object3D.traverse((node) => {
        if (this.helpers[node.uuid]) {
          this.helpers[node.uuid].visible = true;
        }
      });
    }
  },

  onNewScene: function (sceneEl) {
    this.history.clear();
    if (useStore.getState().isLoadingScene) {
      useStore.getState().updateLoadingProgress(95, 'Loading scene...');
      setTimeout(() => {
        useStore.getState().finishLoadingScene();
      }, 500);
    }
    // Model batching is armed and released by batch-models.js itself (beginBatching hooks
    // the "newScene" event), so it no longer needs an editor-side trigger here.
  },

  initEvents: function () {
    // Remove inspector component to properly unregister keydown listener when the inspector is loaded via a script tag,
    // otherwise the listener will be registered twice and we can't toggle the inspector from viewer mode with the shortcut.
    this.sceneEl.removeAttribute('inspector');
    Events.on('entityselect', (entity) => {
      this.selectEntity(entity, false);
    });

    Events.on('hidecursor', () => {
      // Disable raycaster before pausing the cursor entity to properly clear the current intersection,
      // having back the move cursor and so we have the correct pointer cursor when we enable
      // it again and hover to the previous hovered entity.
      this.cursor.setAttribute('raycaster', 'enabled', false);
      this.cursor.pause();
      this.selectEntity(null);
    });
    Events.on('showcursor', () => {
      this.cursor.play();
      this.cursor.setAttribute('raycaster', 'enabled', true);
    });

    document.addEventListener('child-detached', (event) => {
      const entity = event.detail.el;
      AFRAME.INSPECTOR.removeObject(entity.object3D);
    });
  },

  // For automatic edits (an intersection settling), skipped without a word
  // where execute would refuse them.
  isEditingBlocked,

  execute: function (cmdName, payload, optionalName, callback = undefined) {
    if (refuseIfViewOnly()) return TRANSFORM_REFUSED;
    const resolved = resolveCommand(cmdName, payload, optionalName, callback);
    if (!resolved.Cmd) {
      console.error(`Command ${resolved.cmdName} not found`);
      return;
    }
    if (resolved.refusal) {
      notifyRefusal(resolved.payload?.entity, resolved.refusal);
      return TRANSFORM_REFUSED;
    }
    return this.history.execute(
      new resolved.Cmd(this, resolved.payload, resolved.callback),
      resolved.optionalName
    );
  },

  undo: function () {
    if (refuseIfViewOnly()) return;
    this.history.undo();
  },

  redo: function () {
    if (refuseIfViewOnly()) return;
    this.history.redo();
  },

  selectById: function (id) {
    if (id === this.camera.id) {
      this.select(this.camera);
      return;
    }
    const object = this.scene.getObjectById(id);
    if (object) {
      this.select(object);
    }
  },

  /**
   * Change to select object.
   */
  select: function (object3D) {
    if (this.selected === object3D) {
      return;
    }
    this.selected = object3D;
    Events.emit('objectselect', object3D);
  },

  deselect: function () {
    this.select(null);
  },

  /**
   * Prevent pause elements with data-no-pause attribute while open inspector
   */
  playNoPauseElements: function () {
    const noPauseElements = document.querySelectorAll(
      'a-entity[data-no-pause]'
    );
    noPauseElements.forEach((elem) => {
      elem.play();
    });
  },
  /**
   * Open the editor UI
   */
  open: function (focusEl) {
    this.opened = true;
    this.inspectorActive = true;
    this.sceneHelpers.visible = true;

    if (this.sceneEl.hasAttribute('embedded')) {
      // Remove embedded styles, but keep track of it.
      this.sceneEl.removeAttribute('embedded');
      this.sceneEl.setAttribute('aframe-inspector-removed-embedded');
    }

    document.body.classList.add('aframe-inspector-opened');
    this.sceneEl.resize();
    this.sceneEl.pause();
    this.sceneEl.exitVR();

    Shortcuts.enable();

    // Trick scene to run the cursor tick.
    this.sceneEl.isPlaying = true;
    this.cursor.play();

    // emit play event on elements with data-no-pause attribute
    this.playNoPauseElements();

    if (
      !focusEl &&
      this.isFirstOpen &&
      AFRAME.utils.getUrlParameter('inspector')
    ) {
      // Focus entity with URL parameter on first open.
      focusEl = document.getElementById(
        AFRAME.utils.getUrlParameter('inspector')
      );
    }
    if (focusEl) {
      this.selectEntity(focusEl);
      Events.emit('objectfocus', focusEl.object3D);
    }
    this.isFirstOpen = false;
  },

  /**
   * Closes the editor and gives the control back to the scene
   */
  close: function () {
    this.opened = false;
    this.inspectorActive = false;
    this.sceneHelpers.visible = false;

    // Untrick scene when we enabled this to run the cursor tick.
    this.sceneEl.isPlaying = false;

    this.sceneEl.play();
    this.cursor.pause();

    if (this.sceneEl.hasAttribute('aframe-inspector-removed-embedded')) {
      this.sceneEl.setAttribute('embedded', '');
      this.sceneEl.removeAttribute('aframe-inspector-removed-embedded');
    }
    document.body.classList.remove('aframe-inspector-opened');
    this.sceneEl.resize();
    Shortcuts.disable();
    document.activeElement.blur();
  }
};

const inspector = (AFRAME.INSPECTOR = new Inspector(
  window.AFRAME_INSPECTOR_CONFIG
));
// Before PostHog starts: its own record is how a returning device is told.
const tutorialGroup = assignTutorialGroup();
const statusBarGroup = assignStatusBarGroup(tutorialGroup === 'returning');
initPostHog();
posthog.register({
  tutorial_group: tutorialGroup,
  status_bar_group: statusBarGroup
});
// Tag every event with the active UI locale so the #656 experiment can compare
// activation/retention/conversion across en / es / pt-BR cohorts in PostHog.
posthog.register({ locale: useStore.getState().locale });

// A-Frame canvas needs to be outside of a-scene for posthog recording to work
const sceneLoaded = () => {
  const canvas = document.querySelector('canvas.a-canvas');
  if (canvas) {
    document.body.appendChild(canvas);
  }
};
document.addEventListener('DOMContentLoaded', () => {
  const scene = document.querySelector('a-scene');
  // Register the newScene handler here — as early as the <a-scene> element
  // exists in the DOM, before A-Frame initializes/plays it and set-loader-from-
  // hash kicks off the scene-JSON fetch that ends in emit('newScene'). Doing it
  // in Inspector init (initEvents) was too late and lost the race
  // intermittently, leaving the loading modal stuck at "Finalizing..." until its
  // 30s optimistic timeout. See issue #1760.
  scene.addEventListener('newScene', () => inspector.onNewScene(scene));
  if (scene.hasLoaded) {
    sceneLoaded();
  } else {
    scene.addEventListener('loaded', sceneLoaded);
  }
});

export { inspector };
