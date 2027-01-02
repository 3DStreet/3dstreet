/**
 * Which model the Console agent runs on. The server decides what is on offer
 * (public/functions/ai-chat-models.js, sent with the day's usage) and refuses
 * anything else; the user's pick is remembered in this browser.
 */
import { useConsoleSessionStore } from '../consoleSession.js';

const STORAGE_KEY = '3dstreet.assistantModel';

// What runs until the server has said more, as in ai-chat-models.js.
export const DEFAULT_AGENT_MODEL = {
  id: 'gemini-3.8-flash',
  label: 'Gemini 3.8 Flash',
  provider: 'vertexai'
};

function readPickedModel() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // Storage is blocked.
  }
}

export function pickAgentModel(id) {
  useConsoleSessionStore.setState({ pickedModel: id });
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage is blocked: the pick lasts for this page load.
  }
}

/** The model the next run uses: the pick while it is on offer, else the first. */
export function currentAgentModel(
  { agentModels, pickedModel } = useConsoleSessionStore.getState()
) {
  const picked = pickedModel ?? readPickedModel();
  return (
    agentModels.find((model) => model.id === picked) ||
    agentModels[0] ||
    DEFAULT_AGENT_MODEL
  );
}
