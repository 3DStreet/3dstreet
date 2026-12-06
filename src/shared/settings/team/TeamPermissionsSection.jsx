/**
 * What members can edit, in the team settings (docs/orgs.md): all team
 * scenes and library assets, or only those they created or added, whether
 * they copy scenes to Personal, and whether they see each other's names
 * and email addresses (membersSeeEmails; otherwise @usernames). Owners and admins change it;
 * everyone else reads the current rule.
 */
import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import { memberEditScopeOf } from '@shared/utils/teamPermissions';
import { orgErrorReason, updateOrgSettings } from '@shared/api/orgs';
import { orgErrorMessage } from './orgMessages';
import { useSettingsHost } from '../SettingsHost';
import styles from './TeamSection.module.scss';

export function TeamPermissionsSection({ org, canManage, onChanged }) {
  const intl = useIntl();
  const { notify } = useSettingsHost();
  const [busy, setBusy] = useState(false);
  const scope = memberEditScopeOf(org);

  const save = async (settings) => {
    setBusy(true);
    try {
      await updateOrgSettings(org.orgId, settings);
      posthog.capture('org_settings_changed', {
        org_id: org.orgId,
        ...settings
      });
      await onChanged();
    } catch (error) {
      console.error('Error saving team settings:', error);
      notify(orgErrorMessage(intl, orgErrorReason(error)), 'error');
    } finally {
      setBusy(false);
    }
  };

  const scopeLabels = {
    all: intl.formatMessage({
      id: 'teamPermissions.scopeAll',
      defaultMessage: 'All team scenes and library assets'
    }),
    own: intl.formatMessage({
      id: 'teamPermissions.scopeOwn',
      defaultMessage: 'Only the scenes and assets they created'
    })
  };

  return (
    <div
      className={busy ? `${styles.contents} ${styles.busy}` : styles.contents}
    >
      <h3 className={styles.sectionTitle}>
        <FormattedMessage
          id="teamPermissions.title"
          defaultMessage="What members can edit"
        />
      </h3>
      <div className={styles.choices} role="radiogroup">
        {['all', 'own'].map((value) => (
          <label key={value} className={styles.choice}>
            <input
              type="radio"
              name={`memberEditScope-${org.orgId}`}
              value={value}
              checked={scope === value}
              disabled={busy || !canManage}
              onChange={() => save({ memberEditScope: value })}
            />
            <span>
              {scopeLabels[value]}
              <span className={styles.muted}>
                {value === 'own' ? (
                  <FormattedMessage
                    id="teamPermissions.scopeOwnHint"
                    defaultMessage="Members open and view every team scene, and save a copy of the others' scenes. Owners and admins edit everything."
                  />
                ) : (
                  <FormattedMessage
                    id="teamPermissions.scopeAllHint"
                    defaultMessage="Members edit every team scene, one person at a time. Viewers only view."
                  />
                )}
              </span>
            </span>
          </label>
        ))}
      </div>
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={org.memberCopyToPersonal === true}
          disabled={busy || !canManage}
          onChange={(e) => save({ memberCopyToPersonal: e.target.checked })}
        />
        <span>
          <FormattedMessage
            id="teamPermissions.copyToPersonal"
            defaultMessage="Members can copy the scenes they created to Personal"
          />
          <span className={styles.muted}>
            <FormattedMessage
              id="teamPermissions.copyToPersonalHint"
              defaultMessage="The team keeps the original. A copy is public when the member has no Pro plan."
            />
          </span>
        </span>
      </label>
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={org.membersCanPublish === true}
          disabled={busy || !canManage}
          onChange={(e) => save({ membersCanPublish: e.target.checked })}
        />
        <span>
          <FormattedMessage
            id="teamPermissions.membersCanPublish"
            defaultMessage="Members can make scenes public"
          />
          <span className={styles.muted}>
            <FormattedMessage
              id="teamPermissions.membersCanPublishHint"
              defaultMessage="When off, only owners and managers can share a team scene outside the team."
            />
          </span>
        </span>
      </label>
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={org.membersSeeEmails === true}
          disabled={busy || !canManage}
          onChange={(e) => save({ membersSeeEmails: e.target.checked })}
        />
        <span>
          <FormattedMessage
            id="teamPermissions.membersSeeEmails"
            defaultMessage="Members can see each other's names and email addresses"
          />
          <span className={styles.muted}>
            <FormattedMessage
              id="teamPermissions.membersSeeEmailsHint"
              defaultMessage="Otherwise members see each other's public @usernames only. Owners and managers always see them; viewers never see other people."
            />
          </span>
        </span>
      </label>
    </div>
  );
}
