/**
 * The cloud save icon's hover card (#2248): what the icon's state means,
 * where the scene is saved (personal, or a team and its project) with a way
 * to move it, who can open it, and the one action that state calls for
 * (sign in, save a copy, try again).
 *
 * `state` is the icon's state, worked out in Save.component.jsx:
 *   'signedOut' | 'saving' | 'blocked' | 'copy' | 'failed' | 'saved'
 */
import { useEffect, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import useStore from '@/store';
import {
  activeTeamTarget,
  canEditTeamScene,
  isTeamEditorRole
} from '@/editor/lib/sceneAccess';
import { viewOnlyText } from '@/editor/lib/viewOnly';
import { scenePersistence } from '@/editor/lib/scenePersistence';
import { listProjects } from '@/editor/api/orgs';
import styles from './SaveStatusCard.module.scss';

export const saveCardMessages = defineMessages({
  savedTitle: { id: 'saveCard.savedTitle', defaultMessage: 'Saved to cloud' },
  savedBody: {
    id: 'saveCard.savedBody',
    defaultMessage:
      'Your changes save automatically. Click the icon to save now.'
  },
  savingTitle: { id: 'saveCard.savingTitle', defaultMessage: 'Saving…' },
  savingBody: {
    id: 'saveCard.savingBody',
    defaultMessage: 'Your changes are being saved to the cloud.'
  },
  failedTitle: { id: 'saveCard.failedTitle', defaultMessage: 'Not saved' },
  failedBody: {
    id: 'saveCard.failedBody',
    defaultMessage:
      "The last save didn't go through. Your recent changes are only in this tab: don't close it."
  },
  signedOutTitle: {
    id: 'saveCard.signedOutTitle',
    defaultMessage: 'Not saved'
  },
  signedOutBody: {
    id: 'saveCard.signedOutBody',
    defaultMessage:
      'Your changes are only in this tab. Sign in to save this scene to the cloud and keep working on it anywhere.'
  },
  newTitle: { id: 'saveCard.newTitle', defaultMessage: 'Not saved yet' },
  newBody: {
    id: 'saveCard.newBody',
    defaultMessage:
      'Your changes are only in this tab. Save once and later changes save automatically.'
  },
  copyTitle: {
    id: 'saveCard.copyTitle',
    defaultMessage: 'View only: someone else’s scene'
  },
  copyBody: {
    id: 'saveCard.copyBody',
    defaultMessage:
      'You can look around, but not change this scene. Save a copy to edit it.'
  },
  blockedTitle: {
    id: 'saveCard.blockedTitle',
    defaultMessage: 'View only'
  },
  lockedBody: {
    id: 'saveCard.lockedBody',
    defaultMessage:
      '{name} is editing this team scene. You can edit it as soon as they are done.'
  },
  lockedBodyNoName: {
    id: 'saveCard.lockedBodyNoName',
    defaultMessage:
      'Someone else is editing this team scene. You can edit it as soon as they are done.'
  },
  viewerBody: {
    id: 'saveCard.viewerBody',
    defaultMessage: 'You can view this team scene, but not edit it.'
  },
  inactiveBody: {
    id: 'saveCard.inactiveBody',
    defaultMessage: 'This team’s plan is inactive, so its scenes are view-only.'
  },
  lastSaved: {
    id: 'saveCard.lastSaved',
    defaultMessage: 'Last saved {time}'
  },
  justNow: { id: 'saveCard.justNow', defaultMessage: 'just now' },
  locationLabel: { id: 'saveCard.location', defaultMessage: 'Saved in' },
  willSaveInLabel: {
    id: 'saveCard.willSaveIn',
    defaultMessage: 'Will be saved in'
  },
  personal: { id: 'saveCard.personal', defaultMessage: 'My scenes' },
  teamProject: {
    id: 'saveCard.teamProject',
    defaultMessage: '{team} › {project}'
  },
  accessLabel: { id: 'saveCard.access', defaultMessage: 'Who can open it' },
  // The Share modal's labels (same ids, already translated).
  accessPublic: {
    id: 'shareModal.visibilityPublic',
    defaultMessage: 'Public'
  },
  accessUnlisted: {
    id: 'shareModal.accessAnyoneWithLink',
    defaultMessage: 'Anyone with the link'
  },
  accessPrivate: { id: 'shareModal.accessOnlyMe', defaultMessage: 'Only me' },
  accessTeamOnly: {
    id: 'shareModal.accessTeamOnly',
    defaultMessage: 'Only {team}'
  },
  move: { id: 'saveCard.move', defaultMessage: 'Move' },
  change: { id: 'saveCard.change', defaultMessage: 'Change' },
  signIn: { id: 'saveCard.signIn', defaultMessage: 'Sign in to save' },
  saveScene: { id: 'saveCard.saveScene', defaultMessage: 'Save scene' },
  saveCopy: { id: 'saveCard.saveCopy', defaultMessage: 'Save a copy' },
  tryAgain: { id: 'saveCard.tryAgain', defaultMessage: 'Try again' }
});

const m = saveCardMessages;

/** "3 minutes ago", or "just now" under a minute. */
function relativeTime(intl, iso) {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (seconds > -60) return intl.formatMessage(m.justNow);
  const minutes = Math.round(seconds / 60);
  if (minutes > -60) return intl.formatRelativeTime(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return intl.formatRelativeTime(hours, 'hour');
  return intl.formatRelativeTime(Math.round(hours / 24), 'day');
}

/** The heading and sentence for the icon's state. */
export function describeSaveState(intl, state, saveMode, editLock) {
  switch (state) {
    case 'signedOut':
      // Someone's saved scene: there are no changes to save (#2196).
      if (useStore.getState().viewOnly) {
        return {
          title: intl.formatMessage(m.blockedTitle),
          body: viewOnlyText('signed-out')
        };
      }
      return {
        title: intl.formatMessage(m.signedOutTitle),
        body: intl.formatMessage(m.signedOutBody)
      };
    case 'saving':
      return {
        title: intl.formatMessage(m.savingTitle),
        body: intl.formatMessage(m.savingBody)
      };
    case 'failed':
      return {
        title: intl.formatMessage(m.failedTitle),
        body: intl.formatMessage(m.failedBody)
      };
    case 'copy':
      return saveMode === 'new'
        ? {
            title: intl.formatMessage(m.newTitle),
            body: intl.formatMessage(m.newBody)
          }
        : {
            title: intl.formatMessage(m.copyTitle),
            body: intl.formatMessage(m.copyBody)
          };
    case 'blocked': {
      let body;
      if (saveMode === 'team-viewer') body = intl.formatMessage(m.viewerBody);
      else if (saveMode === 'copy') body = viewOnlyText('other-scene');
      else if (saveMode === 'team-inactive') {
        body = intl.formatMessage(m.inactiveBody);
      } else if (editLock?.status === 'other' && editLock.holderName) {
        body = intl.formatMessage(m.lockedBody, { name: editLock.holderName });
      } else body = intl.formatMessage(m.lockedBodyNoName);
      return { title: intl.formatMessage(m.blockedTitle), body };
    }
    default:
      return {
        title: intl.formatMessage(m.savedTitle),
        body: intl.formatMessage(m.savedBody)
      };
  }
}

// Project names by team, for the card's location line.
const projectNames = new Map();

function useProjectName(orgId, projectId) {
  const key = orgId && projectId ? `${orgId}/${projectId}` : null;
  const [name, setName] = useState(() => (key ? projectNames.get(key) : null));
  useEffect(() => {
    if (!key) {
      setName(null);
      return;
    }
    if (projectNames.has(key)) {
      setName(projectNames.get(key));
      return;
    }
    let cancelled = false;
    listProjects(orgId)
      .then((projects) => {
        for (const p of projects) {
          projectNames.set(`${orgId}/${p.projectId}`, p.name);
        }
        if (!cancelled) setName(projectNames.get(key) || null);
      })
      .catch((error) => console.error('Error loading projects:', error));
    return () => {
      cancelled = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return name;
}

export function SaveStatusCard({ state, saveMode, currentUser, onAction }) {
  const intl = useIntl();
  const sceneOrgId = useStore((s) => s.sceneOrgId);
  const sceneProjectId = useStore((s) => s.sceneProjectId);
  const sceneVisibility = useStore((s) => s.sceneVisibility);
  const newSceneTarget = useStore((s) => s.newSceneTarget);
  const editLock = useStore((s) => s.editLock);

  const { title, body } = describeSaveState(intl, state, saveMode, editLock);
  const orgs = currentUser?.orgs || [];

  // Where the scene is, or where its first save puts it (SceneUtils.saveScene).
  // Someone else's scene: the copy's place depends on the team's rules, so
  // the card says nothing about it.
  const isNew = saveMode === 'new' && !!currentUser;
  const target = isNew
    ? newSceneTarget || activeTeamTarget(currentUser)
    : { orgId: sceneOrgId, projectId: sceneProjectId };
  const showLocation =
    isNew ||
    ['own', 'team', 'team-locked', 'team-viewer', 'team-inactive'].includes(
      saveMode
    );
  const team = target?.orgId
    ? orgs.find((org) => org.orgId === target.orgId)
    : null;
  const projectName = useProjectName(
    showLocation ? target?.orgId : null,
    target?.projectId
  );
  let location = null;
  if (showLocation) {
    if (!target?.orgId) location = intl.formatMessage(m.personal);
    else if (projectName) {
      location = intl.formatMessage(m.teamProject, {
        team: team?.name || '…',
        project: projectName
      });
    } else location = team?.name || '…';
  }

  // Moving: into a team from one's own scene, or between a team's projects
  // (ShareTeamSection, in Share's settings, has the controls).
  const canMove =
    saveMode === 'own'
      ? orgs.some(
          (org) => org.status === 'active' && isTeamEditorRole(org.role)
        )
      : ['team', 'team-locked'].includes(saveMode) &&
        team?.status === 'active' &&
        canEditTeamScene(currentUser, sceneOrgId, STREET.utils.getAuthorId());

  // Who can open it: a saved scene the user can see the sharing of.
  const showAccess = showLocation && !isNew;
  let access = null;
  if (showAccess) {
    if (sceneVisibility === 'private') {
      access = sceneOrgId
        ? intl.formatMessage(m.accessTeamOnly, { team: team?.name || '…' })
        : intl.formatMessage(m.accessPrivate);
    } else if (sceneVisibility === 'unlisted') {
      access = intl.formatMessage(m.accessUnlisted);
    } else access = intl.formatMessage(m.accessPublic);
  }

  const { lastSavedAt } = scenePersistence.describe({});

  let action = null;
  if (state === 'signedOut') action = { label: m.signIn, run: 'signIn' };
  else if (state === 'copy') {
    action = {
      label: saveMode === 'new' ? m.saveScene : m.saveCopy,
      run: 'saveAs'
    };
  } else if (state === 'failed') action = { label: m.tryAgain, run: 'save' };

  return (
    <div className={styles.card} data-testid="save-status-card">
      <div className={styles.title}>{title}</div>
      <p className={styles.body}>{body}</p>
      {state === 'saved' && lastSavedAt && (
        <p className={styles.meta}>
          {intl.formatMessage(m.lastSaved, {
            time: relativeTime(intl, lastSavedAt)
          })}
        </p>
      )}
      {(location || access) && (
        <dl className={styles.rows}>
          {location && (
            <div className={styles.row}>
              <dt>
                {intl.formatMessage(
                  isNew ? m.willSaveInLabel : m.locationLabel
                )}
              </dt>
              <dd>
                <span className={styles.value}>{location}</span>
                {canMove && (
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => onAction('move')}
                  >
                    {intl.formatMessage(m.move)}
                  </button>
                )}
              </dd>
            </div>
          )}
          {access && (
            <div className={styles.row}>
              <dt>{intl.formatMessage(m.accessLabel)}</dt>
              <dd>
                <span className={styles.value}>{access}</span>
                {['own', 'team'].includes(saveMode) && (
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => onAction('share')}
                  >
                    {intl.formatMessage(m.change)}
                  </button>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
      {action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => onAction(action.run)}
        >
          {intl.formatMessage(action.label)}
        </button>
      )}
    </div>
  );
}
