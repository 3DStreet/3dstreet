/** Console agent steps per day by plan (public/functions/ai-chat-limits.js). */
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';

const { agentStepsPerDay, agentLimitMessage } = createRequire(import.meta.url)(
  '../../public/functions/ai-chat-limits.js'
);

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
