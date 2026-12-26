/**
 * Whether the Console's Gemini assistant runs as an agent (a loop over the
 * full tool set) or as the older one-shot assistant.
 *
 * `?agent=on` / `?agent=off` decides for this page load. Without it, the agent
 * is on wherever the app talks to the staging or emulator project, and off in
 * production until it has been tried out (docs/console-agent.md).
 */
const PRODUCTION_PROJECT = 'dstreet-305604';

export function isConsoleAgentEnabled(
  search = window.location.search,
  projectId = process.env.FIREBASE_PROJECT_ID
) {
  const param = new URLSearchParams(search).get('agent');
  if (param === 'on' || param === 'true') return true;
  if (param === 'off' || param === 'false') return false;
  return !!projectId && projectId !== PRODUCTION_PROJECT;
}
