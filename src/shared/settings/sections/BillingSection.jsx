/**
 * Settings > Account, below the sign-in (docs/settings.md): the user's own
 * plan (upgrade, or manage the Stripe subscription) and their own AI and
 * geo tokens as tiles; while their active team pays their AI generations, a
 * line says so. A team's usage is on its page (TeamSection).
 */
import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase';
import { useAuthContext } from '@shared/contexts';
import { TeamContactLink } from '@shared/components/TeamContactLink';
import { Button } from '@shared/components/Button';
import { formatDate } from '@shared/utils/format';
import { isDomainPro, personalPlanOf } from '@shared/utils/workspace';
import { useSettingsHost } from '../SettingsHost';
import { settingsMessages } from '../settingsMessages';
import { UsageTile } from '../team/TeamUsage.jsx';
import teamStyles from '../team/TeamSection.module.scss';

// The monthly top-up by plan (token-management.js).
const MONTHLY_ALLOWANCE = { PRO: 100, MAX: 500 };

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
  // A team pays wherever its seat holders work (docs/team-wallet.md): then
  // the tile shows what they can still spend from it, not their own tokens.
  const teamPays =
    tokenProfile?.billing && !tokenProfile.billing.inactive
      ? tokenProfile.billing
      : null;
  const teamCap = teamPays?.memberMonthlyCap ?? null;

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
        return_url: `${location.origin}${location.pathname}#/modal/settings/account`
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

  const refillDate = intl.formatDate(
    new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1),
    { month: 'short', day: 'numeric' }
  );
  // A subscription, or Pro from an email domain, refills up to its
  // allowance each month (token-management.js); a pass doesn't.
  const allowance = hasSubscription
    ? MONTHLY_ALLOWANCE[ownPlan]
    : ownPlan === 'PRO' && isDomainPro(currentUser)
      ? MONTHLY_ALLOWANCE.PRO
      : null;
  const pillPlan = ownPlan || (seatTeam ? 'PRO' : 'FREE');

  return (
    <section
      className={
        isOpeningPortal
          ? `${teamStyles.block} ${teamStyles.busy}`
          : teamStyles.block
      }
    >
      <h3 className={teamStyles.sectionTitle}>
        <FormattedMessage id="settings.planTitle" defaultMessage="Plan" />
      </h3>
      <div className={teamStyles.planRow}>
        <span className={teamStyles.planBadge}>{pillPlan}</span>
        <span className={teamStyles.planWhat}>
          {hasSubscription ? (
            <FormattedMessage
              id="settings.planSubscription"
              defaultMessage="Subscription"
            />
          ) : ownPlan === 'PRO' && isDomainPro(currentUser) ? (
            <FormattedMessage
              id="settings.planFromDomain"
              defaultMessage="From your email domain ({domain})"
              values={{ domain: currentUser?.teamDomain }}
            />
          ) : ownPlan === 'PRO' && currentUser?.isProPass ? (
            <FormattedMessage
              id="settings.planPass"
              defaultMessage="Project Pass until {date}"
              values={{ date: formatDate(currentUser?.proUntil) }}
            />
          ) : seatTeam ? (
            <FormattedMessage
              id="settings.proFromTeam"
              defaultMessage="Your Pro features come from {team}."
              values={{ team: seatTeam }}
            />
          ) : (
            <FormattedMessage id="settings.planFree" defaultMessage="Free" />
          )}
        </span>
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

      {tokenProfile && (
        <div className={teamStyles.tiles}>
          {teamPays ? (
            <UsageTile
              label={intl.formatMessage({
                id: 'settings.aiTokensTitle',
                defaultMessage: 'AI tokens'
              })}
              value={intl.formatMessage(
                {
                  id: 'settings.tokensLeft',
                  defaultMessage: '{count} left'
                },
                { count: intl.formatNumber(tokenProfile.genToken || 0) }
              )}
              detail={intl.formatMessage(
                {
                  id: 'settings.paidByTeam',
                  defaultMessage: 'Paid by {team} · this month'
                },
                { team: teamPays.teamName || '' }
              )}
              used={teamCap !== null ? teamPays.usedThisMonth : undefined}
              total={teamCap !== null ? teamCap : undefined}
            />
          ) : (
            <UsageTile
              label={intl.formatMessage({
                id: 'settings.aiTokensTitle',
                defaultMessage: 'AI tokens'
              })}
              value={
                allowance
                  ? intl.formatMessage(
                      {
                        id: 'settings.tokensOfLeft',
                        defaultMessage: '{count} of {total} left'
                      },
                      {
                        count: intl.formatNumber(ownTokens || 0),
                        total: intl.formatNumber(allowance)
                      }
                    )
                  : intl.formatMessage(
                      {
                        id: 'settings.tokensLeft',
                        defaultMessage: '{count} left'
                      },
                      { count: intl.formatNumber(ownTokens || 0) }
                    )
              }
              detail={
                allowance
                  ? intl.formatMessage(
                      {
                        id: 'settings.refillsOn',
                        defaultMessage: 'Refills {date}'
                      },
                      { date: refillDate }
                    )
                  : null
              }
              used={
                allowance
                  ? allowance - Math.min(ownTokens || 0, allowance)
                  : undefined
              }
              total={allowance || undefined}
            />
          )}
          <UsageTile
            label={intl.formatMessage({
              id: 'settings.geoTokensTitle',
              defaultMessage: 'Geo tokens'
            })}
            value={
              currentUser?.isPro
                ? intl.formatMessage({
                    id: 'settings.unlimited',
                    defaultMessage: 'Unlimited'
                  })
                : intl.formatMessage(
                    {
                      id: 'settings.tokensLeft',
                      defaultMessage: '{count} left'
                    },
                    { count: intl.formatNumber(tokenProfile.geoToken || 0) }
                  )
            }
            detail={
              currentUser?.isPro
                ? intl.formatMessage({
                    id: 'settings.withPro',
                    defaultMessage: 'With Pro'
                  })
                : null
            }
          />
        </div>
      )}

      {tokenProfile?.billing?.inactive && (
        <p className={teamStyles.footnote}>
          <FormattedMessage
            id="settings.activeTeamInactive"
            defaultMessage="{team} is inactive. Switch to Personal in the profile menu to use these tokens."
            values={{ team: tokenProfile.billing.teamName || '' }}
          />
        </p>
      )}
      {!ownPlan && !seatTeam && (
        <TeamContactLink
          source="personal_billing"
          className={teamStyles.footnote}
        />
      )}
    </section>
  );
}

/** Settings > Account: the user's own plan and tokens. */
export function BillingSection() {
  return <PersonalBilling />;
}
