/**
 * The team's AI tokens (#1267 Phase 3, docs/team-wallet.md) on the team's
 * Settings page: the wallet (balance, monthly budget, per-member cap) and
 * this month's usage per member, and the sentence owners and managers use
 * to change the per-member cap. The budget is set by 3DStreet (it's what
 * the team pays for).
 */
import { useCallback, useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import { Button } from '@shared/components/Button';
import {
  getTeamWallet,
  orgErrorReason,
  setMemberMonthlyCap
} from '@shared/api/orgs';
import { monthKey, refillWallet } from '@shared/utils/teamWallet';
import { orgErrorMessage } from './orgMessages';
import { useSettingsHost } from '../SettingsHost';
import styles from './TeamSection.module.scss';

/** { wallet, usage } once loaded (null before, or when not `enabled`). */
export function useTeamWallet(orgId, enabled) {
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    if (!enabled) {
      setData(null);
      return;
    }
    try {
      const { wallet, usage } = await getTeamWallet(orgId, monthKey());
      setData({ wallet: refillWallet(wallet), usage });
    } catch (error) {
      console.error('Error loading the team wallet:', error);
    }
  }, [orgId, enabled]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, reload: load };
}

const capTextOf = (wallet) =>
  wallet.memberMonthlyCap === null || wallet.memberMonthlyCap === undefined
    ? ''
    : String(wallet.memberMonthlyCap);

/** "Each member can use up to [n] tokens a month", Save once changed. */
export function MemberCapForm({ orgId, wallet, onSaved }) {
  const intl = useIntl();
  const { notify } = useSettingsHost();
  const [capText, setCapText] = useState(() => capTextOf(wallet));
  const [busy, setBusy] = useState(false);
  useEffect(() => setCapText(capTextOf(wallet)), [wallet]);

  const parsedCap = capText.trim() === '' ? null : Number(capText);
  const capIsValid =
    parsedCap === null || (Number.isInteger(parsedCap) && parsedCap >= 0);
  const changed = parsedCap !== (wallet.memberMonthlyCap ?? null);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!capIsValid || !changed) return;
    setBusy(true);
    try {
      await setMemberMonthlyCap(orgId, parsedCap);
      posthog.capture('org_member_cap_set', { org_id: orgId, cap: parsedCap });
      await onSaved();
    } catch (error) {
      notify(orgErrorMessage(intl, orgErrorReason(error)), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={busy ? `${styles.capForm} ${styles.busy}` : styles.capForm}
      onSubmit={handleSave}
    >
      <label className={styles.capLabel}>
        <FormattedMessage
          id="teamWallet.capSentence"
          defaultMessage="Each member can use up to {input} tokens a month"
          values={{
            input: (
              <input
                className={styles.capInput}
                type="number"
                min="0"
                step="1"
                value={capText}
                placeholder={intl.formatMessage({
                  id: 'teamWallet.noCap',
                  defaultMessage: 'No limit'
                })}
                onChange={(e) => setCapText(e.target.value)}
              />
            )
          }}
        />
      </label>
      {changed && (
        <Button type="submit" disabled={busy || !capIsValid}>
          <FormattedMessage id="teamModal.save" defaultMessage="Save" />
        </Button>
      )}
    </form>
  );
}
