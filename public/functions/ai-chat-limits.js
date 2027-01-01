/**
 * Console agent steps per user and day, by plan (ai-chat-proxy.js). A step is
 * one model call; a run takes up to about 25. These bound what one account can
 * cost us in a day, not in a month. Pure, so it is unit tested without Firebase.
 *
 * Tiers come from resolvePlanForUser (asset-quota.js): team seats, team
 * domains and Project Passes count as the plan they give.
 */
const AGENT_STEPS_PER_DAY = { FREE: 50, PRO: 125, MAX: 500 };

// A request under way when the day's steps run out may take this many more, so
// it does not leave a half-edited scene. New requests are refused.
const AGENT_GRACE_STEPS = 10;

const agentStepsPerDay = (tier) =>
  AGENT_STEPS_PER_DAY[tier] || AGENT_STEPS_PER_DAY.FREE;

/**
 * What the Console's limit card and usage ring need; `used` and `resetAt`
 * (epoch ms) are added later.
 */
const agentLimitDetails = ({ tier, membership }) => ({
  reason: 'agent-daily-limit',
  tier,
  membership,
  limit: agentStepsPerDay(tier),
  grace: AGENT_GRACE_STEPS,
  nextLimit: { FREE: AGENT_STEPS_PER_DAY.PRO, PRO: AGENT_STEPS_PER_DAY.MAX }[tier] ?? null
});

/** What the user reads when the day's steps are used up. */
function agentLimitMessage(tier) {
  const { PRO, MAX } = AGENT_STEPS_PER_DAY;
  const more = {
    PRO: ` Max includes ${MAX} a day.`,
    MAX: ''
  }[tier] ?? ` Pro includes ${PRO} a day and Max ${MAX}.`;
  return `You have used your ${agentStepsPerDay(tier)} assistant steps for today. They are back within 24 hours.${more}`;
}

module.exports = { AGENT_STEPS_PER_DAY, AGENT_GRACE_STEPS, agentStepsPerDay, agentLimitDetails, agentLimitMessage };
