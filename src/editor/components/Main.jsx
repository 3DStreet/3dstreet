import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import classNames from 'classnames';
import { useIntl } from 'react-intl';
import RightPanel from './scenegraph/RightPanel';
import Events from '../lib/Events';
import ModalTextures from './modals/ModalTextures';
import SceneGraph from './scenegraph/SceneGraph';
import {
  LoadOnOpen,
  ScenesSkeleton,
  ScreenshotSkeleton
} from './modals/LoadOnOpen';
import { PdfPageModal } from './modals/PdfPageModal';
import { ShareModal } from './modals/ShareModal';
import { ExportModal } from './modals/ExportModal';
// import ViewportHUD from "./viewport/ViewportHUD";
import { SignInModal } from './modals/SignInModal';
import { EditorSettingsModal } from './modals/SettingsModal';
import EditorUpgradeModal, { loadUpgradeModal } from './EditorUpgradeModal.jsx';
import { lazyPart } from './lazyPart.jsx';
import AssetsPanel from './scenegraph/LazyAssetsPanel.js';
import { preloadWhenIdle } from '../lib/preloadWhenIdle.js';
import EditorBuyTokensModal from './EditorBuyTokensModal.jsx';
import EditorProjectPassModal from './EditorProjectPassModal.jsx';
import EditorRedeemPassModal from './EditorRedeemPassModal.jsx';
import { SceneDropTarget } from './elements/AddLayerPanel';
import { NewModal } from './modals/NewModal';
import { LoadingSceneModal } from './modals/LoadingSceneModal';
import { ExportingSceneModal } from './modals/ExportingSceneModal';
import { ConfirmModal } from './modals/ConfirmModal';
import { EditAccess } from './elements/EditAccess';
import { SceneSaver } from './elements/Save';
import { SaveStatusBanner } from './elements/SaveStatusBanner';
import AdminPages from './admin/AdminPages.jsx';
import Toolbar from './scenegraph/Toolbar.jsx';
import { ActionBar } from './elements/ActionBar';
import { PrimaryToolbar } from './elements/PrimaryToolbar';
import { ShotTourBar } from './elements/ShotTourBar';
import { Compass } from './elements/Compass';
import { ContextViewButton } from './elements/ContextViewButton';
import { OsmUpgradeChip } from './elements/OsmUpgradeChip';
import { StreetPhotosOverlay } from './elements/StreetPhotos';
import { TutorialStrip } from './elements/TutorialStrip';
import { PlanAlignPanel } from './elements/PlanAlignPanel';
import { PlayModeControls, FlyModeControls } from './elements/PlayModeControls';
import { RaceFinishBanner } from './elements/RaceFinishBanner';
import { FocusHotspotPanel } from './elements/FocusHotspotPanel/FocusHotspotPanel.jsx';
import { BuildPalette } from './elements/BuildPalette';
import useStore from '@/store';
import { RENDER_MODAL } from '../lib/aiRender/renderRequests.js';
import UnofficialDeploymentBanner from './UnofficialDeploymentBanner.jsx';
import {
  matchesMedia,
  PANEL_WIDTH_PX,
  PHONE_QUERY,
  startPanelLayout
} from '../lib/panelLayout.js';
import { useNavMode } from '../lib/nav-experimental/useNavMode';

import { RecoveryCue } from '../lib/nav-experimental/RecoveryCue.jsx';
import { isStreetLevelNav } from '../lib/nav-experimental/index.js';
import { useProfileLocaleSync } from '../i18n/useProfileLocaleSync';
import styles from './Main.module.scss';

// These load the first time they open (LoadOnOpen).
const loadScenesModal = () =>
  import('./modals/ScenesModal').then((m) => m.ScenesModal);
const loadScreenshotModal = () =>
  import('./modals/ScreenshotModal').then((m) => m.ScreenshotModal);
const loadGeoModal = () => import('./modals/GeoModal').then((m) => m.GeoModal);
const loadInvitationModal = () =>
  import('./modals/InvitationModal').then((m) => m.InvitationModal);
const loadRenderModals = () =>
  Promise.all([
    import('./modals/AIRenderRequestModal'),
    import('./modals/AIRenderBatchModal')
  ]).then(([{ AIRenderRequestModal }, { AIRenderBatchModal }]) => {
    const RenderModals = () => (
      <>
        <AIRenderRequestModal />
        <AIRenderBatchModal />
      </>
    );
    return RenderModals;
  });

const AssetDeepLinkModal = lazyPart('asset details', () =>
  import('./AssetDeepLinkModal.jsx').then((m) => m.default)
);

export default function Main() {
  const [state, setState] = useState({
    entity: null,
    isModalTexturesOpen: false,
    sceneEl: AFRAME.scenes[0]
  });

  useEffect(() => {
    const htmlEditorButton = document?.querySelector(
      '.viewer-logo-start-editor-button'
    );
    htmlEditorButton && htmlEditorButton.remove();

    Events.on('opentexturesmodal', function (selectedTexture, textureOnClose) {
      setState((prevState) => ({
        ...prevState,
        selectedTexture: selectedTexture,
        isModalTexturesOpen: true,
        textureOnClose: textureOnClose
      }));
    });
    Events.on('entityselect', (entity) => {
      setState((prevState) => ({
        ...prevState,
        entity: entity
      }));
    });
  }, []);

  const onModalTextureOnClose = (value) => {
    setState((prevState) => ({
      ...prevState,
      isModalTexturesOpen: false
    }));
    if (state.textureOnClose) {
      state.textureOnClose(value);
    }
  };

  const scene = state.sceneEl;
  const isInspectorEnabled = useStore((state) => state.isInspectorEnabled);
  const sceneTitle = useStore((state) => state.sceneTitle);

  // Browser tab / history title: "Scene Title · 3DStreet" (GitHub-style), or
  // plain "3DStreet" for an untitled/new scene. Until a first title is known,
  // the one the page was served with stays (scenePage, #1970).
  const hasSetTitle = useRef(false);
  useEffect(() => {
    const title = sceneTitle?.trim();
    if (!title && !hasSetTitle.current) return;
    hasSetTitle.current = true;
    document.title = title ? `${title} · 3DStreet` : '3DStreet';
  }, [sceneTitle]);
  // Sync the UI locale with the signed-in user's stored profile preference.
  useProfileLocaleSync();
  // A scene link the loader could not decode (json-utils_1.1.js): toast
  // here, where the message can be localized.
  const intl = useIntl();
  const sceneLinkError = useStore((state) => state.sceneLinkError);
  useEffect(() => {
    if (!sceneLinkError) return;
    STREET.notify?.errorMessage(
      intl.formatMessage({
        id: 'sceneLink.decodeFailed',
        defaultMessage:
          'Could not open this scene link. It may be incomplete; try copying the whole link again.'
      })
    );
    useStore.getState().setSceneLinkError(false);
  }, [sceneLinkError, intl]);
  // What an editor user is likely to open next. Not for the viewer or an embed.
  useEffect(() => {
    if (!isInspectorEnabled) return;
    return preloadWhenIdle([
      AssetsPanel.preload,
      loadGeoModal,
      loadUpgradeModal
    ]);
  }, [isInspectorEnabled]);
  // Before the first paint: a phone must not flash both panels.
  useLayoutEffect(() => startPanelLayout(), []);
  const leftPanelVisible = useStore((state) => state.leftPanelVisible);
  const rightPanelVisible = useStore((state) => state.rightPanelVisible);
  const { isPedestalMode } = useNavMode();
  const dockClass = (base) =>
    isPedestalMode ? `${base} ${styles.pedestalMode}` : base;

  // TASK-011: anchor the compass dock just to the right of the bottom-centre
  // ActionBar, in BOTH plan view and pedestal/street view. The bar's width is
  // dynamic (conditional buttons), and in pedestal mode the dock stretches to
  // full width while its buttons stay centred — so we measure the inner
  // ActionBar element (the dock's first child), not the dock, and put the
  // compass a gap from its right edge. Measuring the inner toolbar makes the offset identical in both
  // modes, so the compass stays put when switching to street view.
  const actionBarDockRef = useRef(null);
  const compassDockRef = useRef(null);
  // TASK-025 v2 (R2-E): the context view control docks just to the RIGHT of the
  // compass (which is itself right of the centred ActionBar) and is BOTTOM-
  // ALIGNED with the compass (its bottom edge level with the compass bottom
  // edge — NOT vertically centred). Nothing sits right of the compass today, so
  // there is no collision. Positioned by the SAME place() effect and
  // ResizeObserver as the compass — no second observer (round-1 M4).
  const contextButtonDockRef = useRef(null);
  useEffect(() => {
    if (!isInspectorEnabled) return;
    const barDock = actionBarDockRef.current;
    const compassDock = compassDockRef.current;
    // The context dock only mounts with street-level nav on — the compass must
    // still be positioned without it.
    const contextDock = contextButtonDockRef.current;
    if (!barDock || !compassDock) return;
    const GAP = 12;
    const COMPASS_SIZE = 64; // .compass is 64x64 (Compass.module.scss)
    // The compass's visible dial BODY is smaller than its 64px container: a
    // circle of radius DIAL_R=22 centred in the box, so ~10px inset each side
    // (Compass.component.jsx). The context button is sized to that body (44px),
    // so we position it relative to the body edges — not the container — else it
    // both looks bigger and sits with an over-wide gap.
    const COMPASS_BODY = 44; // Compass DIAL_R x 2
    const COMPASS_BODY_INSET = (COMPASS_SIZE - COMPASS_BODY) / 2; // 10px
    const BAR_BOTTOM = 16; // all docks sit 16px off the viewport bottom
    const place = () => {
      const bar = barDock.firstElementChild || barDock;
      const barRight = bar.getBoundingClientRect().right;
      // What the open right panel leaves of the window.
      const freeRight =
        window.innerWidth -
        (rightPanelVisible && !matchesMedia(PHONE_QUERY) ? PANEL_WIDTH_PX : 0);
      // Beside the bar: the compass, then the context button a GAP from the
      // compass's body.
      let compassLeft = barRight + GAP;
      let contextLeft = compassLeft + COMPASS_SIZE - COMPASS_BODY_INSET + GAP;
      let compassBottom = BAR_BOTTOM + bar.offsetHeight / 2 - COMPASS_SIZE / 2;
      const right = contextDock
        ? contextLeft + COMPASS_BODY
        : compassLeft + COMPASS_SIZE;
      const isCompassRaised = right > freeRight;
      if (isCompassRaised) {
        // No room there (#2338): above the bar, at the free area's right edge,
        // with the context button on the compass's other side.
        compassLeft = freeRight - COMPASS_SIZE;
        contextLeft = compassLeft + COMPASS_BODY_INSET - GAP - COMPASS_BODY;
        compassBottom = BAR_BOTTOM + bar.offsetHeight + GAP / 2;
      }
      // The tutorial strip sits over whichever is on top.
      document.body.style.setProperty(
        '--tutorial-strip-bottom',
        isCompassRaised ? `${compassBottom + COMPASS_SIZE}px` : null
      );
      compassDock.style.left = `${compassLeft}px`;
      compassDock.style.bottom = `${compassBottom}px`;
      if (contextDock) {
        // Same size and bottom as the compass body: one vertical band.
        contextDock.style.left = `${contextLeft}px`;
        contextDock.style.bottom = `${compassBottom + COMPASS_BODY_INSET}px`;
      }
    };
    place();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (ro) ro.observe(barDock.firstElementChild || barDock);
    window.addEventListener('resize', place);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [isInspectorEnabled, isPedestalMode, leftPanelVisible, rightPanelVisible]);

  return (
    <div id="inspectorContainer">
      <UnofficialDeploymentBanner />
      {/* Editor or viewer, by whether the user can edit (#2196), and the
          team edit lock */}
      <EditAccess />
      <SceneSaver />
      <SaveStatusBanner />
      <Toolbar />
      {!isInspectorEnabled && <PlayModeControls />}
      {!isInspectorEnabled && <FlyModeControls />}
      {!isInspectorEnabled && <RaceFinishBanner />}
      {!isInspectorEnabled && <FocusHotspotPanel />}
      {!isInspectorEnabled && <BuildPalette />}
      {!isInspectorEnabled && <ShotTourBar />}
      {isInspectorEnabled && (
        <div
          className={classNames({
            [styles.leftOpen]: leftPanelVisible,
            [styles.rightOpen]: rightPanelVisible
          })}
        >
          <SceneGraph scene={scene} selectedEntity={state.entity} />
          <RightPanel entity={state.entity} />
          <div className={dockClass(`clickable ${styles.primaryToolbarDock}`)}>
            <PrimaryToolbar />
          </div>
          <div
            ref={actionBarDockRef}
            className={dockClass(`clickable ${styles.actionBarDock}`)}
          >
            <ActionBar selectedEntity={state.entity} />
          </div>
          <div
            ref={compassDockRef}
            className={dockClass(`clickable ${styles.compassDock}`)}
          >
            <Compass />
          </div>
          {isStreetLevelNav() && (
            <div
              ref={contextButtonDockRef}
              className={dockClass(`clickable ${styles.contextButtonDock}`)}
            >
              <ContextViewButton />
            </div>
          )}
          {isStreetLevelNav() && <RecoveryCue />}
          <OsmUpgradeChip />
          <PlanAlignPanel />
          <TutorialStrip />
        </div>
      )}
      {/* Where screentock puts every capture: snapshots, scene thumbnails and
          shot renders need it without the modal. */}
      <img id="screentock-destination" alt="" style={{ display: 'none' }} />
      <LoadOnOpen
        modal="screenshot"
        load={loadScreenshotModal}
        skeleton={ScreenshotSkeleton}
      />
      <LoadOnOpen modal={RENDER_MODAL} load={loadRenderModals} />
      <PdfPageModal />
      <ShareModal />
      <ExportModal />
      <SignInModal />
      <LoadOnOpen modal="invitation" load={loadInvitationModal} />
      <EditorUpgradeModal />
      <EditorBuyTokensModal />
      <EditorProjectPassModal />
      <EditorRedeemPassModal />
      <LoadOnOpen
        modal="scenes"
        load={loadScenesModal}
        skeleton={ScenesSkeleton}
      />
      <EditorSettingsModal />
      <NewModal />
      <LoadingSceneModal />
      <ExportingSceneModal />
      <ConfirmModal />
      <AssetDeepLinkModal />
      <AdminPages />
      <LoadOnOpen modal="geo" load={loadGeoModal} />
      <ModalTextures
        isOpen={state.isModalTexturesOpen}
        selectedTexture={state.selectedTexture}
        onClose={onModalTextureOnClose}
      />

      {isInspectorEnabled && (
        <div className="clickable">
          <SceneDropTarget />
          <StreetPhotosOverlay />
        </div>
      )}
    </div>
  );
}
