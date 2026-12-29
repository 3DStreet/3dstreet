# Status bar

One line above the action bar. On the left, what is selected; on the right, what
the mouse will do. It answers the two things new users get stuck on: which thing
is selected, and which tool is on.

- **It must be true.** The text comes from the same facts the editor acts on:
  the hovered layer is the one the hover box shows (`raycastermouseenter`, so
  the click cascade and closed groups are already resolved), the tool and gizmo
  are the action bar's. On a gizmo's handle, and while dragging one
  (`gizmohandlechange`, from `viewport.js`), it never offers to select what lies
  underneath. Change a tool, a gizmo or what a click selects, and
  update `statusFor.js` with it.
- **It never gets in the way.** Clicks pass through it. It hides while a
  tutorial runs, on narrow windows and on touch screens.

## Code

| File                                                    | What it holds                                   |
| ------------------------------------------------------- | ----------------------------------------------- |
| `src/editor/components/elements/StatusBar/statusFor.js` | Which text applies (pure)                       |
| `src/editor/components/elements/StatusBar/`             | The line and its texts, rendered by `ActionBar` |
| `src/editor/lib/statusBar/statusBarStore.js`            | Whether it shows, and the group                 |

## Who sees it

Half of the devices that never opened 3DStreet before, picked by a coin of its
own, so its effect can be told apart from the tutorial's. Every event carries
`status_bar_group` (`status-bar`, `control` or `returning`). Anyone can turn it
on or off in View → Show Status Bar; that sends `status_bar_toggled`, and the
choice wins over the group.
