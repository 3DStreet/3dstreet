/**
 * AI models, in the team settings (docs/orgs.md): which ones the team's
 * seats may use, a checkbox each. Owners and admins change it; members see
 * it, so they know why a model isn't offered.
 */
import { FormattedMessage, defineMessages } from 'react-intl';
import { AI_MODEL_USES, ALL_AI_MODEL_IDS } from '@shared/constants/aiModels.js';
import { isAiModelAllowed } from '@shared/utils/aiModelPolicy.js';
import { useOrgSettings } from './useOrgSettings';
import styles from './TeamSection.module.scss';

const modelUseMessages = defineMessages({
  console: {
    id: 'teamAiModels.console',
    defaultMessage: 'Console assistant'
  },
  image: { id: 'teamAiModels.image', defaultMessage: 'Images' },
  video: { id: 'teamAiModels.video', defaultMessage: 'Video' },
  mesh: { id: 'teamAiModels.mesh', defaultMessage: '3D models' },
  splat: { id: 'teamAiModels.splat', defaultMessage: 'Splats' }
});

export function TeamAiModelsSection({ org, canManage, onChanged }) {
  const { busy, save } = useOrgSettings(org.orgId, onChanged);
  const allowed = org.allowedAiModels || null;

  // Ids this page doesn't know (a newer build's) stay as they are.
  const toggle = (id, isOn) => {
    const current = allowed || ALL_AI_MODEL_IDS;
    save({
      allowedAiModels: isOn
        ? [...current, id]
        : current.filter((other) => other !== id)
    });
  };

  return (
    <div
      className={busy ? `${styles.contents} ${styles.busy}` : styles.contents}
    >
      <h3 className={styles.sectionTitle}>
        <FormattedMessage id="teamAiModels.title" defaultMessage="AI models" />
      </h3>
      <p className={styles.footnote}>
        {canManage ? (
          <FormattedMessage
            id="teamAiModels.hint"
            defaultMessage="What owners, managers and members of this team can use, also in their personal scenes. Once you change the list, new models start unchecked."
          />
        ) : (
          <FormattedMessage
            id="teamAiModels.memberHint"
            defaultMessage="What you can use, also in your personal scenes. Owners and managers choose."
          />
        )}
      </p>
      <div className={styles.modelUses}>
        {AI_MODEL_USES.map(({ use, models }) => (
          <fieldset key={use} className={styles.modelUse}>
            <legend>
              <FormattedMessage {...modelUseMessages[use]} />
            </legend>
            {models.map(({ id, name, maker }) => (
              <label key={id} className={styles.choice}>
                <input
                  type="checkbox"
                  checked={isAiModelAllowed(allowed, id)}
                  disabled={busy || !canManage}
                  onChange={(e) => toggle(id, e.target.checked)}
                />
                <span>{`${name} (${maker})`}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
