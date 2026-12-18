/**
 * "Move to…" from a scene card's menu in Open (#1267, docs/team-scenes.md):
 * a small dialog over Open. A personal scene moves into one of the user's
 * teams (and a project); a team scene moves between its team's projects.
 * Same move as Share's (lib/moveScene.js). The dialog stays until the move
 * is done (Cancel, Escape and clicks outside wait), then closes.
 *
 * Rendered inside Open's content, so a click in it isn't a click outside
 * Open; Escape stops here, before Open's document listener closes it.
 */
import { useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { listProjects, orgErrorReason } from '../../../api/orgs';
import { orgErrorMessage } from '@shared/settings/team/orgMessages';
import { mayPublishTeamScene } from '@shared/utils/teamPermissions';
import { isTeamEditorRole } from '../../../lib/sceneAccess';
import {
  assetsNoteMessage,
  moveSceneTo,
  notifyCarriedAssets
} from '../../../lib/moveScene';
import ScenePlaceholder from '../../../../../ui_assets/ScenePlaceholder.svg';
import styles from './MoveSceneDialog.module.scss';

const NO_PROJECT = '';

export function MoveSceneDialog({ scene, currentUser, onMoved, onClose }) {
  const intl = useIntl();
  const cardRef = useRef(null);
  const { title = '', imagePath } = scene.data();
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
  const [error, setError] = useState(null);
  const team = teams.find((t) => t.orgId === toOrgId);

  useEffect(() => {
    if (!toOrgId) return;
    listProjects(toOrgId)
      .then(setProjects)
      .catch((e) => console.error('Error loading projects:', e));
  }, [toOrgId]);

  useEffect(() => {
    cardRef.current?.querySelector('select, button')?.focus();
  }, []);

  const unchanged = !!fromOrgId && toProjectId === fromProjectId;
  const close = () => {
    if (!busy) onClose();
  };

  const move = async () => {
    if (busy || !toOrgId || unchanged) return;
    setBusy(true);
    setError(null);
    try {
      const moved = await moveSceneTo({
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
            title,
            place:
              projects.find((p) => p.projectId === toProjectId)?.name ||
              team?.name
          }
        )
      );
      notifyCarriedAssets(intl, moved);
      onMoved(scene.id);
    } catch (e) {
      console.error('Error moving the scene:', e);
      setError(orgErrorMessage(intl, orgErrorReason(e)));
      setBusy(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      move();
    }
  };

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      // Open closes on Escape's keyup at the document: not this one.
      onKeyUp={(e) => e.key === 'Escape' && e.stopPropagation()}
    >
      <div
        ref={cardRef}
        className={busy ? `${styles.card} ${styles.busy}` : styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-scene-title"
        onKeyDown={onKeyDown}
      >
        <h2 id="move-scene-title" className={styles.title}>
          <FormattedMessage id="moveScene.title" defaultMessage="Move scene" />
        </h2>
        <div className={styles.scene}>
          <div
            className={styles.thumb}
            style={{
              backgroundImage: `url(${imagePath || ScenePlaceholder})`
            }}
          />
          <span className={styles.sceneTitle}>{title}</span>
        </div>
        {!fromOrgId && (
          <label className={styles.field}>
            <span className={styles.label}>
              <FormattedMessage id="moveScene.team" defaultMessage="Team" />
            </span>
            <select
              className={styles.select}
              value={toOrgId}
              disabled={busy}
              onChange={(e) => {
                setToOrgId(e.target.value);
                setProjects([]);
                setToProjectId(NO_PROJECT);
              }}
            >
              {teams.map((t) => (
                <option key={t.orgId} value={t.orgId}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.field}>
          <span className={styles.label}>
            <FormattedMessage
              id="teamScenes.projectFilter"
              defaultMessage="Project"
            />
          </span>
          <select
            className={styles.select}
            value={toProjectId}
            disabled={busy}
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
        </label>
        {/* Into a team: what the confirm in Share says, here in one step. */}
        {!fromOrgId && team && (
          <p className={styles.message}>
            {mayPublishTeamScene(team) ? (
              <FormattedMessage
                id="shareTeam.confirmMessage"
                defaultMessage="The scene will belong to the team: its members can open and edit it, and you can't move it back to your scenes. If it's private, it becomes team-only."
              />
            ) : (
              <FormattedMessage
                id="shareTeam.confirmMessageTeamOnly"
                defaultMessage="The scene will belong to the team: its members can open and edit it, and you can't move it back to your scenes. It becomes team-only: links you've shared stop working for people outside the team."
              />
            )}{' '}
            <FormattedMessage {...assetsNoteMessage} />
          </p>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelButton}
            disabled={busy}
            onClick={close}
          >
            <FormattedMessage {...commonMessages.cancel} />
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={busy || !toOrgId || unchanged}
            onClick={move}
          >
            {busy ? (
              <FormattedMessage
                id="shareTeam.moving"
                defaultMessage="Moving…"
              />
            ) : (
              <FormattedMessage id="shareTeam.move" defaultMessage="Move" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
