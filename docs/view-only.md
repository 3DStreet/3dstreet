# Who gets the editor (#2196)

**If the editor is open, you can edit the scene. If you can't edit it, you are
in the viewer.** There is no editor with its tools grayed out, so an editing
control never has to ask whether the scene can be edited. Hiding the side
panels is only layout and changes nothing about this.

The editor and the viewer share one header (`SceneHeader`: logo, menus, title).
In the viewer it has no Edit menu, panel toggle or save button, and a note under
the title says whose scene it is and why it can't be edited. The top right has
Share, one next step, and the account menu:

| `viewOnly` reason | When                                           | Next step in the viewer                                         |
| ----------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| none              | the user can edit the scene                    | Edit                                                            |
| `signed-out`      | signed out, on anyone's saved scene            | Make a copy (signs in first)                                    |
| `other-scene`     | someone else's scene                           | Make a copy                                                     |
| `own-only`        | the team limits members to scenes they created | Make a copy                                                     |
| `team-viewer`     | viewer on the team                             | Make a copy, where allowed                                      |
| `team-inactive`   | the team's plan is inactive                    | none                                                            |
| `locked`          | a teammate is editing                          | Edit, disabled until they are done; Take over for team managers |
| `acquiring`       | the editor is getting the team edit lock       | none: the editor stays open for that moment                     |

While a teammate is editing, the viewer also has the editor's cloud status, labeled
_View only_, and names them under the title. Its card says the scene can be edited
when they are done and where it is saved. The scene can't be moved meanwhile: not
from the card or Share, and `orgMoveScene` refuses (`scene-locked`).

_Make a copy_ shows only when `canCopyScene()` allows it. When the author turned
copies off, the note says so.

## How it works

`viewOnlyReason(currentUser)` (`src/editor/lib/sceneAccess.js`) turns
`sceneSaveMode()` into a reason, or `null`. `EditAccess`
(`src/editor/components/elements/EditAccess/`), which draws nothing:

- writes the reason to `store.viewOnly`, where everything else reads it;
- opens the viewer when the user can't edit (`mustView()`), and the editor again
  when they can, because they signed in as the author, made a copy or opened a
  scene of their own. Someone who chose the viewer stays there, and an embed
  never opens the editor;
- holds the team edit lock while the editor is open, and only watches it
  (`watchEditLock`) while a teammate's lock keeps the user in the viewer. When
  it is free, a message says so and _Edit_ works. The editor doesn't open by
  itself and a waiting tab never takes the lock: the user may be playing, or away.
  See [team-scenes.md](team-scenes.md#the-edit-lock-one-editor-at-a-time).

File > New opens the editor itself (`openEditorForNewScene`).

## The safety net

Getting the lock can reload the scene, so for that moment (`acquiring`)
`Inspector.execute`, `undo` and `redo` refuse with a message
(`isEditingBlocked()`, `TRANSFORM_REFUSED`). It is skipped right after this tab
created the scene in the team or moved it there (`store.lockExpectedFor`):
nobody else can hold it. Automatic edits, such as an intersection settling, check
`isEditingBlocked()` and skip without a message.

AI and MCP tools go through `assertToolAllowed`
(`src/editor/lib/viewOnlyTools.js`), in the viewer too: the Console agent can
still be running when a manager takes the scene over. A tool that edits is
refused unless it is listed there.

Commands are not refused in the viewer: playing changes the live
scene of anybody, never the saved one. For the same reason, anything that copies
or exports the scene from the viewer calls `endPlay()` first
(`src/editor/lib/copyScene.js`). Saves run in `SceneSaver`, mounted in both modes;
the `Save` button only shows the state. Autosave runs in the editor only.

## Embedding

`?embed=true` is the viewer for an `<iframe>` on another site. It implies
`?viewer=true` and hides the app switcher, byline, Share, Edit and the account
menu; the play controls and Snapshot stay. Escape backs out of a hotspot and
stops play, but never opens the editor. Hosting sends no `X-Frame-Options` or
`frame-ancestors` header (`public/firebase.json`); adding one would break the
sites that frame a scene.

```html
<iframe
  src="https://3dstreet.app/scenes/SCENE_ID?embed=true"
  width="100%"
  height="600"
  allow="fullscreen; clipboard-write"
></iframe>
```

## Tests

`test/editor/components/EditAccess.test.jsx`, `test/editor/sceneAccess.test.js`,
`test/editor/inspectorExecute.test.js`, `test/editor/lib/editLock.close.test.js`,
`test/editor/lib/viewOnlyTools.test.js`.
