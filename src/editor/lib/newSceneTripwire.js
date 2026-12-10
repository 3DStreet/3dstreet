/**
 * TEMPORARY QA tripwire (PR #2181): a new scene started from a team project
 * sometimes lands in My Scenes. Arm it when "New scene in <project>" is
 * clicked; every scene creation and save request then checks it and logs
 * (and toasts) anything that doesn't match. Delete this file and its three
 * call sites once the cause is fixed.
 */
import useStore from '@/store';

const tag = '[TRIPWIRE]';
let intent = null; // { orgId, projectId, at }

const snapshot = () => {
  const s = useStore.getState();
  return {
    sceneIdInEditor: STREET.utils.getCurrentSceneId() || '(none)',
    sceneOrgId: s.sceneOrgId,
    sceneProjectId: s.sceneProjectId,
    newSceneTarget: s.newSceneTarget,
    isSavingScene: s.isSavingScene,
    msSinceArmed: intent ? Date.now() - intent.at : null
  };
};

const alarm = (what, details) => {
  console.error(tag, what, JSON.stringify({ ...details, ...snapshot() }));
  console.error(tag, 'stack', new Error().stack);
  STREET.notify?.errorMessage?.(`${tag} ${what} (details in console)`);
  showBeacon(what);
};

// A spinning red goal light, top center, until clicked.
function showBeacon(what) {
  if (!document.getElementById('tripwire-style')) {
    const style = document.createElement('style');
    style.id = 'tripwire-style';
    style.textContent = `
      @keyframes tripwire-spin { to { transform: rotate(360deg); } }
      @keyframes tripwire-glow {
        50% { box-shadow: 0 0 60px 30px rgba(255, 0, 0, 0.9); }
      }
      #tripwire-beacon {
        position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; display: flex; flex-direction: column;
        align-items: center; gap: 8px; cursor: pointer;
        font: 600 13px/1.3 sans-serif; color: #fff;
      }
      #tripwire-beacon .dome {
        width: 64px; height: 64px; border-radius: 50%; overflow: hidden;
        background: #600; border: 3px solid #222;
        animation: tripwire-glow 0.6s ease-in-out infinite;
      }
      #tripwire-beacon .light {
        width: 100%; height: 100%;
        background: conic-gradient(#ff2a2a 0 70deg, #400 110deg 250deg,
          #ff2a2a 290deg 360deg);
        animation: tripwire-spin 0.6s linear infinite;
      }
      #tripwire-beacon .label {
        max-width: 420px; padding: 6px 10px; border-radius: 6px;
        background: rgba(120, 0, 0, 0.92); text-align: center;
      }`;
    document.head.appendChild(style);
  }
  document.getElementById('tripwire-beacon')?.remove();
  const beacon = document.createElement('div');
  beacon.id = 'tripwire-beacon';
  beacon.title = 'Click to dismiss';
  beacon.innerHTML =
    '<div class="dome"><div class="light"></div></div><div class="label"></div>';
  beacon.querySelector('.label').textContent =
    `TRIPWIRE: ${what}. Details in the console. Click to dismiss.`;
  beacon.addEventListener('click', () => beacon.remove());
  document.body.appendChild(beacon);
}

export function armNewSceneTripwire(target) {
  intent = { ...target, at: Date.now() };
  console.warn(tag, 'ARMED', JSON.stringify(intent));
  showArmedBadge();
}

const disarm = () => {
  intent = null;
  document.getElementById('tripwire-armed')?.remove();
};

// A small amber badge, bottom left, while armed.
function showArmedBadge() {
  if (document.getElementById('tripwire-armed')) return;
  const badge = document.createElement('div');
  badge.id = 'tripwire-armed';
  badge.textContent = 'TRIPWIRE armed: next new scene should go to the project';
  Object.assign(badge.style, {
    position: 'fixed',
    left: '12px',
    bottom: '12px',
    zIndex: 2147483647,
    padding: '4px 8px',
    borderRadius: '6px',
    background: 'rgba(180, 120, 0, 0.92)',
    color: '#fff',
    font: '600 12px/1.3 sans-serif',
    pointerEvents: 'none'
  });
  document.body.appendChild(badge);
}

console.warn(tag, 'loaded (disarmed)');
// Every scene start says whether the tripwire is armed.
const onNewScene = () =>
  console.warn(
    tag,
    intent ? 'new scene started, ARMED' : 'new scene started, disarmed',
    JSON.stringify(snapshot())
  );
// The scene may not exist yet when this module loads: wait for it.
const attach = setInterval(() => {
  const sceneEl = window.AFRAME?.scenes?.[0];
  if (!sceneEl) return;
  clearInterval(attach);
  sceneEl.addEventListener('newScene', onNewScene);
}, 500);

/** Called right before saveScene creates a scene (team or personal). */
export function checkSceneCreate({ sourceSceneId, team, doSaveAs }) {
  if (!intent) return;
  const ok =
    team &&
    team.orgId === intent.orgId &&
    (team.projectId || null) === (intent.projectId || null);
  if (ok) {
    console.warn(
      tag,
      'ok: created in the intended project',
      JSON.stringify(snapshot())
    );
    disarm();
    return;
  }
  alarm('new scene is NOT going to the intended project', {
    intended: intent,
    goingTo: team || 'My Scenes',
    sourceSceneId: sourceSceneId || '(none)',
    doSaveAs
  });
  disarm();
}

/** Called for every save request; flags one dropped behind a running save. */
export function checkSaveRequest(doSaveAs) {
  if (useStore.getState().isSavingScene) {
    const details = { doSaveAs };
    if (intent) {
      alarm('save request DROPPED (another save is running)', details);
    } else {
      console.warn(
        tag,
        'save request dropped (another save running)',
        JSON.stringify({ ...details, ...snapshot() })
      );
    }
  }
}

/** Called when a save finishes and writes its scene id into the editor. */
export function checkSaveFinish(savedSceneId, sceneIdAtStart) {
  const now = STREET.utils.getCurrentSceneId() || '';
  if (now !== (sceneIdAtStart || '') && now !== savedSceneId) {
    alarm('a save finished after the editor moved to another scene', {
      savedSceneId,
      sceneIdAtStart: sceneIdAtStart || '(none)'
    });
  }
}

// The store can't import this module (it imports the store).
window.__tripwireSaveRequest = (doSaveAs) => {
  checkSaveRequest(doSaveAs);
};
