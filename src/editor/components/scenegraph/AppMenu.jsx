import { Menubar } from 'radix-ui';
import { FormattedMessage, useIntl } from 'react-intl';
import '../../style/AppMenu.scss';
import useStore from '@/store';
import { canCopyScene, sceneSaveMode } from '@/editor/lib/sceneAccess';
import { endPlay } from '@/editor/lib/copyScene';
import posthog from 'posthog-js';
import Events from '../../lib/Events.js';
import { uploadAndPlaceAsset } from '@/editor/lib/asset-upload/uploadAndPlaceAsset.js';
import { SCENE_FILE_ACCEPT } from '@/editor/lib/asset-upload/planFile.js';
import {
  faCheck,
  faChevronRight,
  faCircle,
  faLanguage
} from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { useState, useEffect } from 'react';
import {
  copySelectedEntity,
  cutSelectedEntity,
  pasteFromClipboard
} from '../../lib/clipboard.js';
import {
  cloneSelectedEntity,
  removeSelectedEntity
} from '../../lib/entity.jsx';
import { editShortcuts } from '../../lib/editShortcuts.js';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { isContainer } from '@/editor/lib/groups/groupModel.js';
import { SUPPORTED_LOCALES } from '@/editor/i18n/config';
import { changeLocale } from '@shared/i18n/changeLocale';
import {
  getNavScheme,
  applyNavScheme
} from '@/editor/lib/nav-experimental/flag';
import {
  cameraTiltDegrees,
  needleScreenAngle,
  COMPASS_TOPDOWN_TOLERANCE_DEGREES,
  COMPASS_NORTH_TOLERANCE_DEGREES
} from '@/editor/lib/nav-experimental/index.js';
import { captureNavDiscovery } from '@/editor/lib/navAnalytics.js';
import { useStatusBarStore } from '@/editor/lib/statusBar/statusBarStore.js';
import { statusMessages } from '../elements/StatusBar/messages.js';
import { useTutorialStore } from '@/editor/lib/tutorials/tutorialStore.js';
import { TUTORIAL_IDS } from '@/editor/lib/tutorials/definitions.js';
import {
  stripMessages,
  tutorialNames
} from '../elements/TutorialStrip/messages.js';
import { readContext } from '../elements/TutorialStrip/sceneState.js';
import { beginPlacement } from '@/editor/lib/groups/groupPlacement.js';

// Menu twin of the compass body: "Plan View" when the camera is not
// top-down, "Point North" once it is, disabled when both top-down and
// north-up (a click would be a no-op) — the same pose tests as the compass
// tooltip. Rendered as its own component so the pose is read fresh each
// time the View menu opens (Radix unmounts closed menu content).
const PlanViewMenuItem = ({ disabled = false }) => {
  const camera = AFRAME.INSPECTOR?.camera;
  const isTopDown =
    camera?.type === 'PerspectiveCamera' &&
    90 - cameraTiltDegrees(camera) <= COMPASS_TOPDOWN_TOLERANCE_DEGREES;
  const isNorthUp =
    isTopDown &&
    Math.abs(needleScreenAngle(camera)) <= COMPASS_NORTH_TOLERANCE_DEGREES;
  return (
    <Menubar.Item
      className="MenubarItem"
      disabled={disabled || isNorthUp}
      onClick={() => {
        captureNavDiscovery('orient_north');
        AFRAME.INSPECTOR.controls?.handleCompassBodyClick?.();
      }}
    >
      {isTopDown ? (
        <FormattedMessage {...commonMessages.pointNorth} />
      ) : (
        <FormattedMessage {...commonMessages.planView} />
      )}
    </Menubar.Item>
  );
};

/** Every tutorial, to start or start over; a tick marks the finished ones. */
const TutorialsMenu = () => {
  const completed = useTutorialStore((state) => state.completed);
  const start = useTutorialStore((state) => state.start);
  return (
    <Menubar.Sub>
      <Menubar.SubTrigger className="MenubarItem">
        <FormattedMessage {...stripMessages.menu} />
        <div className="RightSlot">
          <AwesomeIcon icon={faChevronRight} size={12} />
        </div>
      </Menubar.SubTrigger>
      <Menubar.Portal>
        <Menubar.SubContent className="MenubarContent">
          {TUTORIAL_IDS.map((id) => (
            <Menubar.Item
              key={id}
              className="MenubarItem"
              onSelect={() => start(id, 'help', readContext())}
            >
              <FormattedMessage {...tutorialNames[id]} />
              {completed.includes(id) && (
                <div className="RightSlot">
                  <AwesomeIcon icon={faCheck} size={12} />
                </div>
              )}
            </Menubar.Item>
          ))}
        </Menubar.SubContent>
      </Menubar.Portal>
    </Menubar.Sub>
  );
};

/**
 * `isViewer`: in the viewer's header (#2196).
 * Everything that edits, or acts on the editor's panels or selection, is gone.
 */
const AppMenu = ({ currentUser, isViewer = false }) => {
  // What the File menu offers follows what the user may do with the open
  // scene (#2196); re-render when any input of that changes.
  useStore((state) => state.sceneOrgId);
  useStore((state) => state.sceneVisibility);
  useStore((state) => state.sceneAllowRemix);
  useStore((state) => state.editLock.status);
  const saveMode = currentUser ? sceneSaveMode(currentUser) : 'new';
  const showSave =
    !isViewer && ['new', 'own', 'team', 'team-locked'].includes(saveMode);
  const canCopy = canCopyScene(currentUser);
  // Playing owns the camera (shots, driving).
  const isPlaying = useStore((state) => state.isPlaying);
  const intl = useIntl();
  const { visible: statusBarVisible, setVisible: setStatusBarVisible } =
    useStatusBarStore();
  const {
    setModal,
    isGridVisible,
    setIsGridVisible,
    leftPanelVisible,
    setLeftPanelVisible,
    rightPanelVisible,
    setRightPanelVisible,
    saveScene,
    setGeojsonImportData,
    openRightPanelTab,
    locale
  } = useStore();
  const [undoDisabled, setUndoDisabled] = useState(
    !AFRAME.INSPECTOR?.history || AFRAME.INSPECTOR.history.undos.length === 0
  );
  const [redoDisabled, setRedoDisabled] = useState(
    !AFRAME.INSPECTOR?.history || AFRAME.INSPECTOR.history.redos.length === 0
  );
  const [hasSelectedEntity, setHasSelectedEntity] = useState(
    !!AFRAME.INSPECTOR?.selectedEntity
  );
  // The fixed top-level layers (geospatial) cannot be copied or removed.
  const canEditSelection =
    hasSelectedEntity &&
    !!AFRAME.INSPECTOR.selectedEntity &&
    !isContainer(AFRAME.INSPECTOR.selectedEntity);

  useEffect(() => {
    // Mirror the action bar's undo/redo enabled state and track the current
    // selection so Edit menu items enable/disable correctly.
    const handleHistoryChanged = () => {
      setUndoDisabled(AFRAME.INSPECTOR.history.undos.length === 0);
      setRedoDisabled(AFRAME.INSPECTOR.history.redos.length === 0);
    };
    const handleEntitySelect = (entity) => {
      setHasSelectedEntity(!!entity);
    };

    Events.on('historychanged', handleHistoryChanged);
    Events.on('entityselect', handleEntitySelect);

    return () => {
      Events.off('historychanged', handleHistoryChanged);
      Events.off('entityselect', handleEntitySelect);
    };
  }, []);

  const newHandler = () => {
    posthog.capture('new_scene_clicked');
    // File > New is never "in a project": drop a target left by a team's
    // "New scene in …" whose New modal was closed without a template.
    useStore.getState().setNewSceneTarget(null);
    setModal('new');
  };

  const showAIChatPanel = () => {
    openRightPanelTab('console');
  };

  const importAssetFromPicker = () => {
    // With a group open, the import goes into the group open at the click.
    const ticket = beginPlacement();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = SCENE_FILE_ACCEPT;
    input.onchange = async (event) => {
      const file = event.target.files?.[0];
      if (file) {
        await uploadAndPlaceAsset(file, undefined, undefined, ticket);
      }
    };
    input.click();
  };

  // eslint-disable-next-line no-unused-vars
  const importGeoJSON = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.geojson,.json';
    input.multiple = false;

    input.onchange = (event) => {
      const file = event.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const geojsonData = JSON.parse(e.target.result);

            const createGeoJSONEntity = () => {
              try {
                // Validate GeoJSON structure
                if (
                  !geojsonData.features ||
                  !Array.isArray(geojsonData.features)
                ) {
                  throw new Error(
                    'Invalid GeoJSON: missing or invalid features array'
                  );
                }

                if (geojsonData.features.length === 0) {
                  throw new Error('GeoJSON file contains no features');
                }

                // Check for valid polygon features with proper coordinate validation
                const buildingFeatures = geojsonData.features.filter(
                  (feature) => {
                    // Accept any feature with properties (removed building tag requirement)
                    if (!feature.properties) {
                      return false;
                    }

                    if (
                      !feature.geometry ||
                      (feature.geometry.type !== 'Polygon' &&
                        feature.geometry.type !== 'MultiPolygon')
                    ) {
                      return false;
                    }

                    // Validate coordinates structure
                    if (
                      !feature.geometry.coordinates ||
                      !Array.isArray(feature.geometry.coordinates)
                    ) {
                      return false;
                    }

                    // For Polygon: coordinates should be array of arrays (rings)
                    // For MultiPolygon: coordinates should be array of arrays of arrays
                    try {
                      if (feature.geometry.type === 'Polygon') {
                        const rings = feature.geometry.coordinates;
                        if (!Array.isArray(rings) || rings.length === 0) {
                          return false;
                        }

                        // Check each ring has at least 4 coordinates (closed polygon)
                        for (const ring of rings) {
                          if (!Array.isArray(ring) || ring.length < 4) {
                            return false;
                          }
                          // Check each coordinate is [lon, lat] pair
                          for (const coord of ring) {
                            if (
                              !Array.isArray(coord) ||
                              coord.length < 2 ||
                              typeof coord[0] !== 'number' ||
                              typeof coord[1] !== 'number'
                            ) {
                              return false;
                            }
                          }
                        }
                      } else if (feature.geometry.type === 'MultiPolygon') {
                        const polygons = feature.geometry.coordinates;
                        if (!Array.isArray(polygons) || polygons.length === 0) {
                          return false;
                        }

                        for (const polygon of polygons) {
                          if (!Array.isArray(polygon) || polygon.length === 0) {
                            return false;
                          }

                          for (const ring of polygon) {
                            if (!Array.isArray(ring) || ring.length < 4) {
                              return false;
                            }
                            for (const coord of ring) {
                              if (
                                !Array.isArray(coord) ||
                                coord.length < 2 ||
                                typeof coord[0] !== 'number' ||
                                typeof coord[1] !== 'number'
                              ) {
                                return false;
                              }
                            }
                          }
                        }
                      }
                      return true;
                    } catch (e) {
                      console.warn(
                        'Invalid geometry in feature:',
                        feature.id || 'unnamed',
                        e
                      );
                      return false;
                    }
                  }
                );

                if (buildingFeatures.length === 0) {
                  throw new Error(
                    'No valid polygon features found in GeoJSON. Features should have properties, valid Polygon/MultiPolygon geometry, and proper coordinate arrays.'
                  );
                }

                console.log(
                  `Found ${buildingFeatures.length} valid polygon features out of ${geojsonData.features.length} total features`
                );

                // Create or update the geojson entity
                let osmEntity = document.querySelector('[geojson]');
                if (!osmEntity) {
                  // Create new entity if it doesn't exist
                  osmEntity = document.createElement('a-entity');
                  osmEntity.setAttribute('id', 'imported-geojson');
                  osmEntity.setAttribute(
                    'data-layer-name',
                    'Imported GeoJSON Buildings'
                  );
                  // Rotate -90 degrees on Y axis to align with 3DStreet coordinate system (X+ north)
                  osmEntity.setAttribute('rotation', '0 -90 0');
                  // Add to user layers (street-container) instead of reference layers
                  document
                    .querySelector('#street-container')
                    .appendChild(osmEntity);
                }

                // Create cleaned GeoJSON with only valid building features
                const cleanedGeoJSON = {
                  ...geojsonData,
                  features: buildingFeatures
                };

                // Check GeoJSON data size and warn if large
                const geoJsonString = JSON.stringify(cleanedGeoJSON);
                const sizeKB = new Blob([geoJsonString]).size / 1024;
                console.log(
                  `[GeoJSON Import] Data size: ${Math.round(sizeKB)}KB`
                );

                if (sizeKB > 100) {
                  STREET.notify.warningMessage(
                    intl.formatMessage(
                      {
                        id: 'appMenu.geojson.largeFileWarning',
                        defaultMessage:
                          'GeoJSON file is {sizeKB}KB. Large files may affect performance.'
                      },
                      { sizeKB: Math.round(sizeKB) }
                    )
                  );
                }

                // Set the geojson component with the imported data directly
                // Setting lat/lon to 0,0 triggers automatic center calculation
                console.log(
                  '[GeoJSON Import] Setting geojson component with direct data'
                );
                console.log(
                  '[GeoJSON Import] Entity rotation set to Y:-90° for X+ north alignment'
                );
                osmEntity.setAttribute('geojson', {
                  data: geoJsonString,
                  lat: 0,
                  lon: 0
                });

                // Get the center coordinates from the GeoJSON component after it loads
                // The component calculates center when lat/lon are 0,0
                setTimeout(async () => {
                  console.log(
                    '[GeoJSON Import] Checking for calculated center coordinates...'
                  );
                  const geoJsonComponent = osmEntity.components.geojson;

                  if (geoJsonComponent) {
                    console.log('[GeoJSON Import] Component data:', {
                      lat: geoJsonComponent.data.lat,
                      lon: geoJsonComponent.data.lon
                    });

                    if (
                      geoJsonComponent.data.lat !== 0 &&
                      geoJsonComponent.data.lon !== 0
                    ) {
                      console.log(
                        '[GeoJSON Import] Center coordinates found, opening Geo Modal...'
                      );

                      // Store the coordinates for the Geo Modal to use
                      setGeojsonImportData({
                        lat: geoJsonComponent.data.lat,
                        lon: geoJsonComponent.data.lon,
                        source: 'geojson-import'
                      });

                      // Open the Geo Modal with pre-filled coordinates
                      setModal('geo');
                    } else {
                      console.log(
                        '[GeoJSON Import] No center coordinates calculated yet (still 0,0)'
                      );
                    }
                  } else {
                    console.warn(
                      '[GeoJSON Import] GeoJSON component not found on entity'
                    );
                  }
                }, 100); // Small delay to ensure GeoJSON component has initialized

                STREET.notify.successMessage(
                  intl.formatMessage(
                    {
                      id: 'appMenu.geojson.importSuccess',
                      defaultMessage:
                        'GeoJSON file imported successfully. Found {count} polygon features.'
                    },
                    { count: buildingFeatures.length }
                  )
                );
                posthog.capture('geojson_imported', {
                  scene_id: STREET.utils.getCurrentSceneId(),
                  file_name: file.name,
                  feature_count: geojsonData.features.length,
                  building_count: buildingFeatures.length
                });
              } catch (componentError) {
                console.error('Error creating GeoJSON entity:', componentError);
                STREET.notify.errorMessage(
                  intl.formatMessage(
                    {
                      id: 'appMenu.geojson.loadError',
                      defaultMessage: 'Error loading GeoJSON: {message}'
                    },
                    { message: componentError.message }
                  )
                );
              }
            };

            createGeoJSONEntity();
          } catch (error) {
            console.error('Error parsing GeoJSON file:', error);
            STREET.notify.errorMessage(
              intl.formatMessage({
                id: 'appMenu.geojson.parseError',
                defaultMessage:
                  'Error parsing GeoJSON file. Please ensure it is valid JSON.'
              })
            );
          }
        };
        reader.readAsText(file);
      }
    };

    input.click();
  };

  return (
    <Menubar.Root className="MenubarRoot">
      <Menubar.Menu>
        <Menubar.Trigger className="MenubarTrigger">
          <FormattedMessage id="appMenu.file" defaultMessage="File" />
        </Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content
            className="MenubarContent"
            align="start"
            sideOffset={5}
            alignOffset={-3}
          >
            <Menubar.Item className="MenubarItem" onClick={newHandler}>
              <FormattedMessage id="appMenu.file.new" defaultMessage="New..." />
            </Menubar.Item>
            <Menubar.Item
              className="MenubarItem"
              onClick={() => setModal('scenes')}
            >
              <FormattedMessage
                id="appMenu.file.open"
                defaultMessage="Open..."
              />
            </Menubar.Item>
            <Menubar.Separator className="MenubarSeparator" />
            {/* Nothing to save or copy on a scene the user may only view
                (#2196): no Save, Save As or Export, rather than ones that
                fail. Save on someone else's scene was a no-op: Save As. */}
            {showSave && (
              <Menubar.Item
                className="MenubarItem"
                disabled={!STREET.utils.getCurrentSceneId()}
                onClick={() => {
                  if (!currentUser) {
                    useStore.getState().openSignInToSave();
                    return;
                  }
                  saveScene(false);
                }}
              >
                <FormattedMessage
                  id="appMenu.file.save"
                  defaultMessage="Save"
                />
              </Menubar.Item>
            )}
            {canCopy && (
              <Menubar.Item
                className="MenubarItem"
                onClick={() => {
                  endPlay();
                  if (!currentUser) {
                    useStore.getState().openSignInToSave();
                    return;
                  }
                  saveScene(true, true);
                }}
              >
                <FormattedMessage
                  id="appMenu.file.saveAs"
                  defaultMessage="Save As..."
                />
              </Menubar.Item>
            )}
            {(showSave || canCopy) && (
              <Menubar.Separator className="MenubarSeparator" />
            )}
            <Menubar.Item
              className="MenubarItem"
              onClick={() => setModal('share')}
            >
              <FormattedMessage
                id="appMenu.file.share"
                defaultMessage="Share..."
              />
            </Menubar.Item>
            <Menubar.Separator className="MenubarSeparator" />
            {!isViewer && (
              <Menubar.Item
                className="MenubarItem"
                onClick={() => importAssetFromPicker()}
              >
                <FormattedMessage
                  id="appMenu.file.import"
                  defaultMessage="Import..."
                />
              </Menubar.Item>
            )}
            {canCopy && (
              <Menubar.Item
                className="MenubarItem"
                onClick={() => {
                  endPlay();
                  setModal('export');
                }}
              >
                <FormattedMessage
                  id="appMenu.file.export"
                  defaultMessage="Export..."
                />
              </Menubar.Item>
            )}
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>

      {!isViewer && (
        <Menubar.Menu>
          <Menubar.Trigger className="MenubarTrigger">
            <FormattedMessage id="appMenu.edit" defaultMessage="Edit" />
          </Menubar.Trigger>
          <Menubar.Portal>
            <Menubar.Content
              className="MenubarContent"
              align="start"
              sideOffset={5}
              alignOffset={-3}
            >
              <Menubar.Item
                className="MenubarItem"
                disabled={undoDisabled}
                onClick={() => {
                  AFRAME.INSPECTOR.undo();
                  posthog.capture('undo_clicked');
                }}
              >
                <FormattedMessage id="undoRedo.undo" defaultMessage="Undo" />
                <div className="RightSlot">{editShortcuts.undo}</div>
              </Menubar.Item>
              <Menubar.Item
                className="MenubarItem"
                disabled={redoDisabled}
                onClick={() => {
                  AFRAME.INSPECTOR.redo();
                  posthog.capture('redo_clicked');
                }}
              >
                <FormattedMessage id="undoRedo.redo" defaultMessage="Redo" />
                <div className="RightSlot">{editShortcuts.redo}</div>
              </Menubar.Item>
              <Menubar.Separator className="MenubarSeparator" />
              <Menubar.Item
                className="MenubarItem"
                disabled={!canEditSelection}
                onClick={() => {
                  cutSelectedEntity();
                  posthog.capture('cut_clicked');
                }}
              >
                <FormattedMessage {...commonMessages.cut} />
                <div className="RightSlot">{editShortcuts.cut}</div>
              </Menubar.Item>
              <Menubar.Item
                className="MenubarItem"
                disabled={!canEditSelection}
                onClick={() => {
                  copySelectedEntity();
                  posthog.capture('copy_clicked');
                }}
              >
                <FormattedMessage {...commonMessages.copy} />
                <div className="RightSlot">{editShortcuts.copy}</div>
              </Menubar.Item>
              <Menubar.Item
                className="MenubarItem"
                onClick={() => {
                  pasteFromClipboard();
                  posthog.capture('paste_clicked');
                }}
              >
                <FormattedMessage {...commonMessages.paste} />
                <div className="RightSlot">{editShortcuts.paste}</div>
              </Menubar.Item>
              <Menubar.Separator className="MenubarSeparator" />
              <Menubar.Item
                className="MenubarItem"
                disabled={!canEditSelection}
                onClick={() => {
                  cloneSelectedEntity();
                  posthog.capture('duplicate_clicked');
                }}
              >
                <FormattedMessage {...commonMessages.duplicate} />
                <div className="RightSlot">{editShortcuts.duplicate}</div>
              </Menubar.Item>
              <Menubar.Item
                className="MenubarItem"
                disabled={!canEditSelection}
                onClick={() => {
                  // No confirm prompt: like Cut, the removal is undoable.
                  removeSelectedEntity(true);
                  posthog.capture('delete_clicked');
                }}
              >
                <FormattedMessage {...commonMessages.delete} />
                <div className="RightSlot">{editShortcuts.delete}</div>
              </Menubar.Item>
              <Menubar.Separator className="MenubarSeparator" />
              <Menubar.Item
                className="MenubarItem"
                disabled={!hasSelectedEntity}
                onClick={() => {
                  AFRAME.INSPECTOR.selectEntity(null);
                  posthog.capture('deselect_clicked');
                }}
              >
                <FormattedMessage
                  id="appMenu.edit.deselect"
                  defaultMessage="Deselect"
                />
                <div className="RightSlot">{editShortcuts.deselect}</div>
              </Menubar.Item>
            </Menubar.Content>
          </Menubar.Portal>
        </Menubar.Menu>
      )}

      <Menubar.Menu>
        <Menubar.Trigger className="MenubarTrigger">
          <FormattedMessage id="appMenu.view" defaultMessage="View" />
        </Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content
            className="MenubarContent"
            align="start"
            sideOffset={5}
            alignOffset={-3}
          >
            {!isViewer && (
              <>
                <Menubar.CheckboxItem
                  className="MenubarCheckboxItem"
                  checked={isGridVisible}
                  onCheckedChange={setIsGridVisible}
                >
                  <Menubar.ItemIndicator className="MenubarItemIndicator">
                    <AwesomeIcon icon={faCheck} size={14} />
                  </Menubar.ItemIndicator>
                  <FormattedMessage
                    id="appMenu.view.showGrid"
                    defaultMessage="Show Grid"
                  />
                  <div className="RightSlot">G</div>
                </Menubar.CheckboxItem>
                <Menubar.CheckboxItem
                  className="MenubarCheckboxItem"
                  checked={leftPanelVisible}
                  onCheckedChange={setLeftPanelVisible}
                >
                  <Menubar.ItemIndicator className="MenubarItemIndicator">
                    <AwesomeIcon icon={faCheck} size={14} />
                  </Menubar.ItemIndicator>
                  <FormattedMessage
                    id="appMenu.view.showLeftPanel"
                    defaultMessage="Show Left Panel"
                  />
                  <div className="RightSlot">[</div>
                </Menubar.CheckboxItem>
                <Menubar.CheckboxItem
                  className="MenubarCheckboxItem"
                  checked={rightPanelVisible}
                  onCheckedChange={setRightPanelVisible}
                >
                  <Menubar.ItemIndicator className="MenubarItemIndicator">
                    <AwesomeIcon icon={faCheck} size={14} />
                  </Menubar.ItemIndicator>
                  <FormattedMessage
                    id="appMenu.view.showRightPanel"
                    defaultMessage="Show Right Panel"
                  />
                  <div className="RightSlot">]</div>
                </Menubar.CheckboxItem>
                <Menubar.CheckboxItem
                  className="MenubarCheckboxItem"
                  checked={statusBarVisible}
                  onCheckedChange={setStatusBarVisible}
                >
                  <Menubar.ItemIndicator className="MenubarItemIndicator">
                    <AwesomeIcon icon={faCheck} size={14} />
                  </Menubar.ItemIndicator>
                  <FormattedMessage {...statusMessages.showStatusBar} />
                </Menubar.CheckboxItem>
                <Menubar.Separator className="MenubarSeparator" />
              </>
            )}
            <Menubar.Sub>
              <Menubar.SubTrigger className="MenubarItem">
                <FormattedMessage
                  id="appMenu.view.navigationControls"
                  defaultMessage="Navigation Controls"
                />
                <div className="RightSlot">
                  <AwesomeIcon icon={faChevronRight} size={12} />
                </div>
              </Menubar.SubTrigger>
              <Menubar.Portal>
                <Menubar.SubContent className="MenubarContent">
                  <Menubar.RadioGroup
                    value={getNavScheme()}
                    onValueChange={(scheme) => {
                      // Re-selecting the active scheme is a no-op (a reload
                      // would otherwise drop unsaved local-only work).
                      if (scheme === getNavScheme()) return;
                      posthog.capture(
                        'nav_scheme_changed',
                        { scheme },
                        { transport: 'sendBeacon' }
                      );
                      // Nav flags are read at load time, so this persists
                      // the choice and reloads the page (see flag.js).
                      applyNavScheme(scheme);
                    }}
                  >
                    <Menubar.RadioItem
                      className="MenubarRadioItem"
                      value="standard"
                    >
                      <Menubar.ItemIndicator className="MenubarItemIndicator">
                        <AwesomeIcon icon={faCircle} size={8} />
                      </Menubar.ItemIndicator>
                      <FormattedMessage
                        id="appMenu.view.navigationControls.standard"
                        defaultMessage="Standard"
                      />
                    </Menubar.RadioItem>
                    <Menubar.RadioItem
                      className="MenubarRadioItem"
                      value="experimental"
                    >
                      <Menubar.ItemIndicator className="MenubarItemIndicator">
                        <AwesomeIcon icon={faCircle} size={8} />
                      </Menubar.ItemIndicator>
                      <FormattedMessage
                        id="appMenu.view.navigationControls.experimental"
                        defaultMessage="Experimental"
                      />
                    </Menubar.RadioItem>
                  </Menubar.RadioGroup>
                </Menubar.SubContent>
              </Menubar.Portal>
            </Menubar.Sub>
            {!isViewer && (
              <Menubar.Item
                className="MenubarItem"
                disabled={!hasSelectedEntity}
                onClick={() => {
                  const selectedEntity = AFRAME.INSPECTOR.selectedEntity;
                  if (selectedEntity) {
                    Events.emit('objectfocus', selectedEntity.object3D);
                  }
                  posthog.capture('zoom_to_selection_clicked');
                }}
              >
                <FormattedMessage
                  id="appMenu.view.focusOnSelection"
                  defaultMessage="Focus on Selection"
                />
                <div className="RightSlot">{editShortcuts.focus}</div>
              </Menubar.Item>
            )}
            <Menubar.Item
              className="MenubarItem"
              disabled={isPlaying}
              onClick={() => AFRAME.INSPECTOR.controls.flyToDefaultView()}
            >
              <FormattedMessage {...commonMessages.resetCameraView} />
            </Menubar.Item>
            <PlanViewMenuItem disabled={isPlaying} />
            <Menubar.Separator className="MenubarSeparator" />
            <Menubar.Item
              className="MenubarItem"
              onClick={() => setModal('screenshot')}
            >
              <FormattedMessage
                id="appMenu.view.snapshotRender"
                defaultMessage="Capture & Render..."
              />
            </Menubar.Item>
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>

      <Menubar.Menu>
        <Menubar.Trigger className="MenubarTrigger">
          <FormattedMessage id="appMenu.help" defaultMessage="Help" />
        </Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content
            className="MenubarContent"
            align="start"
            sideOffset={5}
            alignOffset={-3}
          >
            {/* Also in the profile menu; both go through changeLocale, so
                they stay in step. */}
            <Menubar.Sub>
              <Menubar.SubTrigger className="MenubarItem">
                <span
                  style={{
                    display: 'inline-flex',
                    gap: 8,
                    alignItems: 'center'
                  }}
                >
                  <AwesomeIcon icon={faLanguage} size={14} />
                  <FormattedMessage
                    id="appMenu.help.language"
                    defaultMessage="Language"
                  />
                </span>
                <div className="RightSlot">
                  <AwesomeIcon icon={faChevronRight} size={12} />
                </div>
              </Menubar.SubTrigger>
              <Menubar.Portal>
                <Menubar.SubContent className="MenubarContent">
                  <Menubar.RadioGroup
                    value={locale}
                    onValueChange={(code) =>
                      changeLocale(code, { uid: currentUser?.uid })
                    }
                  >
                    {SUPPORTED_LOCALES.map(({ code, label }) => (
                      <Menubar.RadioItem
                        key={code}
                        className="MenubarRadioItem"
                        value={code}
                      >
                        <Menubar.ItemIndicator className="MenubarItemIndicator">
                          <AwesomeIcon icon={faCircle} size={8} />
                        </Menubar.ItemIndicator>
                        {/* Language names are shown as endonyms (in their own
                          language), so they are intentionally not translated. */}
                        {label}
                      </Menubar.RadioItem>
                    ))}
                  </Menubar.RadioGroup>
                </Menubar.SubContent>
              </Menubar.Portal>
            </Menubar.Sub>
            <Menubar.Separator className="MenubarSeparator" />
            {!isViewer && <TutorialsMenu />}
            <Menubar.Item
              className="MenubarItem"
              onClick={() =>
                window.open('https://www.3dstreet.org/docs/', '_blank')
              }
            >
              <FormattedMessage {...commonMessages.documentation} />
            </Menubar.Item>
            <Menubar.Separator className="MenubarSeparator" />
            <Menubar.Item
              className="MenubarItem"
              onClick={() =>
                window.open(
                  'https://www.3dstreet.org/docs/3dstreet-editor/keyboard-shortcuts',
                  '_blank'
                )
              }
            >
              <FormattedMessage {...commonMessages.keyboardShortcuts} />
            </Menubar.Item>
            <Menubar.Item
              className="MenubarItem"
              onClick={() =>
                window.open(
                  'https://www.3dstreet.org/docs/3dstreet-editor/mouse-and-touch-controls',
                  '_blank'
                )
              }
            >
              <FormattedMessage
                id="appMenu.help.mouseTouchControls"
                defaultMessage="Mouse and Touch Controls"
              />
            </Menubar.Item>
            {!isViewer && (
              <>
                <Menubar.Separator className="MenubarSeparator" />
                <Menubar.Item className="MenubarItem" onClick={showAIChatPanel}>
                  <FormattedMessage
                    id="appMenu.help.aiSceneAssistant"
                    defaultMessage="AI Scene Assistant"
                  />
                </Menubar.Item>
              </>
            )}
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>
    </Menubar.Root>
  );
};

export default AppMenu;
