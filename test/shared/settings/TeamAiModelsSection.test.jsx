/** The AI models section of a team's settings (#2370). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IntlProvider } from 'react-intl';
import { ALL_AI_MODEL_IDS } from '@shared/constants/aiModels.js';

const updateOrgSettings = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@shared/api/orgs', () => ({
  updateOrgSettings,
  orgErrorReason: () => null
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('../../../src/shared/settings/SettingsHost', () => ({
  useSettingsHost: () => ({ notify: vi.fn() })
}));

const { TeamAiModelsSection } =
  await import('../../../src/shared/settings/team/TeamAiModelsSection');

const show = (org, canManage = true) => {
  const onChanged = vi.fn(async () => {});
  render(
    <IntlProvider locale="en">
      <TeamAiModelsSection
        org={{ orgId: 'o1', ...org }}
        canManage={canManage}
        onChanged={onChanged}
      />
    </IntlProvider>
  );
  return onChanged;
};
const box = (name) => screen.getByRole('checkbox', { name });

beforeEach(() => updateOrgSettings.mockClear());

describe('TeamAiModelsSection', () => {
  it('has every model checked by default, with its maker', () => {
    show({ allowedAiModels: null });
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(ALL_AI_MODEL_IDS.length);
    expect(boxes.every((b) => b.checked)).toBe(true);
    expect(box('Nano Banana Pro (Google)')).toBeTruthy();
  });

  it('saves the rest of the list when one is unchecked', async () => {
    const onChanged = show({});
    await userEvent.click(box('Nano Banana Pro (Google)'));
    expect(updateOrgSettings).toHaveBeenCalledWith('o1', {
      allowedAiModels: ALL_AI_MODEL_IDS.filter((id) => id !== 'nano-banana-pro')
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('adds a model and keeps ids it does not know', async () => {
    show({ allowedAiModels: ['from-a-newer-build'] });
    await userEvent.click(box('Gemini Flash (Google)'));
    expect(updateOrgSettings).toHaveBeenCalledWith('o1', {
      allowedAiModels: ['from-a-newer-build', 'gemini-flash']
    });
  });

  it('shows members the list without letting them change it', () => {
    show({ allowedAiModels: ['gemini-flash'] }, false);
    expect(box('Gemini Flash (Google)').checked).toBe(true);
    expect(box('Nano Banana Pro (Google)').checked).toBe(false);
    expect(screen.getAllByRole('checkbox').every((b) => b.disabled)).toBe(true);
  });
});
