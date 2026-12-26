/**
 * Whether the Console's Gemini assistant runs as an agent (a loop over the
 * full tool set) or as the older one-shot assistant.
 *
 * The agent is on everywhere. `?agent=off` brings the older one back for this
 * page load (docs/console-agent.md).
 */
export function isConsoleAgentEnabled(search = window.location.search) {
  const param = new URLSearchParams(search).get('agent');
  return param !== 'off' && param !== 'false';
}
