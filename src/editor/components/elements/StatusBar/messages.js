import { defineMessages } from 'react-intl';

export const statusMessages = defineMessages({
  label: { id: 'statusBar.label', defaultMessage: 'Status bar' },
  showStatusBar: {
    id: 'appMenu.view.showStatusBar',
    defaultMessage: 'Show Status Bar'
  },
  nothing: { id: 'statusBar.nothing', defaultMessage: 'Nothing selected' }
});

// `name` is the layer under the mouse.
export const actions = defineMessages({
  idle: {
    id: 'statusBar.idle',
    defaultMessage:
      'Click something to select it. Right-drag or Shift-drag to look around.'
  },
  clickSelect: {
    id: 'statusBar.clickSelect',
    defaultMessage: 'Click to select {name}'
  },
  clickOpenGroup: {
    id: 'statusBar.clickOpenGroup',
    defaultMessage: 'Click to open {name}'
  },
  dragEasy: {
    id: 'statusBar.dragEasy',
    defaultMessage: 'Drag the yellow handle to move it, the ring to turn it'
  },
  dragTranslate: {
    id: 'statusBar.dragTranslate',
    defaultMessage: 'Drag an arrow to move it'
  },
  dragRotate: {
    id: 'statusBar.dragRotate',
    defaultMessage: 'Drag a ring to turn it'
  },
  dragScale: {
    id: 'statusBar.dragScale',
    defaultMessage: 'Drag a handle to resize it'
  },
  dragLane: {
    id: 'statusBar.dragLane',
    defaultMessage: 'Drag an edge of the lane to change its width'
  },
  release: {
    id: 'statusBar.release',
    defaultMessage: 'Release to finish'
  },
  fixed: {
    id: 'statusBar.fixed',
    defaultMessage: "This layer can't be moved"
  },
  hand: {
    id: 'statusBar.hand',
    defaultMessage:
      'Hand tool: drag to move the view, right-drag or Shift-drag to turn it'
  },
  shape: {
    id: 'statusBar.shape',
    defaultMessage: 'Shape tool: click to add points, Enter to finish'
  }
});
