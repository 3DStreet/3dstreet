/** Console agent steps per day by plan (public/functions/ai-chat-limits.js). */
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { formatSharedMessage } from '../../src/shared/i18n/sharedMessages.js';
import { SUPPORTED_LOCALE_CODES } from '../../src/shared/i18n/locales.js';

const { AGENT_STEPS_PER_DAY, agentStepsPerDay, agentLimitMessage } =
  createRequire(import.meta.url)('../../public/functions/ai-chat-limits.js');

it('gives each plan its steps, and an unknown plan the free ones', () => {
  expect(['FREE', 'PRO', 'MAX', undefined].map(agentStepsPerDay)).toEqual([
    50, 125, 500, 50
  ]);
});

it('names the limit reached and only the plans above it', () => {
  expect(agentLimitMessage('FREE')).toMatch(
    /your 50 .*Pro includes 125.*Max 500/
  );
  expect(agentLimitMessage('PRO')).toMatch(/your 125 .*Max includes 500/);
  expect(agentLimitMessage('PRO')).not.toMatch(/Pro includes/);
  expect(agentLimitMessage('MAX')).toMatch(/your 500 /);
  expect(agentLimitMessage('MAX')).not.toMatch(/includes/);
});

it.each(SUPPORTED_LOCALE_CODES)('sells the real numbers (%s)', (locale) => {
  const { FREE, PRO, MAX } = AGENT_STEPS_PER_DAY;
  const numbers = (id) =>
    formatSharedMessage(id, {}, { locale }).match(/\d+/g).map(Number);
  expect(numbers('featAssistantSteps')).toEqual([PRO, MAX]);
  expect(numbers('surfaceAssistantDesc')).toEqual([FREE, PRO, MAX]);
});
