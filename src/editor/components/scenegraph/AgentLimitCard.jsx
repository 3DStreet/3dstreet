/**
 * Shown in the Console when the day's assistant steps are used up: when they
 * come back, and the plan that has more (docs/console-agent.md). `limit` is
 * the server's refusal: { tier, membership, limit, resetAt }.
 */
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import useStore from '@/store';
import { openBillingPortal } from '@shared/utils/billing';
import { isDomainPro, personalPlanOf } from '@shared/utils/workspace';
import styles from './AIChatPanel.module.scss';

const RANK = { FREE: 0, PRO: 1, MAX: 2 };
const HOUR_MS = 60 * 60 * 1000;

export const AgentLimitCard = ({
  limit,
  currentUser,
  canContinue,
  onContinue
}) => {
  const intl = useIntl();
  const startCheckout = useStore((state) => state.startCheckout);
  const [wentToBilling, setWentToBilling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { tier, membership, resetAt } = limit;
  const isReset = now >= resetAt;

  // Every minute, for the hours left and for Continue once they are over.
  useEffect(() => {
    if (isReset) return;
    const timer = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, [isReset]);

  const ownPlan = personalPlanOf(currentUser);
  const hasMore = RANK[ownPlan || 'FREE'] > RANK[tier];
  const isTeamSeat = membership === 'team' && !isDomainPro(currentUser);
  // Only a subscription can move to Max: a Project Pass or an email domain
  // has none to change.
  const canGetMax =
    tier === 'PRO' && membership !== 'team' && currentUser?.plan === 'PRO';

  const getMax = async () => {
    posthog.capture('ai_agent_limit_get_max_clicked');
    if (await openBillingPortal()) setWentToBilling(true);
    else {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'settings.billingPortalError',
          defaultMessage: 'Could not open the subscription page. Try again.'
        })
      );
    }
  };

  return (
    <div className={styles.agentLimit}>
      <strong>
        <FormattedMessage
          id="agentLimit.title"
          defaultMessage="You've used today's {limit} assistant steps"
          values={{ limit: limit.limit }}
        />
      </strong>
      <p>
        {hasMore || isReset ? (
          <FormattedMessage
            id="agentLimit.ready"
            defaultMessage="You have more steps now. Carry on where you left off."
          />
        ) : (
          <>
            <FormattedMessage
              id="agentLimit.reset"
              defaultMessage="Your work is still here. You get {limit} more in about {hours, plural, one {# hour} other {# hours}}."
              values={{
                limit: limit.limit,
                hours: Math.ceil((resetAt - now) / HOUR_MS)
              }}
            />{' '}
            {tier === 'FREE' && (
              <FormattedMessage
                id="agentLimit.pro"
                defaultMessage="Pro includes {steps} a day."
                values={{ steps: limit.nextLimit }}
              />
            )}
            {canGetMax && (
              <FormattedMessage
                id="agentLimit.max"
                defaultMessage="Max includes {steps} a day."
                values={{ steps: limit.nextLimit }}
              />
            )}
            {tier === 'PRO' && isTeamSeat && (
              <FormattedMessage
                id="agentLimit.team"
                defaultMessage="Max includes {steps} a day: ask your team's owner."
                values={{ steps: limit.nextLimit }}
              />
            )}
          </>
        )}
      </p>
      <div className={styles.agentLimitActions}>
        {!hasMore && !isReset && tier === 'FREE' && (
          <button
            type="button"
            className={styles.agentLimitCta}
            onClick={() => startCheckout('assistant')}
          >
            <FormattedMessage id="agentLimit.getPro" defaultMessage="Get Pro" />
          </button>
        )}
        {!hasMore && !isReset && canGetMax && (
          <button
            type="button"
            className={styles.agentLimitCta}
            onClick={getMax}
          >
            <FormattedMessage id="agentLimit.getMax" defaultMessage="Get Max" />
          </button>
        )}
        {canContinue && (hasMore || isReset || wentToBilling) && (
          <button
            type="button"
            className={styles.inlineResetButton}
            onClick={onContinue}
          >
            <FormattedMessage
              id="agentLimit.continue"
              defaultMessage="Continue"
            />
          </button>
        )}
      </div>
    </div>
  );
};
