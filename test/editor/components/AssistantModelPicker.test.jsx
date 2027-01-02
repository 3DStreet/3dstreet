// @vitest-environment jsdom
/** The Console's model choice. */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { useConsoleSessionStore } from '@/editor/lib/consoleSession.js';
import { currentAgentModel } from '@/editor/lib/agent/agentModels.js';
import { AssistantModelPicker } from '@/editor/components/scenegraph/AssistantModelPicker.jsx';

const models = [
  { id: 'a', label: 'Model A', provider: 'vertexai' },
  { id: 'b', label: 'Model B', provider: 'openai' }
];
const offer = (agentModels) =>
  useConsoleSessionStore.setState({ agentModels, pickedModel: null });
const mount = () =>
  render(
    <IntlProvider locale="en">
      <AssistantModelPicker />
    </IntlProvider>
  );

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it('shows only when there is a choice', () => {
  offer([models[0]]);
  mount();
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('remembers the pick, and falls back when it is no longer offered', () => {
  offer(models);
  mount();
  expect(screen.getByRole('combobox').value).toBe('a');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'b' } });
  expect(currentAgentModel().id).toBe('b');
  offer(models); // A new page load: the store forgets, the browser does not.
  expect(currentAgentModel().id).toBe('b');
  offer([models[0]]);
  expect(currentAgentModel().id).toBe('a');
});
