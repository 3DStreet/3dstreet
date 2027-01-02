import { useState } from 'react';
import { useIntl } from 'react-intl';
import posthog from 'posthog-js';
import { orgErrorReason, updateOrgSettings } from '@shared/api/orgs';
import { orgErrorMessage } from './orgMessages';
import { useSettingsHost } from '../SettingsHost';

/** { busy, save }: save some of a team's settings, then reload the team. */
export const useOrgSettings = (orgId, onChanged) => {
  const intl = useIntl();
  const { notify } = useSettingsHost();
  const [busy, setBusy] = useState(false);

  const save = async (settings) => {
    setBusy(true);
    try {
      await updateOrgSettings(orgId, settings);
      posthog.capture('org_settings_changed', { org_id: orgId, ...settings });
      await onChanged();
    } catch (error) {
      console.error('Error saving team settings:', error);
      notify(orgErrorMessage(intl, orgErrorReason(error)), 'error');
    } finally {
      setBusy(false);
    }
  };

  return { busy, save };
};
