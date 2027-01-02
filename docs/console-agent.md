# The Console agent

The Console's assistant (Gemini, or OpenAI where it is on) works in a loop: it calls tools, sees the
results (pictures too), and goes on until the request is done. Before, it
planned every call up front, had 21 of the 66 tools and could only comment on
the outcome. ChatGPT over [WebMCP](webmcp.md) brings its own loop, which is
why the same editor gave it far better results.

## Turning it off

The agent is on everywhere (`agentFlag.js`). `?agent=off` brings the older
one-shot assistant back for a page load; it is still in `AIChatPanel.jsx`.
Delete that path once the agent has proved itself in production.

**Deploy the function first.** The loop needs the `generateEditorChat` of the
same version; an older one answers "Message is required". `deploy:staging`
deploys hosting only.

## Models

`public/functions/ai-chat-models.js` lists the models the agent may run on. The
client names one by id, and the proxy refuses anything else: a client that could
name any model caused the June 2026 billing incident. Never add an image model.

| Model            | Provider               | On offer                                  |
| ---------------- | ---------------------- | ----------------------------------------- |
| Gemini 3.8 Flash | Vertex AI              | Always; the default                       |
| GPT-6.1 Terra    | OpenAI (Responses API) | When the secret `OPEN_AI_API_KEY` is real |
| GPT-6.2 Sol      | OpenAI (Responses API) | When the secret `OPEN_AI_API_KEY` is real |

**Every project needs the secret**, or `generateEditorChat` does not deploy. To
keep OpenAI off, set it to `off`; only a value starting with `sk-` turns the
models on. After changing it, deploy the function again.

```bash
cd public && firebase functions:secrets:set OPEN_AI_API_KEY --project dev-3dstreet
```

- `mode: 'usage'` returns the models on offer. With more than one, the Console
  shows a picker (`AssistantModelPicker.jsx`); the pick stays in the browser
  (`agentModels.js`). A pick no longer on offer falls back to the first model.
- **One model per run.** The next request may use another, which then gets only
  the words of the conversation (`wordsOnly`): one model's reasoning state is
  useless to another, or refused.
- **The browser knows one transcript shape, Gemini's.** `ai-chat-openai.js`
  translates it both ways. What has no place in it (encrypted reasoning, message
  phase, the exact argument text) rides in a part's `openai` field and comes
  back unchanged. The whitelist passes each provider only its own state.
- The system prompt goes to OpenAI as the first developer message: from GPT-6.2
  on, `instructions` is never billed at the cached price.
- OpenAI gets `store: false` and a hash of the uid as `safety_identifier`.
- The one-shot assistant (`?agent=off`) stays on Gemini.

**Before turning OpenAI on in production:** its
[under-18 guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance)
asks for suitable filters, disclosures and monitoring, and zero data retention
before any personal data of under-13s is processed. OpenAI must approve zero data
retention; `store: false` is not the same thing.

## How a run goes

| File (`src/editor/lib/agent/`) | Job                                                               |
| ------------------------------ | ----------------------------------------------------------------- |
| `consoleAgent.js`              | One run: request, tools, approvals, chat messages, log, telemetry |
| `agentLoop.js`                 | The loop, its limits and how it ends. No editor or UI in it       |
| `agentContents.js`             | The transcript, kept within a budget                              |
| `agentModels.js`               | Which model runs: what is on offer and the user's pick            |
| `agentPrompt.js`               | System prompt: how to work and the scene's conventions            |
| `agentAssets.js`               | Waits for models before a picture (else it shows ghost boxes)     |
| `agentImages.js`               | Shrinks tool pictures to fit the proxy                            |

The loop runs in the browser because the tools act on the live scene. Each step
sends the whole transcript to `generateEditorChat` (`mode: 'agent'`), which
stays stateless and rebuilds every part from a whitelist
(`public/functions/ai-chat-contents.js`).

- **Model turns go back exactly as they came.** Gemini 3 answers 400 when a
  thought signature is missing or changed; OpenAI's reasoning works likewise. Only our own turns are ever trimmed.
- **Every function call is answered**, all in the next user turn, in order,
  also when the user stops the run.
- **`fileData` must never pass the proxy**: our service account would read
  whatever Cloud Storage file the caller names.
- **Tool schemas use `parametersJsonSchema`** (standard JSON Schema, as
  `@google/genai`'s MCP adapter does), preserving `oneOf` unions, non-string
  enums, and parameterless tools (`properties: {}`) without OpenAPI-subset
  rejections. `consoleAgent.test.js` checks the whole tool set.
- `loadScene` is left out: loading a scene ends the console session.

## Limits

| What                 | Value                     | Where               |
| -------------------- | ------------------------- | ------------------- |
| Steps per run        | 25, plus a closing answer | `agentLoop.js`      |
| Working time per run | 6 minutes                 | `agentLoop.js`      |
| Tokens per run       | 2 million                 | `agentLoop.js`      |
| Same call failing    | 3 times                   | `agentLoop.js`      |
| Steps per user       | 40 a minute               | `ai-chat-proxy.js`  |
| Steps per user a day | Free 50, Pro 125, Max 500 | `ai-chat-limits.js` |
| Extra to finish      | 10 steps                  | `ai-chat-limits.js` |
| Transcript           | 200k characters, 4 images | `agentContents.js`  |

The run limits live in the client and only shape behaviour. What bounds cost is
the per-user step limit on the server, counted apart from the one-shot
assistant's. Team seats, team domains and Project Passes count as the plan they
give (`resolvePlanForUser`). Thinking runs at `MEDIUM` with a 16,384-token output ceiling for
agent mode (25,000 on OpenAI; `LOW` / 8,192 for one-shot chat) so spatial geometry math and
visual checks have room to reason without starving replies.

The day starts with its first step and lasts 24 hours. Every agent reply carries
the count (`dailyUsage`), and `mode: 'usage'` returns it without using a step.
The ring beside Send (`AssistantUsageRing.jsx`) shows it: amber from 80%, red
when it is used up.

A run under way when the steps run out may take up to 10 more, so it doesn't
leave a half-edited scene; the last one is a summary without tools. The card
below then follows the run. A new request is refused.

When the day's steps are used up, the proxy refuses with `details` (`reason:
'agent-daily-limit'`, plan, limits, `resetAt`) and the chat shows
`AgentLimitCard.jsx`: Free gets _Get Pro_ (the `assistant` paywall surface), a
Pro subscriber _Get Max_ (the billing portal), a team seat is sent to the
team's owner, and a Project Pass, email-domain Pro or Max only sees when the
steps are back. _Continue_ appears once there are more steps. The proxy reads
the plan afresh on every step, so a new plan counts at once.

## What the user controls

- **Stop** (in place of Send) ends the run. A tool that has begun finishes.
- **Undo all** takes back every edit since the request, including any the user
  made meanwhile. It goes away once the user edits again; the pills remain.
  Like the undo button, it does not cover what is outside the undo history
  (`setLatLon`, story edits, cloud writes).
- **Continue** after a limit, a stop or an error.
- **Saving**: the agent saves a new scene once, without asking, when it starts
  to change it; autosave then keeps the rest. It goes where the Save button
  would put it (`saveScene` in `SceneUtils.js`: the project or active team, else
  personal, which is public). Until then, each edit's result reminds the model
  to save. A question saves nothing.
- **Approval**: saving a copy of someone else's scene, and other tools marked
  `consequential`, ask first.
  Render requests keep their own approval, with the cost (#2231).
- **Read-only** in the MCP bar applies to the agent as well.
- **`/log`** downloads the session's requests, tool calls, results and how runs
  ended. No pictures and no account details, but it does hold scene content.

## Telemetry

PostHog: `ai_agent_run` per run (`ai_stop_reason`, steps, tool calls, errors,
tokens, time), `ai_agent_limit_reached`, `ai_agent_run_undone`, and `$ai_generation` per step with
`ai_step: 'agent'`, each with `$ai_model` and `$ai_provider`. Cloud Logging: `ai_chat_outcome` has `model`, `provider`, `kind: chat | agent`, and
for the agent the plan and the day's count (`tier`, `stepsToday`, `dailyLimit`).

Sentry: "Assistant daily limit reached", one issue per user and limit day, so that
each sends an email (production only: other builds have no DSN).

## Trying it out

[console-agent-qa.md](console-agent-qa.md) has the prompts with which the
agent tests this itself and reports back.
