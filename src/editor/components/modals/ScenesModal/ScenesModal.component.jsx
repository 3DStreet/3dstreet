import { Suspense, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl, defineMessages } from 'react-intl';
import { useAuthContext } from '../../../contexts';
import { Button, Tabs } from '../../elements';
import { SceneCard } from '../../elements/SceneCard';
import { SceneCardsSkeleton, lazyOrReload } from '../LoadOnOpen';
import Modal from '@shared/components/Modal/Modal.jsx';
import styles from './ScenesModal.module.scss';
import { createElementsForScenesFromJSON } from '@/editor/lib/SceneUtils.js';
import { getCommunityScenes, getUserScenes } from '../../../api/scene';
import { Loader, Upload24Icon } from '@shared/icons';
import { signIn } from '../../../api';
import posthog from 'posthog-js';
import useStore from '../../../../store.js';
import { fileJSON } from '@/editor/lib/SceneUtils';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { scenePath } from '@/tested/scene-url-utils.js';
import { isTeamEditorRole } from '@/editor/lib/sceneAccess';
import {
  activeTeamIdOf,
  rememberScenesTab,
  startingScenesTab,
  teamTab
} from '@/editor/lib/scenesTab';
import { scrollToSelected } from '@shared/utils/scrollToSelected';

// A team's tab: its own chunk, loaded when a team tab opens (bundle budget).
const TeamScenesPanel = lazyOrReload(
  () =>
    import('./TeamScenesPanel.jsx').then((m) => ({
      default: m.TeamScenesPanel
    })),
  () => useStore.getState().setModal(null)
);
// Its own chunk, loaded on the first "Move to…" (bundle budget).
const MoveSceneDialog = lazyOrReload(
  () =>
    import('./MoveSceneDialog.jsx').then((m) => ({
      default: m.MoveSceneDialog
    })),
  () => useStore.getState().setModal(null)
);

const SCENES_PER_PAGE = 20;
// Static descriptors so formatjs can extract the tab labels (a dynamic
// `id={tab.labelId}` is invisible to the extractor).
const tabMessages = defineMessages({
  owner: { id: 'scenesModal.tabs.myScenes', defaultMessage: 'My Scenes' },
  community: {
    id: 'scenesModal.tabs.communityScenes',
    defaultMessage: 'Community Scenes'
  }
});
const tabs = [
  { messageKey: 'owner', value: 'owner' },
  { messageKey: 'community', value: 'community' }
];

const ScenesModal = ({ initialTab = 'owner', delay = undefined }) => {
  const intl = useIntl();
  const { currentUser } = useAuthContext();
  const [renderComponent, setRenderComponent] = useState(!delay);
  const [scenesData, setScenesData] = useState([]);
  const [scenesDataCommunity, setScenesDataCommunity] = useState([]);
  const [totalDisplayedUserScenes, setTotalDisplayedUserScenes] =
    useState(SCENES_PER_PAGE);
  const [totalDisplayedCommunityScenes, setTotalDisplayedCommunityScenes] =
    useState(SCENES_PER_PAGE);
  // True until the first fetch settles, so the empty list never shows first.
  const [isLoadingScenes, setIsLoadingScenes] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedTab, setSelectedTab] = useState(initialTab);
  // A scene of My scenes being moved into a team ("Move to…").
  const [movingScene, setMovingScene] = useState(null);

  const setModal = useStore((state) => state.setModal);
  const isOpen = useStore((state) => state.modal === 'scenes');
  useEffect(() => setMovingScene(null), [isOpen, selectedTab]);
  // The user's teams (#1267), each with its own tab.
  const teams = currentUser?.orgs || [];
  const activeTeamId = activeTeamIdOf(currentUser);
  const teamIds = teams.map((org) => org.orgId).join();
  // Opening it shows the tab picked last time, else the active team's scenes
  // (the team switcher, docs/settings.md), or My scenes under Personal.
  useEffect(() => {
    if (isOpen) setSelectedTab(startingScenesTab(currentUser));
  }, [isOpen, activeTeamId, teamIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // With many teams the tabs scroll: keep the selected one in view.
  const headerRef = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    scrollToSelected(
      headerRef.current?.firstElementChild,
      `[data-tutorial="tab-${selectedTab}"]`
    );
  }, [isOpen, selectedTab, teamIds, renderComponent]);
  const selectedTeam = selectedTab.startsWith('team:')
    ? teams.find((org) => teamTab(org.orgId) === selectedTab) || null
    : null;
  const handleSceneClick = (scene, event) => {
    posthog.capture('scene_opened', {
      scene_id: scene.id,
      scene_title: scene.title,
      selected_tab: selectedTab
    });
    let sceneData = scene.data();
    if (!sceneData || !sceneData.data) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'scenesModal.loadError',
          defaultMessage:
            'Error trying to load 3DStreet scene from cloud. Error: Scene data is undefined or invalid.'
        })
      );
      console.error('Scene data is undefined or invalid.');
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      // Store both data and memory (which contains snapshots) for new tab
      const fullData = {
        data: sceneData.data,
        memory: sceneData.memory,
        title: sceneData.title,
        author: sceneData.author
      };
      localStorage.setItem('sceneData', JSON.stringify(fullData));
      const newTabUrl = scenePath(scene.id);
      const newTab = window.open(newTabUrl, '_blank');
      newTab.focus();
    } else {
      // Log memory data for debugging
      if (sceneData.memory) {
        console.log('Loading scene with memory data:', sceneData.memory);
      } else {
        console.log('No memory data found in scene data');
      }

      // Pass data and memory (which now contains snapshots) to createElementsForScenesFromJSON
      useStore.getState().startLoadingScene(
        intl.formatMessage({
          id: 'scenesModal.loadingFromCloud',
          defaultMessage: 'Loading scene from cloud...'
        })
      );
      createElementsForScenesFromJSON(sceneData.data, sceneData.memory);
      // Path-form scene URL without reloading (#1970)
      window.history.pushState(null, '', scenePath(scene.id));

      const sceneId = scene.id;
      const sceneTitle = sceneData.title;
      AFRAME.scenes[0].setAttribute('metadata', 'sceneId', sceneId);
      useStore.getState().setSceneTitle(sceneTitle);
      AFRAME.scenes[0].setAttribute('metadata', 'authorId', sceneData.author);
      useStore.getState().setSceneVisibility(sceneData.visibility);
      useStore.getState().setSceneAllowRemix(sceneData.allowRemix);
      useStore.getState().setSceneTeam({
        orgId: sceneData.orgId,
        projectId: sceneData.projectId
      });
      useStore.getState().setSceneRevision(sceneData.revision);

      STREET.notify.successMessage(
        intl.formatMessage({
          id: 'scenesModal.loadSuccess',
          defaultMessage: 'Scene loaded from 3DStreet Cloud.'
        })
      );
      onClose();
    }
  };

  useEffect(() => {
    const storedData = JSON.parse(localStorage.getItem('sceneData'));
    if (storedData) {
      if (storedData.data) {
        // New format with separate data and memory
        console.log('Loading scene from localStorage with new format');
        if (storedData.memory) {
          console.log('Memory data found in localStorage:', storedData.memory);
        }
        createElementsForScenesFromJSON(storedData.data, storedData.memory);
      } else {
        // Old format with just data
        console.log('Loading scene from localStorage with old format');
        createElementsForScenesFromJSON(storedData);
      }

      localStorage.removeItem('sceneData');
    }
  }, []);

  useEffect(() => {
    if (delay) {
      const timeoutId = setTimeout(() => {
        setRenderComponent(true);
      }, delay);

      return () => clearTimeout(timeoutId);
    }
  }, [delay]);

  useEffect(() => {
    if (!isOpen) {
      setScenesData([]);
      setScenesDataCommunity([]);
      setTotalDisplayedUserScenes(SCENES_PER_PAGE);
      setTotalDisplayedCommunityScenes(SCENES_PER_PAGE);
    }
  }, [isOpen]);

  useEffect(() => {
    const fetchData = async () => {
      if (isOpen) {
        let collections;
        setIsLoadingScenes(true);
        try {
          if (
            selectedTab === 'owner' &&
            !scenesData.length &&
            currentUser?.uid
          ) {
            collections = await getUserScenes(currentUser.uid, true);
            setScenesData(collections);
          }

          if (selectedTab === 'community' && !scenesDataCommunity.length) {
            collections = await getCommunityScenes(true);
            setScenesDataCommunity(collections);
          }
        } catch (error) {
          AFRAME.scenes[0].components['notify'].message(
            intl.formatMessage(
              {
                id: 'scenesModal.fetchError',
                defaultMessage: 'Error fetching scenes: {error}'
              },
              { error: `${error}` }
            ),
            'error'
          );
        } finally {
          setIsLoadingScenes(false);
        }
      }

      if (!isOpen) {
        setScenesData([]);
        setScenesDataCommunity([]);
      }
    };

    fetchData();
  }, [isOpen, currentUser, selectedTab]); // eslint-disable-line

  const onClose = () => {
    setModal(null);
  };

  const fetchUserScenes = async () => {
    return await getUserScenes(currentUser?.uid);
  };

  const fetchCommunityScenes = async () => {
    return await getCommunityScenes();
  };

  const loadData = async (end) => {
    setIsLoading(true);

    if (selectedTab === 'owner') {
      const userScenes = await fetchUserScenes();
      setScenesData([...scenesData, ...userScenes]);
      setTotalDisplayedUserScenes(end);
    } else if (selectedTab === 'community') {
      const communityScenes = await fetchCommunityScenes();

      setScenesDataCommunity([...scenesDataCommunity, ...communityScenes]);
      setTotalDisplayedCommunityScenes(end);
    }

    setIsLoading(false);
  };

  const loadMoreScenes = () => {
    if (selectedTab === 'owner') {
      const start = totalDisplayedUserScenes;
      const end = start + SCENES_PER_PAGE;

      loadData(end);
    } else if (selectedTab === 'community') {
      const start = totalDisplayedCommunityScenes;
      const end = start + SCENES_PER_PAGE;

      loadData(end);
    }
  };
  return renderComponent ? (
    <Modal
      className={styles.modalWrapper}
      isOpen={isOpen}
      onClose={onClose}
      currentUser={currentUser}
      selectedTab={selectedTab}
      title={intl.formatMessage({
        id: 'scenesModal.title',
        defaultMessage: 'Open scene'
      })}
      titleElement={
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%'
            }}
          >
            <h3
              style={{
                fontSize: '20px',
                margin: '20px 0 0',
                position: 'relative'
              }}
            >
              <FormattedMessage
                id="scenesModal.title"
                defaultMessage="Open scene"
              />
            </h3>
            <div className={styles.titleButtons}>
              <Button
                leadingIcon={<Upload24Icon />}
                className={styles.uploadBtn}
                style={{ position: 'relative' }}
                variant="toolbtn"
                size="small"
              >
                <FormattedMessage
                  id="scenesModal.uploadJsonFile"
                  defaultMessage="Upload 3DStreet JSON File"
                />
                <input
                  type="file"
                  onChange={(e) => {
                    fileJSON(e);
                    onClose(); // Close the modal
                  }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    fontSize: 0,
                    cursor: 'pointer'
                  }}
                  accept=".js, .json, .txt"
                />
              </Button>
            </div>
          </div>
          <div className={styles.header} ref={headerRef}>
            <Tabs
              tabs={[
                tabs[0],
                // One tab per team (#1267), between My Scenes and Community.
                ...teams.map((org) => ({
                  value: teamTab(org.orgId),
                  label: org.name
                })),
                tabs[1]
              ].map((tab) => {
                return {
                  ...tab,
                  label:
                    tab.label ??
                    intl.formatMessage(tabMessages[tab.messageKey]),
                  isSelected: selectedTab === tab.value,
                  onClick: () => {
                    rememberScenesTab(currentUser, tab.value);
                    setSelectedTab(tab.value);
                  }
                };
              })}
              className={styles.tabs}
            />
          </div>
        </>
      }
    >
      <div className={styles.contentWrapper}>
        {selectedTeam ? (
          <Suspense fallback={<SceneCardsSkeleton />}>
            <TeamScenesPanel
              key={selectedTeam.orgId}
              org={selectedTeam}
              isOpen={isOpen}
              handleSceneClick={handleSceneClick}
            />
          </Suspense>
        ) : isLoadingScenes ? (
          <SceneCardsSkeleton />
        ) : currentUser || selectedTab !== 'owner' ? (
          <>
            {selectedTab === 'owner' && movingScene && (
              <Suspense fallback={null}>
                <MoveSceneDialog
                  key={movingScene.id}
                  scene={movingScene}
                  currentUser={currentUser}
                  onMoved={(sceneId) => {
                    setScenesData((list) =>
                      list.filter((item) => item.id !== sceneId)
                    );
                    setMovingScene(null);
                  }}
                  onClose={() => setMovingScene(null)}
                />
              </Suspense>
            )}
            <SceneCard
              scenesData={
                selectedTab === 'owner' ? scenesData : scenesDataCommunity
              }
              setScenesData={setScenesData}
              isCommunityTabSelected={selectedTab === 'community'}
              handleSceneClick={handleSceneClick}
              // My scenes are personal: they move into a team the user
              // edits in.
              canMove={() =>
                selectedTab === 'owner' &&
                teams.some(
                  (org) => org.status === 'active' && isTeamEditorRole(org.role)
                )
              }
              onMove={setMovingScene}
            />
          </>
        ) : (
          <div className={styles.signInFirst}>
            <div className={styles.title}>
              <FormattedMessage
                id="scenesModal.signInPrompt"
                defaultMessage="To view your scenes you have to sign in:"
              />
            </div>
            <div className={styles.buttons}>
              <Button onClick={() => signIn()}>
                <FormattedMessage {...commonMessages.signInToCloud} />
              </Button>
              <Button
                variant="outlined"
                onClick={() => setSelectedTab('community')}
              >
                <FormattedMessage
                  id="scenesModal.viewCommunityScenes"
                  defaultMessage="View Community Scenes"
                />
              </Button>
            </div>
          </div>
        )}
        {selectedTeam ? null : !isLoadingScenes && isLoading ? (
          <div className={styles.loadingSpinner}>
            <Loader className={styles.spinner} />
          </div>
        ) : (
          <div className={styles.loadMore}>
            {selectedTab === 'owner' &&
              totalDisplayedUserScenes <= scenesData?.length && (
                <Button className={styles.button} onClick={loadMoreScenes}>
                  <FormattedMessage
                    id="scenesModal.loadMore"
                    defaultMessage="Load More"
                  />
                </Button>
              )}
            {selectedTab === 'community' &&
              totalDisplayedCommunityScenes <= scenesDataCommunity?.length && (
                <Button className={styles.button} onClick={loadMoreScenes}>
                  <FormattedMessage
                    id="scenesModal.loadMore"
                    defaultMessage="Load More"
                  />
                </Button>
              )}
          </div>
        )}
      </div>
    </Modal>
  ) : null;
};

export { ScenesModal };
