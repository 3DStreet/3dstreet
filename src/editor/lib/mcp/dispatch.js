/**
 * MCP-side JSON-RPC dispatcher.
 *
 * The relay (separate npm package, see #1582) forwards each MCP frame from
 * Claude verbatim over the local WebSocket. This module unwraps the
 * envelope and routes:
 *
 *   - `tools/list`  → registry tools + MCP-only read tools
 *   - `tools/call`  → registry's `dispatchToolCall` for command-backed
 *                     tools, or local handler for an MCP read tool
 *
 * Result shape mirrors the MCP spec so the relay is a pure pipe — the
 * browser produces the same `{ content: [{ type: 'text', text: ... }] }`
 * envelope Claude expects.
 *
 * Frames are intentionally transport-agnostic. The same envelope flows
 * over localhost today and could flow over a hosted relay tomorrow (open
 * Q #6 in the design doc) without per-transport branching here.
 */

import { getToolDefinitions, dispatchToolCall } from '../commands/registry.js';
import { mcpReadTools } from './readTools.js';
import { mcpSceneTools, persistenceLines } from './sceneTools.js';
import { mcpCameraTools } from './cameraTools.js';
import { mcpShotTools } from './shotTools.js';
import { mcpRenderTools, RENDER_TOOL_NAMES } from './renderTools.js';
import {
  mcpStreetPhotoTools,
  STREET_PHOTO_TOOL_NAMES
} from './streetPhotoTools.js';
import { entityBatchTools } from '../commands/entityBatchTools.js';
import { assertToolAllowed } from '../viewOnlyTools.js';
import { noticesText, withEditorNotices } from './editorNotices.js';
import useStore from '@/store';

// Modals that merely greet the user and would hide what an agent is doing.
// Anything else (payment, profile, share…) is deliberate and stays open.
const GREETING_MODALS = ['new', 'intro'];
let revealedAgentActivity = false;

/**
 * First remote tool call of the session: dismiss a greeting modal (the
 * "Create a New Scene" dialog shown on a bare load) and switch the right
 * panel to the Console tab so the user can watch the agent's calls stream
 * in. Once per page load — after that the user owns the UI.
 */
function revealAgentActivity() {
  if (revealedAgentActivity) return;
  revealedAgentActivity = true;
  try {
    const {
      modal,
      setModal,
      setRightPanelTab,
      panelsVisible,
      setPanelsVisible
    } = useStore.getState();
    if (GREETING_MODALS.includes(modal)) setModal(null);
    if (!panelsVisible) setPanelsVisible(true);
    setRightPanelTab('console');
  } catch (err) {
    console.warn('[mcp] could not reveal agent activity:', err);
  }
}

// name → { source: 'registry' | 'read', handler? }. Built lazily on first
// frame so the registry has finished initializing.
let toolIndex = null;

function buildToolIndex() {
  const index = new Map();
  for (const tool of getToolDefinitions()) {
    index.set(tool.name, { source: 'registry', definition: tool });
  }
  for (const tool of [
    ...mcpReadTools,
    ...mcpSceneTools,
    ...mcpCameraTools,
    ...mcpStreetPhotoTools,
    ...mcpShotTools,
    ...mcpRenderTools,
    ...entityBatchTools
  ]) {
    if (index.has(tool.name)) {
      throw new Error(
        `MCP read tool name collides with registry tool: ${tool.name}`
      );
    }
    index.set(tool.name, {
      source: 'read',
      // Read-list entries default to non-mutating; undo/redo and the scene
      // persistence tools opt in so the read-only gate blocks them.
      mutating: !!tool.mutating,
      consequential: !!tool.consequential,
      definition: {
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema
      },
      handler: tool.handler
    });
  }
  return index;
}

function ensureIndex() {
  if (!toolIndex) toolIndex = buildToolIndex();
  return toolIndex;
}

/**
 * Returns the unified MCP tool list (registry + reads) as plain JSON
 * Schema, ready to put inside a `tools/list` result.
 */
export function listMCPTools() {
  return Array.from(ensureIndex().values()).map((entry) => entry.definition);
}

/**
 * WebMCP `ToolAnnotations` for one tool (spec draft 2026-12-10):
 *   - readOnlyHint: the tool does not change the scene. Same rule as the
 *     read-only gate below, so the two can never disagree.
 *   - consequentialHint: effects beyond the undoable scene (cloud writes,
 *     discarding unsaved work), so a browser agent may confirm first.
 * Kept out of `listMCPTools()` on purpose: the relay serves those
 * definitions as MCP, whose annotation vocabulary differs.
 */
export function getWebMCPAnnotations(toolName) {
  const entry = ensureIndex().get(toolName);
  if (!entry) return {};
  const isMutating = entry.source === 'registry' || entry.mutating;
  return {
    readOnlyHint: !isMutating,
    consequentialHint: !!entry.consequential
  };
}

/**
 * Wrap a handler return into the MCP `content` array. JSON-stringifies
 * non-string returns; takeSnapshot's image gets a dedicated content type
 * so Claude can see the picture instead of a base64 wall of text.
 */
function imageBlock(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/.exec(
    dataUrl || ''
  );
  return match
    ? { type: 'image', data: match[2], mimeType: match[1] }
    : { type: 'text', text: '[image data unavailable]' };
}

/**
 * captureView: one labelled image block per pass, then every other field
 * (pose, output, readiness, per-pass control points) as one JSON block.
 */
function captureContent(value) {
  const content = [];
  if (value.caption) content.push({ type: 'text', text: value.caption });
  const passes = value.passes.map((pass, index) => {
    content.push({
      type: 'text',
      text: `pass ${index + 1}/${value.passes.length}: ${pass.layers}`
    });
    content.push(imageBlock(pass.imageData));
    const { imageData, ...rest } = pass;
    return {
      ...rest,
      approxBytes: Math.round(((imageData || '').length - 23) * 0.75)
    };
  });
  const { caption, ...metadata } = value;
  content.push({
    type: 'text',
    text: JSON.stringify({ ...metadata, passes }, null, 2)
  });
  return content;
}

function toMCPContent(toolName, value) {
  if (toolName === 'captureView' && value && Array.isArray(value.passes)) {
    return captureContent(value);
  }
  // A finished render: one labelled image block each, then the status.
  if (
    RENDER_TOOL_NAMES.includes(toolName) &&
    Array.isArray(value?.images) &&
    value.metadata
  ) {
    const content = [];
    for (const image of value.images) {
      content.push({ type: 'text', text: image.label });
      content.push(imageBlock(image.imageData));
    }
    content.push({
      type: 'text',
      text: JSON.stringify(value.metadata, null, 2)
    });
    return content;
  }
  // takeSnapshot, captureShot, street photos and the render requests: caption, image, metadata.
  if (
    (toolName === 'takeSnapshot' ||
      toolName === 'captureShot' ||
      STREET_PHOTO_TOOL_NAMES.includes(toolName) ||
      (RENDER_TOOL_NAMES.includes(toolName) && value?.metadata)) &&
    value &&
    value.imageData
  ) {
    const dataUrl = value.imageData;
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/.exec(dataUrl);
    const content = [];
    if (value.caption) {
      content.push({ type: 'text', text: value.caption });
    }
    if (match) {
      content.push({
        type: 'image',
        data: match[2],
        mimeType: match[1]
      });
    } else {
      content.push({ type: 'text', text: '[snapshot data unavailable]' });
    }
    if (value.metadata) {
      content.push({
        type: 'text',
        text: JSON.stringify(value.metadata, null, 2)
      });
    }
    return content;
  }
  if (value === undefined || value === null) {
    return [{ type: 'text', text: '' }];
  }
  if (typeof value === 'string') {
    return [{ type: 'text', text: value }];
  }
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }];
}

/**
 * Execute one tool and wrap its return as an MCP content array. Shared by
 * the WebSocket relay path (`handleFrame` below), the in-browser WebMCP path
 * (`useWebMCP`) and the Console's own agent (`lib/agent/consoleAgent.js`), so
 * all three stay behavior-identical — including the read-only gate.
 * `ctx.omitPersistence` leaves out the save status and nudge: the Console's
 * user is in the editor, sees the save state, and saves when they want to. Throws on unknown tool, read-only block,
 * or handler failure; the caller owns the transport-specific error shape.
 */
const NO_SAVE_NUDGE = new Set([
  'saveScene',
  'loadScene',
  'undo',
  'redo',
  'takeSnapshot',
  // Render requests change the user's gallery and tokens, not the scene.
  ...RENDER_TOOL_NAMES
]);

export async function callToolAsMCPContent(toolName, args, ctx = {}) {
  revealAgentActivity();
  let value;
  let notices;
  try {
    ({ value, notices } = await withEditorNotices(() =>
      callTool(toolName, args, ctx.currentUser, { readOnly: !!ctx.readOnly })
    ));
  } catch (error) {
    // A refusal or failure the editor also told the user about: the agent
    // gets the same words with the error.
    const text = noticesText(error?.notices);
    if (text && error instanceof Error) error.message += `\n${text}`;
    throw error;
  }
  const content = toMCPContent(toolName, value);
  const noticeBlock = noticesText(notices);
  if (noticeBlock) content.push({ type: 'text', text: noticeBlock });
  // Where the edits stand with the cloud, on every mutation that is not
  // itself persistence, plus a save nudge while nothing is being autosaved
  // (#2224). A dry run changes nothing, so it gets neither.
  const entry = ensureIndex().get(toolName);
  const isMutating = entry.source === 'registry' || entry.mutating;
  if (
    isMutating &&
    !ctx.omitPersistence &&
    !NO_SAVE_NUDGE.has(toolName) &&
    !args?.dryRun
  ) {
    for (const text of persistenceLines(ctx.currentUser)) {
      content.push({ type: 'text', text });
    }
  }
  return content;
}

async function callTool(toolName, args, currentUser, options = {}) {
  const entry = ensureIndex().get(toolName);
  if (!entry) {
    const err = new Error(`Unknown tool: ${toolName}`);
    err.code = -32601;
    throw err;
  }
  if (options.readOnly) {
    // The registry contains only mutating tools today (every llmTool is a
    // command). Read-list entries are non-mutating unless flagged.
    const isMutating = entry.source === 'registry' || entry.mutating;
    if (isMutating) {
      const err = new Error(`Read-only mode: ${toolName} blocked`);
      err.code = -32000;
      throw err;
    }
  }
  if (entry.mutating) assertToolAllowed(toolName);
  if (entry.source === 'read') {
    return await entry.handler(args || {}, currentUser);
  }
  return await dispatchToolCall(toolName, args || {}, currentUser);
}

const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: '3dstreet-browser', version: '0.1.0' };

/**
 * Top-level frame handler. Returns the JSON-RPC reply to send back over
 * the WebSocket, or `null` for notifications (no reply expected).
 *
 * @param {object} frame  Parsed JSON-RPC 2.0 frame from the relay.
 * @param {object} ctx    { currentUser, readOnly }.
 */
export async function handleFrame(frame, ctx = {}) {
  const { id, method, params } = frame;
  const isNotification = id === undefined || id === null;

  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message, data) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data ? { data } : {}) }
  });

  try {
    switch (method) {
      case 'initialize': {
        if (isNotification) return null;
        return reply({
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO
        });
      }
      case 'ping': {
        if (isNotification) return null;
        return reply({});
      }
      case 'tools/list': {
        if (isNotification) return null;
        return reply({ tools: listMCPTools() });
      }
      case 'tools/call': {
        if (!params || typeof params.name !== 'string') {
          return fail(-32602, 'tools/call requires params.name');
        }
        const content = await callToolAsMCPContent(
          params.name,
          params.arguments,
          { currentUser: ctx.currentUser, readOnly: ctx.readOnly }
        );
        if (isNotification) return null;
        return reply({ content });
      }
      default: {
        if (isNotification) return null;
        return fail(-32601, `Method not found: ${method}`);
      }
    }
  } catch (err) {
    if (isNotification) {
      console.error('[mcp] notification handler failed:', err);
      return null;
    }
    const code = typeof err.code === 'number' ? err.code : -32000;
    return fail(code, err.message || String(err));
  }
}
