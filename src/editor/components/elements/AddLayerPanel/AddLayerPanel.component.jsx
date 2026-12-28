/**
 * The 3DStreet catalog (formerly the bottom Add Layer panel), now shown in
 * the left panel's Assets tab when its source switch is on 3DStreet
 * (AssetsPanel.jsx), plus the scene's drop target.
 *
 * - AddLayerCatalog: category chips and catalog cards. Click places at the
 *   preview arrow, drag places at the drop point.
 * - SceneDropTarget: always mounted (Main.jsx). Owns the drop overlay used
 *   by catalog card drags and the window-wide file / asset-card drop that
 *   uploads and places, so dropping on the scene works whichever left tab
 *   is open.
 */
import { useEffect, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { createPortal } from 'react-dom';
import { useAuthContext } from '../../../contexts/index.js';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import styles from './AddLayerPanel.module.scss';
import CardPlaceholder from '../../../../../ui_assets/card-placeholder.svg';
import LockedCard from '../../../../../ui_assets/locked-card.svg';
import posthog from 'posthog-js';
import pickPointOnGroundPlane from '../../../lib/pick-point-on-ground-plane';
import { placementKindOfMixin } from '../../../lib/placementSurface.js';
import {
  uploadAndPlaceAsset,
  placeCloudAsset
} from '@/editor/lib/asset-upload/uploadAndPlaceAsset.js';
import { isAcceptedSceneFile } from '@/editor/lib/asset-upload/planFile.js';
import {
  customLayersData,
  shapeLayersData,
  streetLayersData
} from './layersData.js';
import { LayersOptions } from './LayersOptions.js';
import {
  localizeCard,
  localizeTabLabel,
  splitTabLabel
} from './addLayerMessages.js';
import Events from '../../../lib/Events.js';
import useStore from '@/store.js';
import { getGroupedMixinOptions } from '../../../lib/mixinUtils';
import { ManagedStreetIcon } from '@shared/icons';
import { getEmptyDragImage } from '@shared/utils/dragImage.js';
import {
  beginPlacement,
  executePlacedCreate,
  innermostOpenGroup,
  viewCenterPoint
} from '@/editor/lib/groups/groupPlacement.js';

const ASSET_CARD_MIME = 'application/x-3dstreet-asset';

// What a catalog card places, which decides the surfaces it can rest on.
const cardKind = (mixinId, layerOption) =>
  layerOption === 'Streets and Intersections'
    ? 'street'
    : placementKindOfMixin(mixinId);

// The kind of the catalog card being dragged: a dragover cannot read the
// drag's data, and the arrow must show where the drop will land.
let draggedCardKind;

// get array with objects data (cardsData) from mixinGroups of selectedOption
const getSelectedMixinCards = (groupedMixins, selectedOption) => {
  if (!selectedOption) return [];
  const selectedOptionData = LayersOptions.find(
    (option) => option.value === selectedOption
  );
  const selectedMixinGroupNames = selectedOptionData.mixinGroups;

  // there are no mixin groups
  if (!selectedMixinGroupNames) return [];

  // filter selected mixin groups from all mixin groups (groupedMixins)
  const cardsData = groupedMixins
    .filter((group) => selectedMixinGroupNames.includes(group.label))
    .flatMap((mixinGroup) => mixinGroup.options);

  return cardsData;
};

/*
    get the ancestor element in which the added elements will be placed, inside the .custom-group
    in this order:
    - ancestor with class segment-parent-...,
    - elements .street-parent/.buildings-parent,
    - or if the element is a child of a-scene
  */
const getAncestorEl = (element) => {
  // A selection that has left the DOM (or the scene itself) has no parentEl.
  if (!element.parentEl) return undefined;
  if (element.className.includes('segment-parent')) {
    // a flag indicating that the preview entity is inside one of the segments (segment-parent-0, ...)
    const inSegment = true;
    return [element, inSegment];
  } else if (
    // if there is no segment-parent for element then let Ancestor will be .buildings-parent or .street-parent
    element.classList.contains('street-parent') ||
    element.classList.contains('buildings-parent') ||
    // if we are not in the #street-container and this is the scene child element
    element.parentEl.isScene
  ) {
    const inSegment = false;
    return [element, inSegment];
  } else if (element.parentEl) {
    return getAncestorEl(element.parentEl);
  }
};

const getSegmentElevationPosY = (ancestorEl) => {
  if (ancestorEl.hasAttribute('data-elevation-posY')) {
    return ancestorEl.getAttribute('data-elevation-posY');
  } else return 0; // default value
};

const createEntityOnPosition = (mixinId, position, mixinName) => {
  const previewEntity = document.getElementById('previewEntity');
  if (previewEntity) {
    previewEntity.remove();
  }
  executePlacedCreate({
    // English name for scene-JSON/analytics consistency (mixin id is the canonical key); user can rename freely.
    'data-layer-name': mixinName,
    mixin: mixinId,
    components: {
      position: position
    }
  });
};

const createEntity = (mixinId, mixinName) => {
  // With a group open, the item goes into it where the preview shows,
  // whatever is selected: no street-prop holder, and never the group origin.
  const ticket = beginPlacement();
  const previewPosition = ticket ? getPreviewPosition(cardKind(mixinId)) : null;
  const previewEntity = document.getElementById('previewEntity');
  if (previewEntity) {
    previewEntity.remove();
  }
  const newEntityObject = {
    // English name for scene-JSON/analytics consistency (mixin id is the canonical key); user can rename freely.
    'data-layer-name': mixinName,
    mixin: mixinId,
    components: {}
  };

  const selectedElement = ticket ? null : AFRAME.INSPECTOR.selectedEntity;
  const [ancestorEl, inSegment] = (selectedElement &&
    getAncestorEl(selectedElement)) || [undefined, false];

  // avoid adding new element inside the direct ancestor of a-scene: #environment, #reference, ...
  if (ancestorEl && !ancestorEl.parentEl.isScene) {
    // append element as a child of the entity with .custom-group class.
    let customGroupEl = ancestorEl.querySelector('.custom-group');
    let customGroupCreated = false;
    if (!customGroupEl) {
      customGroupEl = document.createElement('a-entity');
      // .custom-group entity is a child of segment or .street-parent/.buildings-parent elements
      ancestorEl.appendChild(customGroupEl);
      customGroupEl.classList.add('custom-group');
      customGroupCreated = true;
    }
    newEntityObject.parentEl = customGroupEl;

    if (inSegment) {
      // get elevation position Y from attribute of segment element
      const segmentElevationPosY = getSegmentElevationPosY(ancestorEl);
      // set position y by elevation level of segment
      if (customGroupCreated) {
        customGroupEl.setAttribute('position', {
          x: 0,
          y: segmentElevationPosY,
          z: 0
        });
        newEntityObject.components.position = { x: 0, y: 0, z: 0 };
      } else {
        newEntityObject.components.position = {
          x: 0,
          y: segmentElevationPosY,
          z: 0
        };
      }
    } else {
      // if we are creating element not inside segment-parent
      const pos = new THREE.Vector3();
      selectedElement.object3D.getWorldPosition(pos);
      if (customGroupCreated) {
        customGroupEl.object3D.parent.worldToLocal(pos);
      } else {
        customGroupEl.object3D.worldToLocal(pos);
      }
      newEntityObject.components.position = { x: pos.x, y: pos.y, z: pos.z };
    }
  } else {
    const position =
      previewPosition ??
      pickPointOnGroundPlane({
        normalizedX: 0,
        normalizedY: -0.1,
        camera: AFRAME.INSPECTOR.camera,
        kind: cardKind(mixinId)
      });
    newEntityObject.components.position = position;
  }
  executePlacedCreate(newEntityObject, { ticket });
};

// Creates the yellow arrow + pulsating ring placement cursor as a child of
// the shared `#previewEntity`. Idempotent — the cursor is only appended once
// per previewEntity. Used by the AddLayer card hover *and* the file/asset
// drag-and-drop flows so they share the same visual language.
const ensureDropCursor = () => {
  let previewEntity = document.getElementById('previewEntity');
  if (!previewEntity) {
    previewEntity = document.createElement('a-entity');
    previewEntity.setAttribute('id', 'previewEntity');
    // The previewed model is not a surface to place on.
    previewEntity.setAttribute('data-ignore-raycaster', '');
    AFRAME.scenes[0].appendChild(previewEntity);
  }
  if (!previewEntity.querySelector('#drop-cursor')) {
    const dropCursorEntity = document.createElement('a-entity');
    dropCursorEntity.classList.add('hideFromSceneGraph');
    dropCursorEntity.innerHTML = `
      <a-ring class="hideFromSceneGraph" id="drop-cursor" rotation="-90 0 0" radius-inner="0.2" radius-outer="0.3">
        <a-ring class="hideFromSceneGraph" color="yellow" radius-inner="0.4" radius-outer="0.5"
          animation="property: scale; from: 1 1 1; to: 2 2 2; loop: true; dir: alternate"></a-ring>
        <a-ring class="hideFromSceneGraph" color="yellow" radius-inner="0.6" radius-outer="0.7"
          animation="property: scale; from: 1 1 1; to: 3 3 3; loop: true; dir: alternate"></a-ring>
        <a-entity class="hideFromSceneGraph" rotation="90 0 0">
          <a-cylinder class="hideFromSceneGraph" color="yellow" position="0 5.25 0" radius="0.05" height="2.5"></a-cylinder>
          <a-cone class="hideFromSceneGraph" color="yellow" position="0 4 0" radius-top="0.5" radius-bottom="0" height="1"></a-cone>
      </a-ring>`;
    previewEntity.appendChild(dropCursorEntity);
  }
  return previewEntity;
};

const removeDropCursor = () => {
  const previewEntity = document.getElementById('previewEntity');
  if (previewEntity) previewEntity.remove();
};

const cardMouseEnter = (mixinId, kind) => {
  const previewEntity = ensureDropCursor();

  if (mixinId) {
    previewEntity.setAttribute('mixin', mixinId);

    // With a group open the item goes into the group, not beside the
    // selection (see createEntity).
    const selectedElement = innermostOpenGroup()
      ? null
      : AFRAME.INSPECTOR.selectedEntity;
    const [ancestorEl, inSegment] = (selectedElement &&
      getAncestorEl(selectedElement)) || [undefined, false];

    // avoid adding new element inside the direct ancestor of a-scene: #environment, #reference, ...
    if (ancestorEl && !ancestorEl.parentEl.isScene) {
      if (inSegment) {
        // get elevation position Y from attribute of segment element
        const segmentElevationPosY = getSegmentElevationPosY(ancestorEl);
        // set position y by elevation level of segment
        ancestorEl.object3D.getWorldPosition(previewEntity.object3D.position);
        previewEntity.object3D.position.y += segmentElevationPosY;
      } else {
        // if we are creating element not inside segment-parent
        selectedElement.object3D.getWorldPosition(
          previewEntity.object3D.position
        );
      }
      return;
    }
  }

  const position = viewCenterPoint(AFRAME.INSPECTOR.camera, kind);
  previewEntity.setAttribute('position', position);
};

// World position of the hover preview arrow, or the same ground point the
// arrow is placed at when it isn't showing (e.g. a keyboard or touch click).
const getPreviewPosition = (kind) => {
  const previewEntity = document.getElementById('previewEntity');
  if (previewEntity) return previewEntity.object3D.position.clone();
  return viewCenterPoint(AFRAME.INSPECTOR.camera, kind);
};

const cardMouseLeave = (mixinId) => {
  // Note that this is not called when dragging, that's what we want.
  const previewEntity = document.getElementById('previewEntity');
  if (previewEntity) {
    previewEntity.remove();
  }
};

// Categories shown with one of our icons: no emoji says "street" without
// saying "highway". The rest have an emoji in their label.
const CATEGORY_ICONS = {
  'Streets and Intersections': ManagedStreetIcon
};

const DROP_OVERLAY_ID = 'add-layer-drop-overlay';

// The static card lists by category; mixin categories are built from the
// catalog (getSelectedMixinCards). Card ids repeat across lists, so a drag
// carries its category with the id.
const staticCardsFor = (option) => {
  switch (option) {
    case 'Custom Layers':
      return customLayersData;
    case 'Shapes':
      return shapeLayersData;
    case 'Streets and Intersections':
      return streetLayersData;
    default:
      return null;
  }
};

// The translucent ground plane and the DOM overlay that catches a catalog
// card's drop over the viewport.
function fadeInDropPlane() {
  let planeEl = document.getElementById('dropPlane');
  if (!planeEl) {
    planeEl = document.createElement('a-plane');
    planeEl.setAttribute('id', 'dropPlane');
    planeEl.setAttribute('position', '0 0.001 0');
    planeEl.setAttribute('rotation', '-90 0 0');
    planeEl.setAttribute('width', '200');
    planeEl.setAttribute('height', '200');
    planeEl.setAttribute('material', 'color: #1faaf2; opacity: 0.5');
    planeEl.setAttribute('data-ignore-raycaster', '');
    AFRAME.scenes[0].appendChild(planeEl);
  }
  planeEl.setAttribute('visible', 'true');
  const overlay = document.getElementById(DROP_OVERLAY_ID);
  if (overlay) {
    overlay.style.display = 'block';
    overlay.style.opacity = '0';
  }
}

function fadeOutDropPlane() {
  const planeEl = document.getElementById('dropPlane');
  if (planeEl) {
    planeEl.setAttribute('visible', 'false');
  }
  const overlay = document.getElementById(DROP_OVERLAY_ID);
  if (overlay) {
    overlay.style.display = 'none';
    overlay.style.opacity = '0';
  }
}

const SceneDropTarget = () => {
  const intl = useIntl();

  // Window-wide file and asset-card drops: upload + place, or place an
  // existing cloud asset.
  useEffect(() => {
    const handleGlobalDragOver = (e) => {
      const types = e.dataTransfer?.types || [];
      const isFile = types.includes('Files');
      const isAssetCard = types.includes(ASSET_CARD_MIME);
      if (!isFile && !isAssetCard) return;

      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      fadeInDropPlane();

      // Track the placement point with the same yellow-arrow + pulsating-ring
      // cursor the catalog uses on card hover.
      const previewEntity = ensureDropCursor();
      const position = pickPointOnGroundPlane({
        x: e.clientX,
        y: e.clientY,
        canvas: AFRAME.scenes[0].canvas,
        camera: AFRAME.INSPECTOR.camera
      });
      if (position) previewEntity.object3D.position.copy(position);
    };

    const handleGlobalDrop = (e) => {
      // Asset-card drop from the gallery panel: place the existing cloud
      // asset at the picked point (no upload). This MUST be checked before the
      // file-drop branch below: when a mesh/splat card carries a thumbnail it
      // renders an <img>, and browsers synthesize that thumbnail into
      // dataTransfer.files on drop. Checking files first would misread the
      // model/splat drop as an image upload (the thumbnail), so the presence of
      // our explicit asset-card MIME payload always wins.
      const assetPayload = e.dataTransfer?.getData?.(ASSET_CARD_MIME);
      if (assetPayload) {
        e.preventDefault();
        e.stopPropagation();
        try {
          const asset = JSON.parse(assetPayload);
          const position = pickPointOnGroundPlane({
            x: e.clientX,
            y: e.clientY,
            canvas: AFRAME.scenes[0].canvas,
            camera: AFRAME.INSPECTOR.camera
          });
          placeCloudAsset(asset, position);
        } catch (err) {
          console.warn('[AddLayerPanel] bad asset drag payload', err);
        }
        fadeOutDropPlane();
        removeDropCursor();
        return;
      }

      // File drop: upload + place.
      if (
        e.dataTransfer &&
        e.dataTransfer.files &&
        e.dataTransfer.files.length > 0
      ) {
        e.preventDefault();
        e.stopPropagation();

        const file = e.dataTransfer.files[0];
        if (isAcceptedSceneFile(file)) {
          const position = pickPointOnGroundPlane({
            x: e.clientX,
            y: e.clientY,
            canvas: AFRAME.scenes[0].canvas,
            camera: AFRAME.INSPECTOR.camera
          });
          // Reveal the Assets panel so the user sees the upload begin and its
          // progress, matching the Add Layer Panel upload cards.
          Events.emit('openassetspanel');
          uploadAndPlaceAsset(file, position);
          if (e.dataTransfer.files.length > 1) {
            STREET.notify.warningMessage(
              intl.formatMessage({
                id: 'addLayer.onlyFirstFileAdded',
                defaultMessage:
                  'Only the first file was added. Drop one file at a time.'
              })
            );
          }
        } else {
          STREET.notify.errorMessage(
            intl.formatMessage(
              {
                id: 'addLayer.unsupportedFileType',
                defaultMessage:
                  'Unsupported file type: {fileName}. Supported formats: GLB, GLTF, JPG, PNG, WebP, AVIF, PDF, PLY, SPLAT, SPZ.'
              },
              { fileName: file.name || 'file' }
            )
          );
        }

        fadeOutDropPlane();
        removeDropCursor();
        return;
      }
    };

    const handleGlobalDragLeave = (e) => {
      // Only hide if leaving the window
      if (e.target === document.body || e.relatedTarget === null) {
        fadeOutDropPlane();
        removeDropCursor();
      }
    };

    // Add listeners to document body
    document.body.addEventListener('dragover', handleGlobalDragOver);
    document.body.addEventListener('drop', handleGlobalDrop);
    document.body.addEventListener('dragleave', handleGlobalDragLeave);

    return () => {
      // Cleanup
      document.body.removeEventListener('dragover', handleGlobalDragOver);
      document.body.removeEventListener('drop', handleGlobalDrop);
      document.body.removeEventListener('dragleave', handleGlobalDragLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onItemDragOver = (e) => {
    if (e.preventDefault) e.preventDefault(); // Necessary. Allows us to drop.
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move'; // See the section on the DataTransfer object.
    }

    // With a group open, always show where the drop will place the item.
    const previewEntity = innermostOpenGroup()
      ? ensureDropCursor()
      : document.getElementById('previewEntity');
    if (previewEntity) {
      previewEntity.setAttribute('visible', true); // we need to set it to true because it's set to false in cardMouseLeave
      const position = pickPointOnGroundPlane({
        x: e.clientX,
        y: e.clientY,
        canvas: AFRAME.scenes[0].canvas,
        camera: AFRAME.INSPECTOR.camera,
        kind: draggedCardKind
      });
      previewEntity.object3D.position.copy(position);
    }

    return false;
  };

  const onItemDrop = (e) => {
    // Skip this handler if files are being dropped - let the global handler deal with it
    if (
      e.dataTransfer &&
      e.dataTransfer.files &&
      e.dataTransfer.files.length > 0
    ) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    fadeOutDropPlane();

    // get picking point
    const position = pickPointOnGroundPlane({
      x: e.clientX,
      y: e.clientY,
      canvas: AFRAME.scenes[0].canvas,
      camera: AFRAME.INSPECTOR.camera,
      kind: draggedCardKind
    });

    // get item data (catalog card drag and drop)
    if (e.dataTransfer) {
      const transferredData = e.dataTransfer.getData('application/json');
      if (transferredData) {
        const parsedData = JSON.parse(transferredData);
        if (parsedData.mixinId) {
          createEntityOnPosition(
            parsedData.mixinId,
            position,
            parsedData.mixinName
          );
        } else if (parsedData.layerCardId) {
          staticCardsFor(parsedData.layerOption)
            ?.find((card) => card.id === parsedData.layerCardId)
            ?.handlerFunction(position);
        }
      }
    }

    return false;
  };

  return createPortal(
    <div
      id={DROP_OVERLAY_ID}
      onDragOver={onItemDragOver}
      onDrop={onItemDrop}
      style={{
        display: 'none',
        position: 'absolute',
        inset: '0px',
        userSelect: 'none',
        pointerEvents: 'auto'
      }}
    ></div>,
    document.body
  );
};

const AddLayerCatalog = ({ footerAction = null }) => {
  const intl = useIntl();
  const t = useSharedMessages();
  const startCheckout = useStore((state) => state.startCheckout);
  // The open folder (a LayersOptions value), or null for the folder list.
  // Kept in the store: the Assets tab unmounts its content when another tab
  // opens, and the catalog should reopen where the user left it.
  const selectedOption = useStore((state) => state.catalogCategory);
  const setSelectedOption = useStore((state) => state.setCatalogCategory);
  // Built once per mount: the catalog's mixins grouped by category.
  const groupedMixins = useMemo(() => getGroupedMixinOptions(true), []);
  // Clear any hover preview cursor if the catalog unmounts before mouseleave
  // fires (e.g. a Custom upload card opens the file picker and switches the
  // Assets tab to the library).
  useEffect(() => () => removeDropCursor(), []);
  const { currentUser } = useAuthContext();
  const isProUser = currentUser && currentUser.isPro;

  const cardsOf = (option) =>
    staticCardsFor(option) ?? getSelectedMixinCards(groupedMixins, option);
  const selectedCards = useMemo(
    () => (selectedOption ? cardsOf(selectedOption) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupedMixins, selectedOption]
  );
  // One folder per category.
  const folders = useMemo(
    () =>
      LayersOptions.map((option) => ({
        option,
        count: cardsOf(option.value).length
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupedMixins]
  );
  const openFolder = LayersOptions.find((o) => o.value === selectedOption);
  const OpenFolderIcon = CATEGORY_ICONS[selectedOption];

  const handleSelect = (value) => {
    posthog.capture('select_layer_option', {
      layer_option: value
    });
    setSelectedOption(value);
  };

  const cardClick = (card) => {
    posthog.capture('add_layer', {
      layer: card.name,
      requiresPro: card.requiresPro,
      isProUser: isProUser
    });
    if (card.requiresPro && !isProUser) {
      startCheckout('addlayer');
    } else if (card.mixinId) {
      createEntity(card.mixinId, card.name);
    } else if (card.handlerFunction) {
      // Place the new layer where the hover preview arrow points, the same
      // spot a drag-and-drop would use, instead of the handler's origin
      // default (#2026).
      card.handlerFunction(
        getPreviewPosition(cardKind(card.mixinId, selectedOption))
      );
    }
  };

  return (
    <div className={styles.catalog}>
      {openFolder ? (
        <div className={styles.breadcrumb}>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => handleSelect(null)}
            aria-label={t('catalogBackToFolders')}
            title={t('catalogBackToFolders')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <nav aria-label={t('catalogBreadcrumb')}>
            <button
              type="button"
              className={styles.crumbLink}
              onClick={() => handleSelect(null)}
            >
              {t('assetSourceCatalog')}
            </button>
            <span className={styles.crumbSeparator} aria-hidden="true">
              /
            </span>
            <span className={styles.crumbCurrent} aria-current="page">
              {OpenFolderIcon && (
                <span className={styles.crumbIcon} aria-hidden="true">
                  <OpenFolderIcon />
                </span>
              )}
              {localizeTabLabel(intl, openFolder)}
            </span>
          </nav>
        </div>
      ) : null}

      {!openFolder && (
        <div className={styles.contentContainer}>
          <div className={styles.folders}>
            {folders.map(({ option, count }) => {
              const [emoji, name] = splitTabLabel(
                localizeTabLabel(intl, option)
              );
              const Icon = CATEGORY_ICONS[option.value];
              return (
                <button
                  type="button"
                  key={option.value}
                  className={styles.folder}
                  onClick={() => handleSelect(option.value)}
                >
                  <span className={styles.folderEmoji} aria-hidden="true">
                    {Icon ? <Icon /> : emoji}
                  </span>
                  <span className={styles.folderName}>{name}</span>
                  <span className={styles.folderCount}>
                    {count} {count === 1 ? t('itemSingular') : t('itemPlural')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {openFolder && (
        <div className={styles.contentContainer}>
          <div className={styles.cards}>
            {selectedCards.map((card) => {
              // Display text is localized; card.name (English) is still what we
              // pass to createEntity/analytics/drag so data-layer-name and event
              // props stay locale-independent.
              const localized = localizeCard(intl, card);
              const locked = card.requiresPro && !isProUser;
              return (
                // A div, not a <button>: Firefox doesn't start drags on buttons.
                <div
                  role="button"
                  tabIndex={0}
                  key={card.id}
                  className={styles.card}
                  onMouseEnter={() =>
                    cardMouseEnter(
                      card.mixinId,
                      cardKind(card.mixinId, selectedOption)
                    )
                  }
                  onMouseLeave={() => cardMouseLeave(card.mixinId)}
                  draggable={true}
                  onDragStart={(e) => {
                    const transferData = {
                      mixinName: card.name,
                      mixinId: card.mixinId,
                      layerCardId: card.handlerFunction ? card.id : undefined,
                      layerOption: card.handlerFunction
                        ? selectedOption
                        : undefined
                    };
                    e.stopPropagation();
                    if (locked) {
                      startCheckout('addlayer');
                      return;
                    }
                    draggedCardKind = cardKind(card.mixinId, selectedOption);
                    fadeInDropPlane();
                    if (e.dataTransfer) {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify(transferData)
                      );
                      // Set the empty image as the drag image (suppress the
                      // browser's default card ghost). Uses a DOM-attached
                      // transparent image so Safari honors it — see #1527.
                      e.dataTransfer.setDragImage(getEmptyDragImage(), 0, 0);
                    }
                    return false;
                  }}
                  onDragEnd={(e) => {
                    e.stopPropagation();
                    draggedCardKind = undefined;
                    fadeOutDropPlane();
                    return false;
                  }}
                  onClick={() => cardClick(card)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    if (!e.repeat) cardClick(card);
                  }}
                  title={localized.description}
                >
                  <div
                    className={styles.img}
                    style={{
                      backgroundImage: `url(${
                        locked ? LockedCard : card.img || CardPlaceholder
                      })`
                    }}
                  />
                  <div className={styles.body}>
                    {card.icon ? <img src={card.icon} alt="" /> : null}
                    <p className={styles.description}>{localized.name}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className={styles.footer}>
        <span>{t('assetSourceCatalogHint')}</span>
        {footerAction}
      </div>
    </div>
  );
};

export { AddLayerCatalog, SceneDropTarget };
