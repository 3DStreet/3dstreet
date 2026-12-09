/**
 * "Move to…" from a scene card's menu in Open (#1267, docs/team-scenes.md):
 * a bar above the cards to pick where the scene goes. A personal scene
 * moves into one of the user's teams (and a project); a team scene moves
 * between its team's projects. Same move as Share's (lib/moveScene.js).
 */
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from '../../elements';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { listProjects, orgErrorReason } from '../../../api/orgs';
import { orgErrorMessage } from '@shared/settings/team/orgMessages';
import { isTeamEditorRole } from '../../../lib/sceneAccess';
import { confirmMoveIntoTeam, moveSceneTo } from '../../../lib/moveScene';
import styles from './ScenesModal.module.scss';

const NO_PROJECT = '';

export function MoveSceneBar({ scene, currentUser, onMoved, onCancel }) {
  const intl = useIntl();
  const fromOrgId = scene.data().orgId || null;
  const fromProjectId = scene.data().projectId || NO_PROJECT;
  // Where it can go: its own team, or (a personal scene) a team the user
  // edits in.
  const teams = (currentUser?.orgs || []).filter((org) =>
    fromOrgId
      ? org.orgId === fromOrgId
      : org.status === 'active' && isTeamEditorRole(org.role)
  );
  const [toOrgId, setToOrgId] = useState(
    () =>
      fromOrgId ||
      teams.find((t) => t.orgId === currentUser?.activeOrgId)?.orgId ||
      teams[0]?.orgId ||
      ''
  );
  const [projects, setProjects] = useState([]);
  const [toProjectId, setToProjectId] = useState(fromProjectId);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!toOrgId) return;
    listProjects(toOrgId)
      .then(setProjects)
      .catch((error) => console.error('Error loading projects:', error));
  }, [toOrgId]);

  const unchanged = !!fromOrgId && toProjectId === fromProjectId;

  const handleMove = async (e) => {
    e.preventDefault();
    if (busy || !toOrgId || unchanged) return;
    const team = teams.find((t) => t.orgId === toOrgId);
    if (!fromOrgId && !(await confirmMoveIntoTeam(intl, team))) return;
    setBusy(true);
    try {
      await moveSceneTo({
        sceneId: scene.id,
        fromOrgId,
        toOrgId,
        toProjectId: toProjectId || null
      });
      STREET.notify.successMessage(
        intl.formatMessage(
          {
            id: 'moveScene.moved',
            defaultMessage: 'Moved "{title}" to {place}.'
          },
          {
            title: scene.data().title || '',
            place:
              projects.find((p) => p.projectId === toProjectId)?.name ||
              team?.name
          }
        )
      );
      onMoved(scene.id);
    } catch (error) {
      console.error('Error moving the scene:', error);
      STREET.notify.errorMessage(orgErrorMessage(intl, orgErrorReason(error)));
      setBusy(false);
    }
  };

  return (
    <form
      className={`${styles.teamInlineForm} ${styles.moveBar}`}
      onSubmit={handleMove}
    >
      <span className={styles.moveLabel}>
        <FormattedMessage
          id="moveScene.label"
          defaultMessage='Move "{title}" to'
          values={{ title: scene.data().title || '' }}
        />
      </span>
      {!fromOrgId && (
        <select
          className={styles.teamSelect}
          value={toOrgId}
          disabled={busy}
          aria-label={intl.formatMessage({
            id: 'moveScene.team',
            defaultMessage: 'Team'
          })}
          onChange={(e) => {
            setToOrgId(e.target.value);
            setProjects([]);
            setToProjectId(NO_PROJECT);
          }}
        >
          {teams.map((team) => (
            <option key={team.orgId} value={team.orgId}>
              {team.name}
            </option>
          ))}
        </select>
      )}
      <select
        className={styles.teamSelect}
        value={toProjectId}
        disabled={busy}
        aria-label={intl.formatMessage({
          id: 'teamScenes.projectFilter',
          defaultMessage: 'Project'
        })}
        onChange={(e) => setToProjectId(e.target.value)}
      >
        <option value={NO_PROJECT}>
          {intl.formatMessage({
            id: 'teamScenes.noProject',
            defaultMessage: 'No project'
          })}
        </option>
        {projects.map((project) => (
          <option key={project.projectId} value={project.projectId}>
            {project.name}
          </option>
        ))}
      </select>
      <Button type="submit" disabled={busy || !toOrgId || unchanged}>
        {busy ? (
          <FormattedMessage id="shareTeam.moving" defaultMessage="Moving…" />
        ) : (
          <FormattedMessage id="shareTeam.move" defaultMessage="Move" />
        )}
      </Button>
      <Button variant="toolbtn" disabled={busy} onClick={onCancel}>
        <FormattedMessage {...commonMessages.cancel} />
      </Button>
    </form>
  );
}
