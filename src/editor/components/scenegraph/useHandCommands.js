/**
 * The Console by hand: autocomplete, the line saying what Enter will do, and
 * running commands without AI (docs/console-commands.md). The language itself
 * is a chunk that loads when the Console's input is first used.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import posthog from 'posthog-js';
import Events from '../../lib/Events';
import { useConsoleSessionStore } from '../../lib/consoleSession.js';

const MAX_RECALL = 50;
// The Console answers these itself, so they work even if the chunk can't load.
const OWN_COMMAND = /^\/?(help|mcp|log)$/i;

let loading = null;
let loaded = null;
function loadCommands() {
  loading ??= import(
    /* webpackChunkName: "console-commands" */ '../../lib/consoleCommands/index.js'
  ).then(
    (module) => (loaded = module),
    (error) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

const messageId = () =>
  `hand_${Date.now()}_${Math.random().toString(16).slice(2)}`;

// One command at a time, in the order they were typed.
let queue = Promise.resolve();

/**
 * @param {object} options
 * @param {string} options.input what is typed
 * @param {(next: string | ((current: string) => string)) => void} options.setInput
 * @param {boolean} options.isHandOnly everything typed is a command, "/" or not
 * @param {object|null} options.currentUser
 * @param {(action: object, line: string) => void} options.onPanelAction
 *   carries out what belongs to the Console itself (help, mcp, log, assistant)
 */
export function useHandCommands({
  input,
  setInput,
  isHandOnly,
  currentUser,
  onPanelAction
}) {
  const [commands, setCommands] = useState(loaded);
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Bumped when the scene or the selection changes what can be suggested.
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  // How far back Up has gone through earlier lines; 0: not recalling.
  const recall = useRef(0);

  const isHandLine = isHandOnly || /^\s*\//.test(input);

  const load = useCallback(async () => {
    try {
      const module = await loadCommands();
      setCommands(module);
      return module;
    } catch (error) {
      console.error('Loading the Console commands failed:', error);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    Events.on('entityselect', refresh);
    Events.on('historychanged', refresh);
    return () => {
      Events.off('entityselect', refresh);
      Events.off('historychanged', refresh);
    };
  }, [isOpen, refresh]);

  const { suggestions, preview } = useMemo(() => {
    const none = { suggestions: [], preview: null };
    if (!commands || !isOpen || !isHandLine) return none;
    const assisted = commands.assist(input, refresh);
    const isTyped = input.replace(/^\s*\//, '').trim();
    return { ...assisted, preview: isTyped ? assisted.preview : null };
    // `revision` stands for what assist reads from the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, isOpen, isHandLine, input, revision, refresh]);

  const type = (text) => {
    recall.current = 0;
    setActive(-1);
    setIsOpen(true);
    setInput(text);
  };

  const runNow = async (line) => {
    const { setState } = useConsoleSessionStore;
    const module = await load();
    if (!module) {
      STREET.notify.errorMessage(
        'Could not load the Console commands. 3DStreet may have been updated: save your work, then reload the page.'
      );
      setInput((current) => current || line);
      return;
    }
    const message = {
      type: 'handCommand',
      id: messageId(),
      timestamp: new Date(),
      input: line,
      status: 'running'
    };
    // Before running it, so the edit's pill comes after the line that made it.
    setState(({ messages, recentCommands }) => {
      // With the slash, it stays a command if the assistant is turned on.
      const recent = line.startsWith('/') ? line : `/${line}`;
      return {
        messages: [...messages, message],
        recentCommands: [
          ...recentCommands.filter((other) => other !== recent),
          recent
        ].slice(-MAX_RECALL)
      };
    });
    const { panel, snapshot, isIncomplete, ...result } = await module.runLine(
      line,
      { currentUser }
    );
    posthog.capture('console_command', { type: result.type, ok: result.ok });
    refresh();
    setState(({ messages }) => ({
      messages: messages.flatMap((other) => {
        if (other.id !== message.id) return [other];
        // Nothing went wrong, there is just more to type: the line under the
        // suggestions says what. `panel`: the Console answers itself.
        if (panel || isIncomplete) return [];
        const done = {
          ...message,
          status: result.ok ? 'done' : 'failed',
          text: result.text,
          choices: result.choices
        };
        if (!snapshot) return [done];
        return [
          done,
          {
            type: 'snapshot',
            id: messageId(),
            caption: result.text,
            imageData: snapshot,
            timestamp: new Date()
          }
        ];
      })
    }));
    // A line that didn't work comes back to be fixed, unless they typed on.
    if (!result.ok) setInput((current) => current || line);
    if (isIncomplete) setIsOpen(true);
    if (panel) onPanelAction(panel, line);
  };

  const run = (line) => {
    if (!line.trim()) return;
    recall.current = 0;
    setActive(-1);
    setIsOpen(false);
    setInput('');
    const own = OWN_COMMAND.exec(line.trim());
    if (own) {
      onPanelAction({ type: own[1].toLowerCase() }, line);
      return;
    }
    queue = queue.then(() => runNow(line.trim()));
  };

  /** Take a suggestion; a complete one runs unless `fillOnly`. */
  const accept = (suggestion, { fillOnly = false } = {}) => {
    if (suggestion.kind === 'hint') return;
    if (suggestion.final && !fillOnly) run(suggestion.text);
    else type(suggestion.text);
  };

  /** A line offered elsewhere (an answer's choice, the help card). */
  const take = (line) => (/\s$/.test(line) ? type(line) : run(line));

  /** Handles a key in the input; true when it did. */
  const onKey = (event) => {
    if (event.nativeEvent?.isComposing) return false;
    const { key } = event;
    const recent = useConsoleSessionStore.getState().recentCommands;
    const isPlain = !event.shiftKey && !event.altKey && !event.metaKey;
    if (
      key === 'ArrowUp' &&
      isPlain &&
      active < 0 &&
      recent.length &&
      (!input || recall.current)
    ) {
      recall.current = Math.min(recall.current + 1, recent.length);
      setIsOpen(true);
      setInput(recent.at(-recall.current));
      return true;
    }
    if (key === 'ArrowDown' && isPlain && recall.current) {
      recall.current -= 1;
      setInput(recall.current ? recent.at(-recall.current) : '');
      return true;
    }
    if (!isHandLine) return false;
    if (key === 'ArrowDown' && isPlain && !isOpen) {
      load();
      setIsOpen(true);
      return true;
    }
    if (key === 'Enter' && !event.shiftKey) {
      if (suggestions[active]) accept(suggestions[active]);
      else run(input);
      return true;
    }
    if (!isOpen) return false;
    if (key === 'Escape') {
      setActive(-1);
      setIsOpen(false);
      return true;
    }
    if (!suggestions.length || !isPlain) return false;
    if (key === 'Tab') {
      // Nothing typed: Tab moves on through the page, as ever.
      if (active < 0 && !input) return false;
      accept(suggestions[Math.max(active, 0)], { fillOnly: true });
      return true;
    }
    if (key === 'ArrowDown') {
      setActive((active + 1) % suggestions.length);
      return true;
    }
    if (key === 'ArrowUp') {
      setActive(active <= 0 ? suggestions.length - 1 : active - 1);
      return true;
    }
    return false;
  };

  return {
    isHandLine,
    suggestions,
    preview,
    active,
    load,
    type,
    run,
    take,
    accept,
    onKey,
    open: () => setIsOpen(true),
    close: () => setIsOpen(false)
  };
}
