import { defineMessages } from 'react-intl';

export const tutorialNames = defineMessages({
  basics: {
    id: 'tutorial.name.basics',
    defaultMessage: 'Getting Started'
  },
  location: {
    id: 'tutorial.name.location',
    defaultMessage: 'Add a Location'
  },
  render: {
    id: 'tutorial.name.render',
    defaultMessage: 'Capture & AI Render'
  }
});

export const stripMessages = defineMessages({
  menu: { id: 'tutorial.menu', defaultMessage: 'Tutorials' },
  progress: {
    id: 'tutorial.progress',
    defaultMessage: 'Step {step} of {total}'
  },
  skip: { id: 'tutorial.skip', defaultMessage: 'Skip tutorial' },
  close: { id: 'tutorial.close', defaultMessage: 'Close' },
  signIn: { id: 'tutorial.signIn', defaultMessage: 'Sign in' },
  signInToSave: {
    id: 'tutorial.signInToSave',
    defaultMessage: 'Sign in to save'
  },
  save: { id: 'tutorial.save', defaultMessage: 'Save' },
  shareLink: {
    id: 'tutorial.shareLink',
    defaultMessage: 'Share a link'
  },
  nextLocation: {
    id: 'tutorial.nextLocation',
    defaultMessage: 'Put it on a real street'
  },
  nextRender: {
    id: 'tutorial.nextRender',
    defaultMessage: 'Make it photorealistic'
  }
});

/** Each step's title. */
export const stepTitles = defineMessages({
  street: { id: 'tutorial.street.title', defaultMessage: 'Add a street' },
  orbit: { id: 'tutorial.orbit.title', defaultMessage: 'Look around' },
  lane: { id: 'tutorial.lane.title', defaultMessage: 'Change a lane' },
  add: { id: 'tutorial.add.title', defaultMessage: 'Add something' },
  move: { id: 'tutorial.move.title', defaultMessage: 'Move it' },
  capture: {
    id: 'tutorial.capture.title',
    defaultMessage: 'Take a snapshot'
  },
  geospatial: {
    id: 'tutorial.geospatial.title',
    defaultMessage: 'Open Geospatial'
  },
  setLocation: {
    id: 'tutorial.setLocation.title',
    defaultMessage: 'Choose a place'
  },
  baseMap: {
    id: 'tutorial.baseMap.title',
    defaultMessage: 'Try another base map'
  },
  align: {
    id: 'tutorial.align.title',
    defaultMessage: 'Line up your street'
  },
  angle: {
    id: 'tutorial.angle.title',
    defaultMessage: 'Find a good view'
  },
  openCapture: {
    id: 'tutorial.openCapture.title',
    defaultMessage: 'Open Capture & Render'
  },
  style: { id: 'tutorial.style.title', defaultMessage: 'Pick a style' },
  generate: {
    id: 'tutorial.generate.title',
    defaultMessage: 'Generate the render'
  },
  compare: {
    id: 'tutorial.compare.title',
    defaultMessage: 'Compare before and after'
  }
});

/** What to do now. Which one shows follows the editor (guidance.js). */
export const bodies = defineMessages({
  streetTab: {
    id: 'tutorial.street.tab',
    defaultMessage: 'Open the Assets tab on the left.'
  },
  streetFolder: {
    id: 'tutorial.street.folder',
    defaultMessage: 'Open the Streets folder.'
  },
  streetBack: {
    id: 'tutorial.street.back',
    defaultMessage: 'Go back to the folders and open Streets.'
  },
  streetCard: {
    id: 'tutorial.street.card',
    defaultMessage: 'Click a street to place it.'
  },
  orbit: {
    id: 'tutorial.orbit.body',
    defaultMessage:
      'Drag in the scene with the right mouse button, or hold Shift and drag.'
  },
  orbitStreetmix: {
    id: 'tutorial.orbit.streetmix',
    defaultMessage:
      'Your Streetmix street is now in 3D. To see it from every side, drag with the right mouse button, or hold Shift and drag.'
  },
  laneParking: {
    id: 'tutorial.lane.parking',
    defaultMessage: 'Click a parking lane.'
  },
  laneAny: {
    id: 'tutorial.lane.any',
    defaultMessage: 'Click a lane in the street.'
  },
  laneType: {
    id: 'tutorial.lane.type',
    defaultMessage: 'Open Type on the right and choose another, like bike-lane.'
  },
  addTab: {
    id: 'tutorial.add.tab',
    defaultMessage: 'Open the Assets tab on the left.'
  },
  addFolder: {
    id: 'tutorial.add.folder',
    defaultMessage: 'Open Vehicles, or any other folder.'
  },
  addBack: {
    id: 'tutorial.add.back',
    defaultMessage:
      'Go back to the folders and open Vehicles, or any other folder.'
  },
  addCard: {
    id: 'tutorial.add.card',
    defaultMessage: 'Click a card to place it in the scene.'
  },
  moveSelect: {
    id: 'tutorial.move.select',
    defaultMessage: 'Click the object you want to move.'
  },
  moveDrag: {
    id: 'tutorial.move.drag',
    defaultMessage: 'Drag the yellow handle to move it, or the ring to turn it.'
  },
  capture: {
    id: 'tutorial.capture.body',
    defaultMessage: 'Press Capture & Render at the top.'
  },
  geospatial: {
    id: 'tutorial.geospatial.body',
    defaultMessage: 'Click Geospatial at the top of the Scene tab.'
  },
  setLocation: {
    id: 'tutorial.setLocation.body',
    defaultMessage:
      'Use the button on the right. It takes one of your free location tokens.'
  },
  setLocationSignIn: {
    id: 'tutorial.setLocation.signIn',
    defaultMessage:
      'Maps need a free account, which comes with location tokens.'
  },
  setLocationPick: {
    id: 'tutorial.setLocation.pick',
    defaultMessage:
      'Search for your street or click the map, then press Set Location.'
  },
  baseMap: {
    id: 'tutorial.baseMap.body',
    defaultMessage:
      'Pick a different Base Map on the right to see your street in another setting.'
  },
  alignSelect: {
    id: 'tutorial.align.select',
    defaultMessage: 'Click your street to select it.'
  },
  alignDrag: {
    id: 'tutorial.align.drag',
    defaultMessage:
      'Drag the yellow handle to move the street onto the real one, and the ring to turn it.'
  },
  angle: {
    id: 'tutorial.angle.body',
    defaultMessage:
      'Drag with the right mouse button, or hold Shift and drag, until the view looks right. Street level often works best.'
  },
  openCapture: {
    id: 'tutorial.openCapture.body',
    defaultMessage: 'Press Capture & Render at the top.'
  },
  reopenCapture: {
    id: 'tutorial.reopenCapture.body',
    defaultMessage: 'Open Capture & Render again to go on.'
  },
  style: {
    id: 'tutorial.style.body',
    defaultMessage: 'Click one of the style chips on the left.'
  },
  generate: {
    id: 'tutorial.generate.body',
    defaultMessage: 'Press Generate Render. It takes about half a minute.'
  },
  generateSignIn: {
    id: 'tutorial.generate.signIn',
    defaultMessage:
      'AI renders need a free account, which comes with tokens. Or choose Ray Traced under AI Model: it is free and needs no account.'
  },
  generateRayTraced: {
    id: 'tutorial.generate.rayTraced',
    defaultMessage:
      'Press Generate Render. It runs on your computer, and you can stop it once the picture looks good.'
  },
  showLeftPanel: {
    id: 'tutorial.showLeftPanel',
    defaultMessage: 'Show the left panel first.'
  },
  showRightPanel: {
    id: 'tutorial.showRightPanel',
    defaultMessage: 'Show the right panel first.'
  },
  openProperties: {
    id: 'tutorial.openProperties',
    defaultMessage: 'Open the Properties tab on the right.'
  },
  compare: {
    id: 'tutorial.compare.body',
    defaultMessage: 'Press Compare A/B, then drag the slider.'
  }
});

/** Added when someone has been on a step for a while. */
export const hints = defineMessages({
  lane: {
    id: 'tutorial.lane.hint',
    defaultMessage:
      'The first click may pick the whole street. Click the lane once more.'
  },
  move: {
    id: 'tutorial.move.hint',
    defaultMessage: 'No handles? Press M to show them.'
  },
  align: {
    id: 'tutorial.align.hint',
    defaultMessage: 'No handles? Press M to show them.'
  }
});

/** Replaces a finish's body while the scene isn't saved. */
export const saveBodies = defineMessages({
  signIn: {
    id: 'tutorial.finish.signIn',
    defaultMessage:
      "Your street isn't saved yet. Sign in with a free account to keep it and share it."
  },
  save: {
    id: 'tutorial.finish.save',
    defaultMessage:
      "Your street isn't saved yet. Save it to keep it and share it."
  }
});

export const finishes = {
  basics: defineMessages({
    title: {
      id: 'tutorial.finish.basics.title',
      defaultMessage: 'You redesigned a street!'
    },
    body: {
      id: 'tutorial.finish.basics.body',
      defaultMessage: 'Download your picture, or share a link to the 3D scene.'
    }
  }),
  location: defineMessages({
    title: {
      id: 'tutorial.finish.location.title',
      defaultMessage: 'Your street is on the map!'
    },
    body: {
      id: 'tutorial.finish.location.body',
      defaultMessage: 'Share it, or turn it into a photorealistic picture.'
    }
  }),
  render: defineMessages({
    title: {
      id: 'tutorial.finish.render.title',
      defaultMessage: 'Your render is ready!'
    },
    body: {
      id: 'tutorial.finish.render.body',
      defaultMessage: 'Download it, or share a link to the 3D scene behind it.'
    }
  })
};
