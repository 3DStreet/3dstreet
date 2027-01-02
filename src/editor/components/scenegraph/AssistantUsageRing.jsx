/**
 * The day's assistant steps as a ring beside Send: how much is used, and on
 * hover how many are left and when they come back (docs/console-agent.md).
 * Each reply updates it; opening the Console asks for the first count, which
 * also brings the models on offer (AssistantModelPicker.jsx).
 */
import { useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import { getAgentUsage } from '../../services/aiChatProxy.js';
import { useConsoleSessionStore } from '../../lib/consoleSession.js';
import styles from './AIChatPanel.module.scss';

const WARN_FROM = 0.8;
const RADIUS = 8;
const LENGTH = 2 * Math.PI * RADIUS;

export const AssistantUsageRing = ({ currentUser, isVisible }) => {
  const intl = useIntl();
  const usage = useConsoleSessionStore((state) => state.agentUsage);
  const [now, setNow] = useState(() => Date.now());
  const askedFor = useRef(null);

  // Ask once per account and plan: a new plan has other limits.
  const { uid, plan, orgPlan, isPro } = currentUser;
  const account = [uid, plan, orgPlan, isPro].join();
  useEffect(() => {
    if (!isVisible || askedFor.current === account) return;
    if (askedFor.current && !askedFor.current.startsWith(`${uid},`)) {
      useConsoleSessionStore.setState({ agentUsage: null });
    }
    askedFor.current = account;
    const before = useConsoleSessionStore.getState().agentUsage;
    getAgentUsage().then(
      ({ usage: next, models }) => {
        // A step answered meanwhile, or another account: that count is newer.
        const { agentUsage } = useConsoleSessionStore.getState();
        if (askedFor.current !== account) return;
        useConsoleSessionStore.setState({ agentModels: models });
        if (next && agentUsage === before) {
          useConsoleSessionStore.setState({ agentUsage: next });
        }
      },
      () => {} // No ring until the first reply.
    );
  }, [isVisible, account, uid]);

  // Empty the ring when the day is over.
  const resetAt = usage?.resetAt;
  useEffect(() => {
    setNow(Date.now());
    if (!resetAt) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, resetAt - Date.now()) + 100
    );
    return () => clearTimeout(timer);
  }, [resetAt]);

  if (!usage?.limit) return null;
  const isReset = !resetAt || now >= resetAt;
  const used = isReset ? 0 : Math.min(usage.used, usage.limit);
  const share = used / usage.limit;
  const label = intl.formatMessage(
    {
      id: 'assistantUsage.left',
      defaultMessage: '{left} of {limit} assistant steps left'
    },
    { left: usage.limit - used, limit: usage.limit }
  );
  const time =
    !isReset &&
    intl.formatTime(resetAt, { hour: 'numeric', minute: '2-digit' });
  const isToday =
    new Date(resetAt).toDateString() === new Date(now).toDateString();
  const level = share >= 1 ? 'used' : share >= WARN_FROM ? 'low' : 'ok';

  return (
    // Opening it checks the clock: "tomorrow" becomes today at midnight.
    <Tooltip.Root delayDuration={0} onOpenChange={() => setNow(Date.now())}>
      <Tooltip.Trigger asChild>
        <span
          className={styles.usageRing}
          data-level={level}
          role="meter"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={usage.limit}
          aria-valuenow={used}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r={RADIUS} />
            {used > 0 && (
              <circle
                className={styles.usageRingUsed}
                cx="10"
                cy="10"
                r={RADIUS}
                strokeDasharray={`${share * LENGTH} ${LENGTH}`}
                transform="rotate(-90 10 10)"
              />
            )}
          </svg>
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          collisionPadding={8}
          className={styles.pillTooltipContent}
        >
          <div>{label}</div>
          {!isReset && (
            <div>
              {isToday ? (
                <FormattedMessage
                  id="assistantUsage.reset"
                  defaultMessage="Resets at {time}"
                  values={{ time }}
                />
              ) : (
                <FormattedMessage
                  id="assistantUsage.resetTomorrow"
                  defaultMessage="Resets tomorrow at {time}"
                  values={{ time }}
                />
              )}
            </div>
          )}
          <div className={styles.usageRingHint}>
            <FormattedMessage
              id="assistantUsage.hint"
              defaultMessage="One request can take several steps."
            />
          </div>
          <Tooltip.Arrow className={styles.pillTooltipArrow} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
};
