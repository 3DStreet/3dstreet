# View-only editor (#2196)

A scene the user can't save opens in the editor **view-only**: they look
around, select, inspect, play, share and copy, and nothing in the scene can be
changed. There are never local changes that can't be saved.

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

"Make a copy" shows only when `canCopyScene()` allows it, "Open another scene"
always. `ViewOnlyBar` (`src/editor/components/elements/ViewOnlyBar/`) starts
and stops the team edit lock, writes the reason to `store.viewOnly` and is the
one bar that explains it. Everything else reads the store. `newScene()` clears
it, so the commands a scene loader runs are not refused.

`acquiring` counts because getting the lock may reload the scene. It doesn't
right after this tab created or moved the scene into the team
(`store.lockExpectedFor`): the user is mid-edit and nobody else can hold it.

It applies only while the editor is open (`isEditingBlocked()`). Playing and
Visitor Build change the live scene of anybody, never the saved one.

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
