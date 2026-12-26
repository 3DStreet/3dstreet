# View-only editor (#2196)

A scene the user can't save can't be changed, so there are never local changes
that can't be saved. What they see depends on whether that will pass:

- **They can't edit it** (someone else's scene, signed out, a team viewer, an
  inactive team): the **viewer**, never the editor. Its header has the File,
  View and Help menus and says why they can't edit, and _Make a copy_ takes the
  place of _Edit_ where copying is allowed. No panels, no Edit menu.
- **A teammate is editing it** (`locked`, `acquiring`): the **editor**, grayed
  out, with a bar on top. Editing comes back by itself.

`ViewOnlyBar` moves the user between the two (`isWaitingToEdit()` tells them
apart): into the viewer when they can't edit, back into the editor when they
can, because they signed in as the author, made a copy, or opened a scene of
their own. An author who chose the viewer stays there, and an embed never opens
the editor. File > New opens the editor itself (`openEditorForNewScene`).

## One source

`viewOnlyReason(currentUser)` (`src/editor/lib/sceneAccess.js`) turns
`sceneSaveMode()` into a reason, or `null` when the scene is editable:

| Reason          | When                                            | Next step offered             |
| --------------- | ----------------------------------------------- | ----------------------------- |
| `signed-out`    | signed out, on anyone's saved scene             | Make a copy (signs in first)  |
| `other-scene`   | someone else's scene                            | Make a copy                   |
| `own-only`      | the team limits members to scenes they created  | Make a copy                   |
| `team-viewer`   | viewer on the team                              | Make a copy, where allowed    |
| `team-inactive` | the team's plan is inactive                     | Open another scene            |
| `locked`        | a teammate is editing                           | waits; managers can take over |
| `acquiring`     | getting the edit lock (shown after 1.5 seconds) | none                          |

"Make a copy" shows only when `canCopyScene()` allows it; other scenes are
opened from the File menu, or from the bar. `ViewOnlyBar` (`src/editor/components/elements/ViewOnlyBar/`) starts
and stops the team edit lock, writes the reason to `store.viewOnly` and is the
one bar that explains a teammate's lock; the viewer's header (`Toolbar.jsx`,
`AppMenu` with `isViewer`) explains the rest. Everything else reads the store. `newScene()` clears
it, so the commands a scene loader runs are not refused.

`acquiring` counts because getting the lock may reload the scene. It doesn't
right after this tab created or moved the scene into the team
(`store.lockExpectedFor`): the user is mid-edit and nobody else can hold it.

Commands are refused only while the editor is open (`isEditingBlocked()`). Playing and
Visitor Build change the live scene of anybody, never the saved one.

Playing changes the live scene, so anything that copies or exports it from the
viewer calls `endPlay()` first (`src/editor/lib/copyScene.js`). Saves run in
`SceneSaver`, mounted in both modes; the `Save` button only shows the state.
Autosave runs in the editor only.

## Adding an editing control

1. **Gray it out with the reason.** `useViewOnlyTip()` returns the localized
   reason or `null`: `disabled={!!tip}` and `title={tip || usualTitle}`. The
   properties panel needs nothing: `ViewOnlyGuard` blocks all of it. Mark a
   control there that only looks or navigates with `data-view-only-ok`.
2. **Commands are covered.** `Inspector.execute`, `undo` and `redo` refuse with
   a toast (`TRANSFORM_REFUSED`).
3. **Work around a command is not.** Code that uploads, spends a token, asks
   for confirmation or writes to the DOM first calls `refuseIfViewOnly()`
   before it starts. `lib/entity.jsx` and `lib/utils.js` call it as
   `AFRAME.INSPECTOR?.refuseIfViewOnly?.()`: the browser component tests import
   them and can't load the store.
4. **AI and MCP tools** go through `assertToolAllowed`
   (`src/editor/lib/viewOnlyTools.js`). A mutating tool is refused unless it is
   listed there.

Handles (gizmos, shape vertices, street nodes) follow the store in
`viewport.js`: the selection stays, the handles go and come back.

## Tests

`test/editor/sceneAccess.test.js`, `test/editor/inspectorExecute.test.js`,
`test/editor/components/ViewOnlyBar.test.jsx`, `ViewOnlyGuard.test.jsx`,
`test/editor/lib/viewport.viewOnly.test.js`, `viewOnlyTools.test.js`.
