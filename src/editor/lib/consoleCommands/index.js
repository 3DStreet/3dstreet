/**
 * The Console by hand: commands with autocomplete, no AI (see
 * docs/console-commands.md). This module is the lazy chunk's entry; the
 * Console loads it when its input is first used.
 */
import { createSceneContext } from './sceneContext.js';
import { runAction } from './actions.js';
import { guess, isModelLoaded, loadModel } from './intents.js';
import {
  COMMANDS,
  CommandProblem,
  parse,
  preview,
  suggest
} from './language.js';

export { COMMANDS };

const MEANT = 'Did you mean one of these?';

/**
 * Suggestions and the preview line for what is typed. A sentence the language
 * can't read gets the intent model's guesses, which loads the first time it is
 * needed; `onLoaded` is called when it has.
 */
export function assist(line, onLoaded) {
  const ctx = createSceneContext();
  const suggestions = suggest(line, ctx);
  const shown = preview(line, ctx);
  if (!shown.unclear || suggestions.length) {
    return { suggestions, preview: shown };
  }
  if (!isModelLoaded()) {
    loadModel().then(onLoaded, reportModelFailure);
    return { suggestions, preview: shown };
  }
  const guesses = guess(line, ctx);
  return {
    suggestions: guesses,
    preview: guesses.length ? { ready: false, text: MEANT } : shown
  };
}

// The commands work without it, so this is not worth interrupting for.
const reportModelFailure = (error) =>
  console.error('Loading the Console intent model failed:', error);

/** A problem's answer: its own choices, or what the sentence may mean. */
async function answerProblem(error, line, ctx) {
  const answer = { text: error.message, choices: error.choices };
  if (!error.unclear) return answer;
  await loadModel().catch(reportModelFailure);
  const guesses = guess(line, ctx).map(({ label, text }) => ({
    label,
    input: text
  }));
  if (!guesses.length) return answer;
  return { text: `${error.message} ${MEANT}`, choices: guesses };
}

/**
 * Run a line. Never throws for what the user typed: resolves with `{ ok, type,
 * text, choices, snapshot, panel, isIncomplete }`.
 */
export async function runLine(line, { currentUser } = {}) {
  let type = null;
  const ctx = createSceneContext();
  try {
    const action = parse(line, ctx);
    type = action.type;
    return {
      ok: true,
      type,
      ...(await runAction(action, { currentUser, ctx }))
    };
  } catch (error) {
    if (!(error instanceof CommandProblem)) {
      console.error('Console command failed:', error);
      return { ok: false, type, text: error.message, choices: [] };
    }
    return {
      ok: false,
      type,
      isIncomplete: error.incomplete,
      ...(await answerProblem(error, line, ctx))
    };
  }
}
