/**
 * Settings > Usage and billing · Personal (docs/settings.md): the user's
 * own plan (upgrade, or manage the Stripe subscription) and their own
 * tokens; while their active team pays their AI generations, a line says
 * so. A team's usage and billing is on its page (TeamSection).
 */
import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase';
import { useAuthContext } from '@shared/contexts';
import { TeamContactLink } from '@shared/components/TeamContactLink';
import { Button } from '@shared/components/Button';
import { TokenDisplayInner } from '@shared/auth/components';
import { formatDate } from '@shared/utils/format';
import { isDomainPro, personalPlanOf } from '@shared/utils/workspace';
import { useSettingsHost } from '../SettingsHost';
import { settingsMessages } from '../settingsMessages';
import styles from '../SettingsModal.module.scss';

function personalPlanLabel(intl, currentUser, plan) {
  if (plan === 'MAX') {
    return intl.formatMessage({
      id: 'profileModal.planMax',
      defaultMessage: 'Plan: Max'
    });
  }
  if (plan === 'PRO' && isDomainPro(currentUser)) {
    return intl.formatMessage(
      {
        id: 'profileModal.planProDomain',
        defaultMessage: 'Plan: Pro (from {domain})'
      },
      { domain: currentUser?.teamDomain }
    );
  }
  if (plan === 'PRO' && currentUser?.isProPass && !currentUser?.plan) {
    return intl.formatMessage(
      {
        id: 'profileModal.planProPass',
        defaultMessage: 'Plan: Pro (Project Pass) until {date}'
      },
      { date: formatDate(currentUser?.proUntil) }
    );
  }
  if (plan === 'PRO') {
    return intl.formatMessage({
      id: 'profileModal.planPro',
      defaultMessage: 'Plan: Pro'
    });
  }
  return intl.formatMessage({
    id: 'profileModal.planFree',
    defaultMessage: 'Plan: Free'
  });
}

function PersonalBilling() {
  const intl = useIntl();
  const { currentUser, tokenProfile } = useAuthContext();
  const { onUpgrade, notify } = useSettingsHost();
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const ownPlan = personalPlanOf(currentUser);
  // The team whose seat gives Pro to a user without a plan of their own.
  const seatTeam = !ownPlan && currentUser?.isPro ? currentUser.teamName : null;
  // A one-time pass (#1922) or Pro from an email domain has no subscription to manage.
  const hasSubscription = !!currentUser?.plan;
  // While the active team pays, tokenProfile.genToken is the team's; the
  // user's own balance is personalGenToken.
  const ownTokens = tokenProfile?.billing
    ? (tokenProfile.personalGenToken ?? 0)
    : tokenProfile?.genToken;

  const manageSubscription = async () => {
    setIsOpeningPortal(true);
    try {
      const {
        data: { url }
      } = await httpsCallable(
        functions,
        'createStripeBillingPortal'
      )({
        // Back here, in whichever app opened it.
        return_url: `${location.origin}${location.pathname}#/modal/settings/billing`
      });
      window.location.href = url;
    } catch (error) {
      console.error('Error opening the billing portal:', error);
      notify(
        error?.details?.reason === 'no-stripe-customer'
          ? intl.formatMessage({
              id: 'settings.planNotInStripe',
              defaultMessage:
                "Your plan isn't billed through Stripe. Contact 3DStreet to change it."
            })
          : intl.formatMessage({
              id: 'settings.billingPortalError',
              defaultMessage: 'Could not open the subscription page. Try again.'
            }),
        'error'
      );
      setIsOpeningPortal(false);
    }
  };

  return (
    <>
      <div className={styles.card}>
        <span>{personalPlanLabel(intl, currentUser, ownPlan)}</span>
        {/* With Pro from a team, upgrading would lead nowhere. */}
        {!ownPlan && !seatTeam && (
          <Button variant="upgrade" onClick={() => onUpgrade('settings')}>
            <FormattedMessage {...settingsMessages.upgradeToPro} />
          </Button>
        )}
        {hasSubscription && (
          <Button
            variant="toolbtn"
            onClick={manageSubscription}
            disabled={isOpeningPortal}
          >
            {isOpeningPortal ? (
              <FormattedMessage
                id="profileModal.managingSubscription"
                defaultMessage="Managing subscription"
              />
            ) : (
              <FormattedMessage
                id="profileModal.manageSubscription"
                defaultMessage="Manage subscription"
              />
            )}
          </Button>
        )}
      </div>

      {seatTeam && (
        <p className={styles.hint}>
          <FormattedMessage
            id="settings.proFromTeam"
            defaultMessage="Your Pro features come from {team}."
            values={{ team: seatTeam }}
          />
        </p>
      )}
      {!ownPlan && !seatTeam && (
        <TeamContactLink source="personal_billing" className={styles.hint} />
      )}

      {tokenProfile && (
        <>
          <h3 className={styles.sectionTitle}>
            <FormattedMessage id="settings.tokens" defaultMessage="Tokens" />
          </h3>
          <div className={styles.card}>
            <TokenDisplayInner showLabel={true} count={ownTokens} />
            {/* Personal Pro tokens refill monthly; a pass gives them once. */}
            {hasSubscription && (
              <span className={styles.hint}>
                <FormattedMessage
                  id="profileModal.nextMonthlyRefill"
                  defaultMessage="Next monthly refill: {date}"
                  values={{
                    date: intl.formatDate(
                      new Date(
                        new Date().getFullYear(),
                        new Date().getMonth() + 1,
                        1
                      ),
                      { month: 'short', day: 'numeric' }
                    )
                  }}
                />
              </span>
            )}
          </div>
          {tokenProfile.billing?.inactive && (
            <p className={styles.hint}>
              <FormattedMessage
                id="settings.activeTeamInactive"
                defaultMessage="{team} is inactive. Switch to Personal in the profile menu to use these tokens."
                values={{ team: tokenProfile.billing.teamName || '' }}
              />
            </p>
          )}
          {tokenProfile.billing && !tokenProfile.billing.inactive && (
            <p className={styles.hint}>
              <FormattedMessage
                id="settings.activeTeamPays"
                defaultMessage="While {team} is your active team, it pays your AI generations."
                values={{ team: tokenProfile.billing.teamName || '' }}
              />
            </p>
          )}
          <div className={styles.card}>
            {/* Geo tokens are unlimited with any Pro (subscription, team
                seat, pass). */}
            {currentUser?.isPro ? (
              <TokenDisplayInner
                showLabel={true}
                tokenType="geoToken"
                count="∞"
                label={intl.formatMessage({
                  id: 'profileModal.unlimitedGeoTokens',
                  defaultMessage: 'Unlimited Geo Tokens'
                })}
              />
            ) : (
              <TokenDisplayInner showLabel={true} tokenType="geoToken" />
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Usage and billing · Personal. A team's is on its page (TeamSection). */
export function BillingSection() {
  return <PersonalBilling />;
}
