/* global STREET */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// #2224: where a tool call's edits stand with the cloud, and the editor
// notices a tool call raised, through the shared MCP executor
// (callToolAsMCPContent), the real commands, guard and History.

const { mountPlacementScene, entityIn } =
  await import('../groups/_placementHarness.js');
const { createPersistenceTracker, scenePersistence } =
  await import('@/editor/lib/scenePersistence.js');
const { callToolAsMCPContent } = await import('@/editor/lib/mcp/dispatch.js');
const { withEditorNotices, NOTICE_EVENT } =
  await import('@/editor/lib/mcp/editorNotices.js');

const SQUARE = [
  [0, 0, 10],
  [10, 0, 0],
  [0, 0, -10],
  [-10, 0, 0]
];

describe('the persistence tracker', () => {
  let t;
  let clock;
  const ctx = {
    sceneId: 'scene-1',
    sceneUrl: 'https://3dstreet.app/scenes/scene-1',
    canSaveInPlace: true,
    signedIn: true,
    saveMode: 'own'
  };
  beforeEach(() => {
    clock = 1_000_000;
    t = createPersistenceTracker({ now: () => clock });
  });

  it('is unsaved without a cloud scene this tab can save, whatever was edited (fails if a new scene reads as saved)', () => {
    t.noteEdit();
    expect(t.describe({ ...ctx, sceneId: null })).toMatchObject({
      status: 'unsaved',
      unsavedEdits: 1
    });
    expect(
      t.describe({ ...ctx, canSaveInPlace: false, saveMode: 'copy' })
    ).toMatchObject({ status: 'unsaved' });
    expect(
      t.describe({ ...ctx, sceneId: null, signedIn: false }).guidance
    ).toMatch(/sign in/);
  });

  it('goes pending on an edit, saving while a write is in flight, confirmed once it lands (fails if an edit during the write is counted as saved)', () => {
    expect(t.describe(ctx).status).toBe('confirmed');
    t.noteEdit();
    expect(t.describe(ctx)).toMatchObject({
      status: 'pending',
      unsavedEdits: 1
    });
    const token = t.beginSave();
    expect(t.describe(ctx).status).toBe('saving');
    t.noteEdit(); // an edit while the write is in flight
    t.endSave(token, { sceneId: 'scene-1' });
    expect(t.describe(ctx)).toMatchObject({
      status: 'pending',
      unsavedEdits: 1,
      lastAttempt: 'saved',
      lastSavedAt: new Date(clock).toISOString()
    });
    t.endSave(t.beginSave(), { sceneId: 'scene-1' });
    expect(t.describe(ctx)).toMatchObject({
      status: 'confirmed',
      unsavedEdits: 0
    });
  });

  it('reports a failed write until one succeeds, with the error and recovery guidance (fails if a failure reads as pending or saved)', () => {
    t.noteEdit();
    t.endSave(t.beginSave(), { error: new Error('permission-denied') });
    const failed = t.describe(ctx);
    expect(failed).toMatchObject({
      status: 'failed',
      unsavedEdits: 1,
      lastError: 'permission-denied'
    });
    expect(failed.guidance).toMatch(/Do not close or reload/);
    t.endSave(t.beginSave(), { sceneId: 'scene-1' });
    expect(t.describe(ctx)).toMatchObject({
      status: 'confirmed',
      lastError: null
    });
  });

  it('treats a declined save as changing nothing, and a cleared history as a fresh scene', () => {
    t.noteEdit();
    t.endSave(t.beginSave(), {});
    expect(t.describe(ctx)).toMatchObject({
      status: 'pending',
      lastAttempt: 'skipped'
    });
    // A skipped save must not mask a previous failed save.
    t.endSave(t.beginSave(), { error: new Error('network') });
    t.endSave(t.beginSave(), {});
    expect(t.describe(ctx)).toMatchObject({
      status: 'failed',
      lastError: 'network'
    });
    // Stale saves started before reset() must not pollute the newly loaded scene.
    t.noteEdit();
    t.noteEdit();
    const staleSuccess = t.beginSave();
    const staleFailure = t.beginSave();
    t.reset();
    t.endSave(staleFailure, { error: new Error('old-scene-err') });
    t.endSave(staleSuccess, { sceneId: 'scene-old' });
    t.noteEdit();
    expect(t.describe(ctx)).toMatchObject({
      status: 'pending',
      unsavedEdits: 1,
      lastError: null
    });
    t.reset();
    expect(t.describe(ctx)).toMatchObject({
      status: 'confirmed',
      unsavedEdits: 0
    });
  });
});

describe('editor notices', () => {
  it('collects the toasts shown while a call runs, once each, as plain text', async () => {
    const shout = (type, message) =>
      window.dispatchEvent(
        new CustomEvent(NOTICE_EVENT, { detail: { type, message } })
      );
    shout('info', 'before');
    const { value, notices } = await withEditorNotices(async () => {
      shout('info', 'Added <b>here</b>');
      shout('info', 'Added <b>here</b>');
      shout('warning', 'Careful');
      return 7;
    });
    shout('info', 'after');
    expect(value).toBe(7);
    expect(notices).toEqual([
      { type: 'info', message: 'Added here' },
      { type: 'warning', message: 'Careful' }
    ]);
  });
});

describe('a tool call through the MCP executor', () => {
  let scene;
  let observer;
  let sceneId;
  let authorId;
  beforeEach(() => {
    scene = mountPlacementScene();
    // The notify component announces every toast it shows (notify.js).
    for (const [method, type] of [
      ['warningMessage', 'warning'],
      ['infoMessage', 'info'],
      ['errorMessage', 'error'],
      ['successMessage', 'success']
    ]) {
      scene.notify[method].mockImplementation((message) =>
        window.dispatchEvent(
          new CustomEvent(NOTICE_EVENT, { detail: { type, message } })
        )
      );
    }
    sceneId = null;
    authorId = null;
    STREET.utils = {
      getCurrentSceneId: () => sceneId,
      getAuthorId: () => authorId
    };
    globalThis.AFRAME.components.shape = {
      isSingleProperty: false,
      schema: {}
    };
    scenePersistence.reset();
    // As A-Frame does, a created entity sends `loaded` once it is ready (a
    // batch waits for it).
    observer = new MutationObserver((records) =>
      records.forEach((r) =>
        r.addedNodes.forEach((n) => {
          if (n.isEntity) {
            queueMicrotask(() => n.dispatchEvent(new Event('loaded')));
          }
        })
      )
    );
    observer.observe(scene.root, { childList: true, subtree: true });
  });
  afterEach(() => {
    observer.disconnect();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const texts = (content) => content.map((c) => c.text);

  it('returns a refusal with the notice the editor showed (fails if the agent gets the error but not the notice, or success)', async () => {
    const street = entityIn(scene.root, { id: 'street' });
    globalThis.AFRAME.components['managed-street'] = {
      isSingleProperty: false,
      schema: {}
    };
    street.setAttribute('managed-street', '');
    street.setAttribute('data-transform-no-scale', '');
    const call = callToolAsMCPContent('entityUpdate', {
      entityId: 'street',
      component: 'scale',
      value: '2 2 2'
    });
    await expect(call).rejects.toThrow(
      /entityupdate refused: Scaling is not available[\s\S]*editorNotices[\s\S]*"type":"warning"/
    );
    expect(street.object3D.scale.toArray()).toEqual([1, 1, 1]);
  });

  it('tells the agent when shapes went outside the group the user has open', async () => {
    entityIn(scene.root, { id: 'proposed', cls: 'user-group' });
    scene.openGroups('proposed');
    const content = await callToolAsMCPContent(
      'shapeCreate',
      { closed: true, vertices: SQUARE },
      {}
    );
    expect(JSON.parse(texts(content)[0]).placementNote).toMatch(
      /group "proposed" \(proposed\) is open[\s\S]*parentId "proposed"/
    );
  });

  it('makes a top-level group without telling the user it missed the open group (the blue notice from #2224; fails if groupCreate is placed by the open group)', async () => {
    entityIn(scene.root, { id: 'existing', cls: 'user-group' });
    // Selecting a shape inside a group opens that group.
    scene.openGroups('existing');
    const content = await callToolAsMCPContent(
      'groupCreate',
      { name: 'Proposed' },
      {}
    );
    const group = JSON.parse(texts(content)[0]);
    expect(document.getElementById(group.groupId).parentElement.id).toBe(
      'street-container'
    );
    expect(scene.notify.infoMessage).not.toHaveBeenCalled();
    expect(texts(content).some((t) => t.startsWith('editorNotices'))).toBe(
      false
    );
  });

  it('returns a notice shown during a successful call with its result', async () => {
    const { value, notices } = await withEditorNotices(async () => {
      STREET.notify.infoMessage('Partly done');
      return 'ok';
    });
    expect([value, notices]).toEqual([
      'ok',
      [{ type: 'info', message: 'Partly done' }]
    ]);
  });

  it('ends a mutation with its persistence: unsaved and a save-first nudge on a new scene, none for a dry run', async () => {
    const content = await callToolAsMCPContent(
      'shapeCreate',
      { closed: true, vertices: SQUARE },
      { currentUser: { uid: 'u1' } }
    );
    const lines = texts(content);
    const persistence = lines.find((t) => t.startsWith('persistence: '));
    expect(JSON.parse(persistence.slice('persistence: '.length))).toMatchObject(
      { status: 'unsaved', unsavedEdits: 1, sceneUrl: null }
    );
    expect(lines.at(-1)).toMatch(/nextStep: .*Call saveScene now/);

    const dry = await callToolAsMCPContent(
      'shapeCreate',
      { closed: true, vertices: SQUARE, dryRun: true },
      { currentUser: { uid: 'u1' } }
    );
    expect(texts(dry).some((t) => /^(persistence|nextStep)/.test(t))).toBe(
      false
    );
  });

  it("reports pending on the author's saved scene, then confirmed once a write lands (fails if an edit reads as confirmed before autosave)", async () => {
    sceneId = '0f8fad5b-d9cb-469f-a165-70867728950e';
    authorId = 'u1';
    const user = { uid: 'u1' };
    const content = await callToolAsMCPContent(
      'shapeCreate',
      { closed: true, vertices: SQUARE },
      { currentUser: user }
    );
    const line = texts(content).find((t) => t.startsWith('persistence: '));
    expect(JSON.parse(line.slice(13))).toMatchObject({
      status: 'pending',
      sceneUrl: expect.stringContaining(`/scenes/${sceneId}`)
    });
    expect(texts(content).some((t) => t.startsWith('nextStep'))).toBe(false);

    scenePersistence.endSave(scenePersistence.beginSave(), { sceneId });
    const info = JSON.parse(
      texts(await callToolAsMCPContent('getSessionInfo', {}, {}))[0]
    );
    // Signed out in this call: nothing this tab can save.
    expect(info.persistence.status).toBe('unsaved');
    const { describeSaveState } =
      await import('@/editor/lib/mcp/sceneTools.js');
    expect(describeSaveState(user).persistence).toMatchObject({
      status: 'confirmed',
      unsavedEdits: 0
    });
  });
});
