/**
 * A team's scenes in the scenes modal (#1267 Phase 2, docs/team-scenes.md):
 * filter by project, create, rename or delete (once empty) a project, move
 * a scene between projects, start a new scene in a project. Owners and
 * admins can delete scenes; renaming a scene happens in the scene (it needs
 * the edit lock). The modal stays mounted while closed, so the
 * projects and scenes are reloaded each time it opens (a scene saved
 * meanwhile shows up).
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import useStore from '@/store';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { Loader } from '@shared/icons';
import { Button } from '../../elements';
import { SceneCard } from '../../elements/SceneCard';
import { armNewSceneTripwire } from '@/editor/lib/newSceneTripwire'; // TEMP
import { getTeamScenes } from '../../../api/scene';
import {
  createProject,
  deleteProject,
  listProjects,
  orgErrorReason,
  renameProject
} from '../../../api/orgs';
import { orgErrorMessage } from '@shared/settings/team/orgMessages';
import { dialog } from '@shared/dialog';
import { useAuthContext } from '../../../contexts';
import {
  canEditTeamScene,
  isTeamEditorRole,
  isTeamManagerRole
} from '../../../lib/sceneAccess';
import styles from './ScenesModal.module.scss';

// Its own chunk, loaded on the first "Move to…" (bundle budget).
const MoveSceneDialog = lazy(() =>
  import('./MoveSceneDialog.jsx').then((m) => ({ default: m.MoveSceneDialog }))
);

const ALL = '__all__';
const NONE = '__none__';

export function TeamScenesPanel({ org, isOpen, handleSceneClick }) {
  const intl = useIntl();
  const { currentUser } = useAuthContext();
  const [projects, setProjects] = useState([]);
  const [filter, setFilter] = useState(ALL);
  const [scenes, setScenes] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  // The inline project name form: null, or { mode: 'create' | 'rename',
  // name }.
  const [projectForm, setProjectForm] = useState(null);
  // One request at a time: Enter then a click (or a double click) made two
  // projects.
  const [isSavingProject, setIsSavingProject] = useState(false);
  // A scene being moved between projects ("Move to…" on its card).
  const [movingScene, setMovingScene] = useState(null);
  // An inactive team's scenes are view only.
  const isActive = org.status === 'active';
  const isEditor = isActive && isTeamEditorRole(org.role);
  const isManager = isActive && isTeamManagerRole(org.role);

  const projectId =
    filter === ALL ? undefined : filter === NONE ? null : filter;

  const loadScenes = useCallback(
    async (after) => {
      setIsLoading(true);
      try {
        const page = await getTeamScenes(org.orgId, { projectId, after });
        setScenes((previous) => (after ? [...previous, ...page] : page));
        setHasMore(page.length === 20);
      } catch (error) {
        console.error('Error loading team scenes:', error);
        STREET.notify.errorMessage(orgErrorMessage(intl, null));
      } finally {
        setIsLoading(false);
      }
    },
    [org.orgId, projectId, intl]
  );

  useEffect(() => {
    if (!isOpen) return;
    listProjects(org.orgId)
      .then(setProjects)
      .catch((error) => console.error('Error loading projects:', error));
  }, [org.orgId, isOpen]);

  useEffect(() => {
    if (isOpen) loadScenes();
  }, [loadScenes, isOpen]);

  const handleProjectForm = async (e) => {
    e.preventDefault();
    if (isSavingProject) return;
    setIsSavingProject(true);
    try {
      if (projectForm.mode === 'rename') {
        await renameProject(org.orgId, projectId, projectForm.name);
        const name = projectForm.name.trim();
        setProjects((list) =>
          list
            .map((p) => (p.projectId === projectId ? { ...p, name } : p))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      } else {
        const created = await createProject(org.orgId, projectForm.name);
        setProjects((list) =>
          [
            ...list,
            {
              projectId: created.projectId,
              name: created.name,
              createdBy: currentUser?.uid
            }
          ].sort((a, b) => a.name.localeCompare(b.name))
        );
        setFilter(created.projectId);
      }
      setProjectForm(null);
    } catch (error) {
      STREET.notify.errorMessage(orgErrorMessage(intl, orgErrorReason(error)));
    } finally {
      setIsSavingProject(false);
    }
  };

  // Only an empty project is deleted (the server checks): its scenes are
  // moved out first.
  const handleDeleteProject = async () => {
    const ok = await dialog.confirm({
      title: intl.formatMessage(
        {
          id: 'teamScenes.deleteProjectTitle',
          defaultMessage: 'Delete the project "{project}"?'
        },
        { project: projectName(projectId) }
      ),
      message: intl.formatMessage({
        id: 'teamScenes.deleteProjectMessage',
        defaultMessage:
          'Only an empty project can be deleted. No scene is deleted.'
      }),
      confirmLabel: intl.formatMessage({
        id: 'teamScenes.deleteProject',
        defaultMessage: 'Delete project'
      }),
      danger: true
    });
    if (!ok) return;
    setIsSavingProject(true);
    try {
      await deleteProject(org.orgId, projectId);
      setProjects((list) => list.filter((p) => p.projectId !== projectId));
      setFilter(ALL);
    } catch (error) {
      STREET.notify.errorMessage(orgErrorMessage(intl, orgErrorReason(error)));
    } finally {
      setIsSavingProject(false);
    }
  };

  // The New modal's templates save the scene they create: it goes to this
  // team project (store.newSceneTarget, see SceneUtils.saveScene).
  const handleNewScene = () => {
    useStore.getState().setNewSceneTarget({
      orgId: org.orgId,
      projectId: projectId || null
    });
    // TEMP QA tripwire
    armNewSceneTripwire({ orgId: org.orgId, projectId: projectId || null });
    useStore.getState().setModal('new');
  };

  const projectName = (id) => projects.find((p) => p.projectId === id)?.name;
  // The project picked in the filter: its creator and the team's managers
  // rename and delete it.
  const selectedProject = projects.find((p) => p.projectId === projectId);
  const canManageProject =
    isEditor &&
    !!selectedProject &&
    (isManager || selectedProject.createdBy === currentUser?.uid);

  return (
    <div className={styles.teamPanel}>
      <div
        className={
          isSavingProject
            ? `${styles.teamToolbar} ${styles.busy}`
            : styles.teamToolbar
        }
      >
        <select
          className={styles.teamSelect}
          value={filter}
          aria-label={intl.formatMessage({
            id: 'teamScenes.projectFilter',
            defaultMessage: 'Project'
          })}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value={ALL}>
            {intl.formatMessage({
              id: 'teamScenes.allProjects',
              defaultMessage: 'All projects'
            })}
          </option>
          {projects.map((project) => (
            <option key={project.projectId} value={project.projectId}>
              {project.name}
            </option>
          ))}
          <option value={NONE}>
            {intl.formatMessage({
              id: 'teamScenes.noProject',
              defaultMessage: 'No project'
            })}
          </option>
        </select>
        {isEditor && projectForm === null && (
          <Button
            variant="toolbtn"
            onClick={() => setProjectForm({ mode: 'create', name: '' })}
          >
            <FormattedMessage
              id="teamScenes.newProject"
              defaultMessage="New project"
            />
          </Button>
        )}
        {canManageProject && projectForm === null && (
          <>
            <Button
              variant="toolbtn"
              onClick={() =>
                setProjectForm({ mode: 'rename', name: selectedProject.name })
              }
            >
              <FormattedMessage {...commonMessages.rename} />
            </Button>
            <Button
              variant="toolbtn"
              disabled={isSavingProject}
              onClick={handleDeleteProject}
            >
              <FormattedMessage
                id="teamScenes.deleteProject"
                defaultMessage="Delete project"
              />
            </Button>
          </>
        )}
        {isEditor && projectForm !== null && (
          <form className={styles.teamInlineForm} onSubmit={handleProjectForm}>
            <input
              className={styles.teamInput}
              value={projectForm.name}
              maxLength={80}
              autoFocus
              placeholder={intl.formatMessage({
                id: 'teamScenes.projectNamePlaceholder',
                defaultMessage: 'Project name'
              })}
              onChange={(e) =>
                setProjectForm({ ...projectForm, name: e.target.value })
              }
              readOnly={isSavingProject}
            />
            <Button
              type="submit"
              disabled={isSavingProject || !projectForm.name.trim()}
            >
              {projectForm.mode === 'rename' ? (
                <FormattedMessage
                  id="teamScenes.saveProjectName"
                  defaultMessage="Save"
                />
              ) : (
                <FormattedMessage
                  id="teamScenes.createProject"
                  defaultMessage="Create"
                />
              )}
            </Button>
            <Button
              variant="toolbtn"
              disabled={isSavingProject}
              onClick={() => setProjectForm(null)}
            >
              <FormattedMessage {...commonMessages.cancel} />
            </Button>
          </form>
        )}
        <span className={styles.teamSpacer} />
        {isEditor && (
          <Button onClick={handleNewScene}>
            {projectId ? (
              <FormattedMessage
                id="teamScenes.newSceneInProject"
                defaultMessage="New scene in {project}"
                values={{ project: projectName(projectId) }}
              />
            ) : (
              <FormattedMessage
                id="teamScenes.newScene"
                defaultMessage="New team scene"
              />
            )}
          </Button>
        )}
      </div>

      {isLoading && scenes.length === 0 ? (
        <div className={styles.loadingSpinner}>
          <Loader className={styles.spinner} />
        </div>
      ) : scenes.length === 0 ? (
        <p className={styles.teamEmpty}>
          <FormattedMessage
            id="teamScenes.empty"
            defaultMessage="No scenes here yet."
          />
        </p>
      ) : (
        <>
          {movingScene && (
            <Suspense fallback={null}>
              <MoveSceneDialog
                key={movingScene.id}
                scene={movingScene}
                currentUser={currentUser}
                onMoved={() => {
                  setMovingScene(null);
                  loadScenes();
                }}
                onClose={() => setMovingScene(null)}
              />
            </Suspense>
          )}
          <SceneCard
            scenesData={scenes}
            setScenesData={setScenes}
            handleSceneClick={handleSceneClick}
            showAuthor
            // Across projects, each card says which one it's in.
            projectNameOf={
              filter === ALL
                ? (scene) => projectName(scene.data().projectId)
                : undefined
            }
            canRename={false}
            canDelete={isManager}
            // Between projects: the team's editors (only their own scenes
            // when the team says so; the server checks too).
            canMove={(scene) =>
              isActive &&
              canEditTeamScene(currentUser, org.orgId, scene.data().author)
            }
            onMove={setMovingScene}
          />
        </>
      )}
      {hasMore && !isLoading && (
        <div className={styles.loadMore}>
          <Button
            className={styles.button}
            onClick={() => loadScenes(scenes[scenes.length - 1])}
          >
            <FormattedMessage
              id="scenesModal.loadMore"
              defaultMessage="Load More"
            />
          </Button>
        </div>
      )}
    </div>
  );
}
