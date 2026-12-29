import { readStory } from './tested/story-model.js';
import { create } from 'zustand';
import { devtools, subscribeWithSelector } from 'zustand/middleware';
import posthog from 'posthog-js';
import Events from './editor/lib/Events';
import canvasRecorder from './editor/lib/CanvasRecorder';
import { auth } from '@shared/services/firebase';
import { saveUserProfile } from '@shared/utils/username';
import { resolveInitialLocale, persistLocale } from './editor/i18n/config';
import { EMPTY_ASSET_LOAD_SUMMARY } from './asset-load-tracker';
import { isProjectPassHash, isRedeemHash } from './tested/project-pass-link.js';
import {
  loadShapeToolSettings,
  normaliseShapeToolSettings,
  persistShapeToolSettings
} from './editor/lib/shapeToolPrefs.js';
import { isInviteHash, getInviteId } from './tested/org-invite-link.js';
import { parseSettingsHash } from './tested/settings-hash.js';

const firstModal = () => {
  const hash = window.location.hash;
  // A path-form scene URL (/scenes/UUID, #1970) is a deep link like the old
  // hash form: the scene is loading, so no intro modal.
  const isSceneDeepLink = window.location.pathname.startsWith('/scenes/');
  // `#project-pass`, `#redeem` (#1922) and `#invite=` (#1267) are matched as
  // exact routes first, so they can never be shadowed by (or shadow) the
  // substring checks below.
  return isProjectPassHash(hash)
    ? 'project-pass'
    : isRedeemHash(hash)
      ? 'redeem-pass'
      : // An organization invitation link (#1267).
        isInviteHash(hash)
        ? 'invitation'
        : hash.includes('payment')
          ? 'payment'
          : // Settings (#/modal/settings/..., or the old #/modal/profile).
            parseSettingsHash(hash)
            ? 'settings'
            : !hash.length && !isSceneDeepLink
              ? 'new'
              : null;
};

const useStore = create(
  subscribeWithSelector(
    devtools(
      (set) => ({
        // Recording state. The Recording UI was removed in panels-v2
        // (PR #1566); these stubs and the canvasRecorder import stay so
        // we can restore the feature soon without re-wiring the store.
        isRecording: false,
        setIsRecording: (newIsRecording) =>
          set({ isRecording: newIsRecording }),
        checkRecordingStatus: () => {
          const recordingStatus = canvasRecorder.isCurrentlyRecording();
          const currentState = useStore.getState().isRecording;
          if (currentState !== recordingStatus) {
            set({ isRecording: recordingStatus });
          }
          return recordingStatus;
        },
        startRecordingCheck: () => {
          // First check immediately
          useStore.getState().checkRecordingStatus();

          // Then set up an interval
          const intervalId = setInterval(() => {
            useStore.getState().checkRecordingStatus();
          }, 1000);

          // Store the interval ID for cleanup
          set({ recordingCheckIntervalId: intervalId });
        },
        stopRecordingCheck: () => {
          const { recordingCheckIntervalId } = useStore.getState();
          if (recordingCheckIntervalId) {
            clearInterval(recordingCheckIntervalId);
            set({ recordingCheckIntervalId: null });
          }
        },
        recordingCheckIntervalId: null,

        sceneId: null, // not used anywhere yet, we still use the metadata component
        setSceneId: (newSceneId) => set({ sceneId: newSceneId }),
        isSavingScene: false,
        isAutoSave: false,
        saveScene: (newDoSaveAs, newDoPromptTitle, { autoSave = false } = {}) =>
          set({
            isSavingScene: true,
            doSaveAs: newDoSaveAs,
            doPromptTitle: newDoPromptTitle,
            isAutoSave: !!autoSave
          }),
        // First save of a scene the user just started (a template, or a
        // Streetmix/StreetPlan link). Signed out it does nothing, so nobody
        // meets the sign-in window before touching their street; Save and
        // Share ask for it, and any other sign-in saves the scene too
        // (SignInModal). On a page load Firebase may still be restoring
        // the session, so wait before calling someone signed out.
        newSceneUnsaved: false,
        saveNewScene: async () => {
          const { saveScene } = useStore.getState();
          if (auth.currentUser) {
            saveScene(true);
            return;
          }
          const startedOn = STREET.utils.getCurrentSceneId();
          await auth.authStateReady();
          if (!auth.currentUser) {
            set({ newSceneUnsaved: true });
            return;
          }
          // Let React's auth context, which the Save button reads, catch up.
          await new Promise((resolve) => setTimeout(resolve, 100));
          if (STREET.utils.getCurrentSceneId() !== startedOn) return;
          saveScene(true);
        },
        postSaveScene: () =>
          set({ isSavingScene: false, doSaveAs: false, isAutoSave: false }),
        // The open scene's last save failed: { saveAs, tooLarge, layers }
        // (SaveStatusBanner, and the warning before leaving the page).
        saveFailure: null,
        setSaveFailure: (saveFailure) => set({ saveFailure }),
        // The open scene nears the size limit: { bytes, layers, dismissed }.
        sceneSizeWarning: null,
        setSceneSizeWarning: (warning) =>
          set((state) => ({
            sceneSizeWarning: warning && {
              ...warning,
              dismissed: state.sceneSizeWarning?.dismissed || false
            }
          })),
        dismissSceneSizeWarning: () =>
          set((state) => ({
            sceneSizeWarning: state.sceneSizeWarning && {
              ...state.sceneSizeWarning,
              dismissed: true
            }
          })),
        clearSaveStatus: () =>
          set({ saveFailure: null, sceneSizeWarning: null }),
        // A personal scene moving into a team (Share): until the move
        // returns the editor still thinks it's personal, and a save landing
        // after the server moved it would be refused. Saves wait it out.
        isMovingScene: false,
        setMovingScene: (isMovingScene) => set({ isMovingScene }),
        doSaveAs: false,
        // Scene loading state
        isLoadingScene: false,
        loadingSceneProgress: 0,
        loadingSceneMessage: 'Loading scene...',
        loadingSceneError: null,
        startLoadingScene: (message) =>
          set({
            isLoadingScene: true,
            loadingSceneProgress: 0,
            loadingSceneMessage: message || 'Loading scene...',
            loadingSceneError: null
          }),
        updateLoadingProgress: (progress, message) =>
          set((state) => ({
            loadingSceneProgress: Math.min(progress, 100),
            ...(message && { loadingSceneMessage: message })
          })),
        finishLoadingScene: () =>
          set({
            isLoadingScene: false,
            loadingSceneProgress: 100,
            loadingSceneMessage: '',
            loadingSceneError: null
          }),
        errorLoadingScene: (errorMessage) =>
          set({
            loadingSceneError: errorMessage,
            loadingSceneMessage: 'Error loading scene'
          }),
        // Non-blocking scene asset load summary (#2009), mirrored from the
        // asset-load-status system's tracker (src/asset-load-tracker.js).
        // Counts deterministic loads (GLBs, textures) and streaming activity
        // (splats, tiles); it never gates the UI — LoadingSceneModal above is
        // the only blocking scene-load surface.
        assetLoadSummary: EMPTY_ASSET_LOAD_SUMMARY,
        setAssetLoadSummary: (assetLoadSummary) => set({ assetLoadSummary }),
        // Blocking overlay shown while a GLB/glTF export is running (issue
        // #1797). Export work happens on the main thread and can take several
        // seconds on large scenes, so we surface a saving-style indicator.
        isExportingScene: false,
        exportingSceneMessage: '',
        startExportingScene: (message) =>
          set({
            isExportingScene: true,
            exportingSceneMessage: message || 'Exporting scene...'
          }),
        finishExportingScene: () =>
          set({ isExportingScene: false, exportingSceneMessage: '' }),
        sceneTitle: null,
        setSceneTitle: (newSceneTitle) => set({ sceneTitle: newSceneTitle }),
        // Set when sign-in is opened to save the scene (Save, Save As, Share):
        // SignInModal saves it once the user is signed in, and clears the
        // flag when it closes. Any other sign-in saves only a scene started
        // while signed out (newSceneUnsaved).
        saveAfterSignIn: false,
        openSignInToSave: () => set({ saveAfterSignIn: true, modal: 'signin' }),
        // Sign-in opened to set a location: the modal says geo tokens come
        // with an account, and returns to the location picker if it was open.
        signInForGeo: false,
        openSignInForGeo: () =>
          set((state) => ({
            signInForGeo: true,
            modal: 'signin',
            previousModal: state.modal === 'geo' ? 'geo' : null
          })),
        // Visibility of the current cloud scene (#1267): 'public' | 'unlisted'
        // | 'private'. Set when a scene loads or saves; a new scene is public.
        sceneVisibility: 'public',
        setSceneVisibility: (sceneVisibility) =>
          set({ sceneVisibility: sceneVisibility || 'public' }),
        // Whether non-authors may open the scene in the editor to remix/copy
        // (#1267 P4 4.2): true by default; Pro authors and team managers can
        // turn it off via setSceneRemix.
        sceneAllowRemix: true,
        setSceneAllowRemix: (allowRemix) =>
          set({ sceneAllowRemix: allowRemix !== false }),
        // The team the current cloud scene belongs to (#1267 Phase 2,
        // docs/team-scenes.md): orgId null for a personal scene. Set with
        // the visibility when a scene loads or saves.
        sceneOrgId: null,
        sceneProjectId: null,
        // Loading or saving a scene also ends a pending "new scene in this
        // project" (newSceneTarget).
        // null (a personal scene) is allowed: a destructuring default only
        // covers undefined, so `({ orgId } = {})` would throw on null.
        // `lockExpectedFor`: the id of a scene this tab just created in the
        // team or moved there; see viewOnlyReason (sceneAccess.js).
        lockExpectedFor: null,
        setSceneTeam: (team) => {
          const {
            orgId = null,
            projectId = null,
            lockExpectedFor = null
          } = team || {};
          set({
            sceneOrgId: orgId || null,
            sceneProjectId: projectId || null,
            lockExpectedFor,
            newSceneTarget: null
          });
        },
        // The team scene's revision this tab has (#1267): set on load,
        // incremented by each in-place save. Taking the edit lock reloads
        // the scene first when Firestore's revision differs (editLock.js),
        // so a save never overwrites another member's changes.
        sceneRevision: 0,
        setSceneRevision: (sceneRevision) =>
          set({ sceneRevision: sceneRevision || 0 }),
        // Where the next new scene is saved: { orgId, projectId } of a team
        // project picked in the scenes modal, or null for a personal scene.
        newSceneTarget: null,
        setNewSceneTarget: (newSceneTarget) => set({ newSceneTarget }),
        // The team scene's edit lock as seen by this tab (editLock.js):
        // status 'none' | 'acquiring' | 'mine' | 'other', with the holder
        // when someone else edits.
        editLock: { status: 'none', holderName: null, holderUid: null },
        setEditLock: (editLock) =>
          set(
            ['mine', 'other'].includes(editLock.status)
              ? { editLock, lockExpectedFor: null }
              : { editLock }
          ),
        // Why the open scene can't be edited (viewOnlyReason in
        // sceneAccess.js), or null when it can (#2196). EditAccess keeps it
        // current; Inspector.execute refuses commands while it is set and the
        // editor is open (lib/viewOnly.js).
        viewOnly: null,
        setViewOnly: (viewOnly) => set({ viewOnly }),
        // The invitation the invitation modal shows (#1267): from the
        // #invite= link at startup, or picked in the profile.
        invitationId: getInviteId(window.location.hash) || null,
        openInvitation: (invitationId) =>
          set((state) => ({
            invitationId,
            modal: 'invitation',
            previousModal: state.modal
          })),
        // The Settings panel's section ({ id, orgId? }, src/shared/settings):
        // from a #/modal/settings/... link at startup, or opened in the app.
        settingsSection: parseSettingsHash(window.location.hash) || {
          id: 'account'
        },
        openSettings: (section = { id: 'account' }) =>
          set((state) => ({
            settingsSection: section,
            modal: 'settings',
            previousModal: state.modal === 'settings' ? null : state.modal
          })),
        setSettingsSection: (settingsSection) => set({ settingsSection }),
        // A team's section of Settings (#1267).
        openTeamModal: (orgId) =>
          useStore.getState().openSettings({ id: 'team', orgId }),
        // True while the URL's scene is private and couldn't be opened
        // (signed out, or not its author): the sign-in modal then says the
        // scene is private, and the loader retries with the new account.
        privateSceneBlocked: false,
        setPrivateSceneBlocked: (privateSceneBlocked) =>
          set({ privateSceneBlocked }),
        locationString: null,
        setLocationString: (newLocationString) =>
          set({ locationString: newLocationString }),
        // True once the loaded scene's start pose is owned by a Starting
        // View entity (present, or deliberately deleted); mirrors
        // memory.viewerStartMigrated for the save path.
        viewerStartMigrated: false,
        newScene: () =>
          set({
            sceneId: null,
            sceneTitle: null,
            sceneVisibility: 'public',
            sceneAllowRemix: true,
            sceneOrgId: null,
            sceneProjectId: null,
            authorId: null,
            lockExpectedFor: null,
            // Editable until the scene that replaces it says otherwise:
            // some loaders build it with commands.
            viewOnly: null,
            locationString: null,
            viewerStartMigrated: false
          }),
        // Mirrors of the scene's `metadata` component, which stays the one to read
        // (STREET.utils.getAuthorId / getCurrentSceneId); subscribe to these to
        // hear when it changes.
        authorId: null,
        setAuthorId: (newAuthorId) => set({ authorId: newAuthorId }),
        unitsPreference: localStorage.getItem('unitsPreference') || 'metric',
        setUnitsPreference: (newUnitsPreference) => {
          localStorage.setItem('unitsPreference', newUnitsPreference);
          set({ unitsPreference: newUnitsPreference });
        },
        // Per-device shape tool preferences (shapeToolPrefs.js). Several views
        // subscribe — the tool section, a selected shape's panel, the draw
        // tool — so the live value is here; the module persists it.
        shapeToolSettings: loadShapeToolSettings(),
        setShapeToolSetting: (key, value) => {
          const next = normaliseShapeToolSettings({
            ...useStore.getState().shapeToolSettings,
            [key]: value
          });
          persistShapeToolSettings(next);
          set({ shapeToolSettings: next });
        },
        // Whether the shape draw tool is currently active — drives the
        // right-panel instructions block.
        shapeDrawActive: false,
        setShapeDrawActive: (active) => set({ shapeDrawActive: active }),
        // Whether a single vertex of the selected shape is currently
        // sub-selected. Read by the global Delete/Backspace shortcut, which
        // must be a no-op while one is: Delete there means "remove the active
        // vertex", and the vertex tool intercepts the key itself. This flag is
        // the fail-safe for that interception missing.
        //
        // It tracks the ACTIVE VERTEX, not the handles being up, and that is
        // load-bearing: with no vertex sub-selected the shortcut is live, which
        // is what keeps a selected shape deletable from the keyboard.
        shapeVertexSelected: false,
        setShapeVertexSelected: (selected) =>
          set({ shapeVertexSelected: selected }),
        // UI language for the localization experiment (#656). Auto-detected
        // from the browser on first load, then overridden by the user's stored
        // choice (persisted to localStorage via the View > Language menu).
        locale: resolveInitialLocale(),
        // User explicitly picked a language (View > Language). Persist locally,
        // track it, and — when signed in — save it to the user's Firestore
        // profile so the choice follows them across devices and the backend
        // can localize emails.
        setLocale: (newLocale) => {
          persistLocale(newLocale);
          posthog.capture('locale_changed', { locale: newLocale });
          posthog.register({ locale: newLocale });
          set({ locale: newLocale });
          const uid = auth.currentUser?.uid;
          if (uid) {
            saveUserProfile(uid, { locale: newLocale }).catch((error) =>
              console.error('Error saving locale to profile:', error)
            );
          }
        },
        // Apply a locale that came from elsewhere (e.g. the signed-in user's
        // stored profile preference) without writing it back to Firestore.
        hydrateLocale: (newLocale) => {
          if (newLocale === useStore.getState().locale) return;
          persistLocale(newLocale);
          posthog.register({ locale: newLocale });
          set({ locale: newLocale });
        },
        // Which source the left panel's Assets tab shows: the shared
        // 3DStreet catalog ('catalog') or the user's / team's own library
        // ('library'). Session only.
        assetsSource: 'catalog',
        setAssetsSource: (assetsSource) => set({ assetsSource }),
        // The library picked in the Assets tab, kept while the tab is closed:
        // { sceneOrgId, orgId } (orgId null = the user's own), or null when
        // nothing was picked. It holds for scenes of the same team only, so
        // opening a team scene still starts on that team's library.
        assetsLibraryPick: null,
        setAssetsLibraryPick: (assetsLibraryPick) => set({ assetsLibraryPick }),
        // The catalog category last shown (a LayersOptions value), kept
        // while the Assets tab is closed. null = the first.
        catalogCategory: null,
        setCatalogCategory: (catalogCategory) => set({ catalogCategory }),
        modal: firstModal(),
        previousModal: null,
        setModal: (newModal, rememberPrevious = false) => {
          const currentModal = useStore.getState().modal;
          if (rememberPrevious && currentModal) {
            set({ modal: newModal, previousModal: currentModal });
          } else {
            set({ modal: newModal });
          }
        },
        // The Share modal opened on its settings view (team, project, move):
        // from the save icon's hover card (#2248). ShareModal reads and
        // clears the flag as it opens.
        shareOpenSettings: false,
        openShareSettings: () =>
          set({ modal: 'share', shareOpenSettings: true }),
        returnToPreviousModal: () => {
          const { previousModal } = useStore.getState();
          if (previousModal) {
            set({ modal: previousModal, previousModal: null });
          } else {
            set({ modal: null });
          }
        },
        // Payload for the shared ConfirmModal (title/message/labels + the
        // onConfirm callback). Rendered whenever modal === 'confirm'; a themed
        // in-app replacement for window.confirm. See ConfirmModal.
        confirmProps: null,
        showConfirm: (props) => set({ modal: 'confirm', confirmProps: props }),
        // OSM click-to-upgrade candidate (#1930): set when an empty-space
        // viewport click lands near a streamed OSM street way in osm3d mode
        // ({ wayId, class, worldPoint, distance }); the OsmUpgradeChip
        // renders the "Generate Street" action for it (and osm-streets
        // highlights the stretch). Cleared on entity selection, generate,
        // or dismiss.
        osmWayCandidate: null,
        setOsmWayCandidate: (candidate) => set({ osmWayCandidate: candidate }),
        startCheckout: (postCheckout) => {
          // Snapshot the current modal so closing/completing the upgrade
          // flow lands the user back where they started (e.g. geo modal).
          // Note: a subsequent setModal('signin', true) will overwrite this,
          // which is intentional — the signin chain returns to upgrade, and
          // we accept losing the deeper return in that case rather than
          // building a multi-level stack.
          const currentModal = useStore.getState().modal;
          posthog.capture('modal_opened', {
            modal: 'payment',
            source: postCheckout
          });
          set({
            modal: 'payment',
            postCheckout,
            previousModal: currentModal
          });
        },
        postCheckout: null,
        // One-time gen-token pack purchase modal (#1374) — the paid-user
        // counterpart to startCheckout. Opened when a Pro/Max user hits a
        // token shortfall (e.g. capture & render); free users keep going
        // through startCheckout's upgrade paywall instead.
        buyTokensSource: null,
        startBuyTokens: (source) => {
          const currentModal = useStore.getState().modal;
          // Idempotent: a 4x render can reject several jobs in parallel —
          // only the first opens the modal (a re-run would also clobber
          // previousModal with 'buy-tokens' itself).
          if (currentModal === 'buy-tokens') return;
          posthog.capture('modal_opened', {
            modal: 'buy-tokens',
            source
          });
          // Same return-target snapshot as startCheckout, with one exception:
          // when routed here FROM the payment modal (an already-paid user hit
          // a token paywall — see EditorUpgradeModal.onAlreadyPro), keep the
          // previousModal the paywall already snapshotted (e.g. screenshot)
          // instead of returning the user to the payment modal, which would
          // just bounce them back here.
          if (currentModal === 'payment') {
            set({ modal: 'buy-tokens', buyTokensSource: source });
          } else {
            set({
              modal: 'buy-tokens',
              buyTokensSource: source,
              previousModal: currentModal
            });
          }
        },
        // In-memory session flag — true after the watermark paywall has been
        // shown once this page load. Resets on reload. Throttles the
        // download-time upsell so non-Pro users only see it once per sitting.
        watermarkUpsellShown: false,
        setWatermarkUpsellShown: (value) =>
          set({ watermarkUpsellShown: value }),
        // Optional callback set by the trigger site before opening the paywall.
        // Invoked by the modal's secondary CTA (e.g. "Continue free with
        // watermark") so the user's original action — like the watermarked
        // download — runs after a soft decline. Cleared on any modal exit.
        pendingPostCheckoutAction: null,
        setPendingPostCheckoutAction: (fn) =>
          set({ pendingPostCheckoutAction: fn }),
        // GeoJSON import data for pre-filling the Geo Modal
        geojsonImportData: null,
        setGeojsonImportData: (data) => set({ geojsonImportData: data }),
        // True while the geo modal was auto-opened by the street-geo
        // activation gate (scene located but never activated). Lets the
        // modal distinguish "user dismissed the activation offer" from a
        // normal close so it can surface the recovery path. Cleared on
        // activation success and on dismiss.
        geoModalFromActivationGate: false,
        setGeoModalFromActivationGate: (value) =>
          set({ geoModalFromActivationGate: value }),
        // When the location picker last set the scene's location, until the
        // Geospatial panel's location card has marked it as new; else null.
        geoLocationSetAt: null,
        // Closes the picker onto that panel, whatever it was opened from.
        geoLocationApplied: () =>
          set({
            modal: null,
            previousModal: null,
            rightPanelVisible: true,
            rightPanelTab: 'properties',
            geoLocationSetAt: Date.now()
          }),
        clearGeoLocationSet: () => set({ geoLocationSetAt: null }),
        // The Base map row is selected: Geospatial (#reference-layers) is the
        // selected entity, and its panel shows only the base map. Any other
        // selection clears it (Inspector.selectEntity).
        baseMapSelected: false,
        selectBaseMap: () => {
          AFRAME.INSPECTOR.selectEntity(
            document.getElementById('reference-layers')
          );
          set({ baseMapSelected: true });
        },
        // The scene's story (#2230, docs/shots.md): its shots, ending and play
        // settings, mirrored from the scene by aframe-components/story-store.js.
        // Never set directly; edits go through lib/shots/shotActions.js.
        story: readStory('').story,
        // False while the story still comes from an old scene's Starting View.
        storyConverted: false,
        // The shots being played, mirrored from the shot-player system.
        // Never set directly.
        shotTour: null,
        // The selected row of the Story tab: a shot's id or
        // null. Set it with selectStoryRow (lib/shots/shotActions.js).
        activeShotId: null,
        // Shot id → picture, drawn while the Story tab is open.
        shotImages: {},
        shotLocationsVisible: false,
        setShotLocationsVisible: (shotLocationsVisible) =>
          set({ shotLocationsVisible }),
        // Street photos (lib/geo/streetPhotoMarkers.js): the photo looked
        // through, the one under the pointer as { photo, x, y }, and how
        // strongly (percent) the first is drawn over the view.
        streetPhoto: null,
        hoveredStreetPhoto: null,
        streetPhotoOverlay: 100,
        // The photos a step ahead and behind, while looking from a photo.
        streetPhotoSteps: null,
        isGridVisible: true,
        setIsGridVisible: (newIsGridVisible) => {
          Events.emit('gridvisibilitychanged', newIsGridVisible);
          set({ isGridVisible: newIsGridVisible });
        },
        // Each side panel shows and hides on its own (SidePanelToggle).
        leftPanelVisible: true,
        setLeftPanelVisible: (leftPanelVisible) => set({ leftPanelVisible }),
        toggleLeftPanelVisible: () =>
          set((state) => ({ leftPanelVisible: !state.leftPanelVisible })),
        rightPanelVisible: true,
        setRightPanelVisible: (rightPanelVisible) => set({ rightPanelVisible }),
        toggleRightPanelVisible: () =>
          set((state) => ({ rightPanelVisible: !state.rightPanelVisible })),
        // Both at once: hides whatever is showing, else shows both.
        togglePanelsVisible: () =>
          set((state) => {
            const visible = !state.leftPanelVisible && !state.rightPanelVisible;
            return { leftPanelVisible: visible, rightPanelVisible: visible };
          }),
        // 'scene' | 'story' | 'assets'
        leftPanelTab: 'scene',
        setLeftPanelTab: (leftPanelTab) => set({ leftPanelTab }),
        rightPanelTab: 'properties',
        setRightPanelTab: (newTab) => set({ rightPanelTab: newTab }),
        // For an action whose point is to show the tab: opens the panel too.
        openRightPanelTab: (rightPanelTab) =>
          set({ rightPanelTab, rightPanelVisible: true }),
        // Play lifecycle state, mirrored from the play-mode A-Frame
        // system so React can render off it. Never set these directly —
        // call sceneEl.systems['play-mode'].start()/stop()/togglePause().
        isPlaying: false,
        isPlayPaused: false,
        // Where the current play session was entered from, stamped by
        // play-mode.start(): 'editor' (Start/P from an editing session)
        // or 'viewer' (viewer Start button, View-entry autoplay). Read
        // by stopPlaying() to pick Stop's destination. null while idle.
        playEntryOrigin: null,
        // Entry-aware Stop (#1824 Q1): every user-facing stop affordance
        // (viewer Stop button, Escape, gamepad Back) routes through here.
        // Entered Play from the editor → Stop returns to the editor;
        // a visitor (viewer origin) → Stop returns to View-idle.
        stopPlaying: () => {
          const playMode =
            document.querySelector('a-scene')?.systems?.['play-mode'];
          if (useStore.getState().playEntryOrigin === 'editor') {
            // setIsInspectorEnabled(true) stops play as part of opening
            // the editor, so this is one transition, not two.
            useStore.getState().setIsInspectorEnabled(true);
          } else {
            playMode?.stop();
          }
        },
        // Transient outcome shown by the viewer top bar's sim pill.
        //   null      – normal running state
        //   'finish'  – race-target was crossed (blue, pinned at finish time)
        //   'crash'   – a recent chassis collision (red, auto-clears)
        playOutcome: null,
        playOutcomeTimeMs: 0,
        // Race-finish detail consumed by the end-of-race banner.
        // playFinish: null | { finalMs, simMs, collisions, previousBestMs,
        //   isNewBest, deltaMs, courseKey, finishedAt }
        playFinish: null,
        // Enter viewer presentation. The camera needs no handoff: view
        // and edit share the editor camera and its controls (#1848), so
        // the viewer starts exactly where the editor was looking — and a
        // scene arriving in the viewer flies to its saved start view via
        // the same newScene camera animation the editor uses.
        enterViewerMode: () => {
          useStore.getState().setIsInspectorEnabled(false);
        },
        // Focus hotspot currently opened in the viewer, mirrored from the
        // focus-hotspot A-Frame system so React can render the info panel.
        // null | { entityId, title, description }. Never set directly —
        // the system writes it from focusHotspot()/clearFocus().
        focusedHotspot: null,
        setFocusedHotspot: (info) => set({ focusedHotspot: info }),
        // Visitor Build (build-area, docs/visitor-build.md): true while a
        // play session in the viewer has a buildable area, mirrored from the
        // build-area A-Frame system so the palette dock renders and the
        // viewport re-enables selection + the gizmo for visitor objects.
        // Never set directly.
        buildSessionActive: false,
        setBuildSessionActive: (active) => set({ buildSessionActive: active }),
        // Visitor-placed objects currently in the scene (dock counter).
        buildPlacedCount: 0,
        setBuildPlacedCount: (count) => set({ buildPlacedCount: count }),
        // A `#deflate-3dstreet-json:` scene link failed to decode
        // (set-loader-from-hash). Set by the loader, which has no intl;
        // Main shows the localized toast and clears it.
        sceneLinkError: false,
        setSceneLinkError: (sceneLinkError) => set({ sceneLinkError }),
        // ?embed=true: the viewer with minimal chrome for an <iframe> on a
        // third-party page (no app switcher, byline or Edit action).
        isEmbed: false,
        setIsEmbed: (isEmbed) => set({ isEmbed }),
        isInspectorEnabled: true,
        setIsInspectorEnabled: (newIsInspectorEnabled) => {
          if (newIsInspectorEnabled) {
            // Opening the inspector exits play mode (regardless of how
            // the open was triggered — Edit button, Escape,
            // programmatic). Subscribers tear down their own state via
            // the play-mode-stop scene event.
            document.querySelector('a-scene')?.systems?.['play-mode']?.stop();
            posthog.capture('inspector_opened');
            AFRAME.INSPECTOR.open();

            // Make sure to stop recording when returning to editor mode
            if (canvasRecorder.isCurrentlyRecording()) {
              console.log('Stopping recording due to returning to editor mode');
              canvasRecorder.stopRecording();
            }
          } else {
            posthog.capture('inspector_closed');
            AFRAME.INSPECTOR.close();
          }
          set({ isInspectorEnabled: newIsInspectorEnabled });
        }
      }),
      { name: 'MyZustandStore' }
    )
  )
);

// Add beforeunload warning for unsaved changes
window.addEventListener('beforeunload', (event) => {
  // Check if scene is unsaved using the same logic as the Save button
  const sceneId = STREET.utils.getCurrentSceneId();
  const authorId = STREET.utils.getAuthorId();
  const currentUser = auth.currentUser;

  // Scene is unsaved if:
  // 1. No scene ID (new unsaved scene)
  // 2. Edits don't reach it: someone else's scene, or a team scene this tab
  //    doesn't hold the edit lock of (#1267)
  // 3. The last save failed
  const { sceneOrgId, editLock, saveFailure } = useStore.getState();
  const savesInPlace = sceneOrgId
    ? editLock.status === 'mine'
    : !currentUser || currentUser.uid === authorId;
  const isUnsaved = !sceneId || !savesInPlace || !!saveFailure;

  // Only show warning if there are actual changes (undo button would be enabled) AND is unsaved
  const hasChanges = AFRAME.INSPECTOR?.history?.undos?.length > 0;

  if (isUnsaved && hasChanges) {
    const message = 'You have unsaved changes. Are you sure you want to leave?';
    event.preventDefault();
    event.returnValue = message;
    return message;
  }
});

export default useStore;
