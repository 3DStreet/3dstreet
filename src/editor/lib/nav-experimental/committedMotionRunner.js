/* global THREE */

import {
  isSolidFloorHit,
  classifyHitEntity,
  owningEntity
} from './cursorAnchor.js';
import { isLegitPose } from './navMath.js';
import { intersectProbeTargets } from './probeTargets.js';
import { ENCLOSURE_PROBE_UP_MARGIN_METRES } from './constants.js';

// Downward direction for the candidate re-validation up-ray. Module-level frozen
// constant so the per-tick recovery re-probe never allocates. (Kept per-module
// rather than in constants.js, which must stay THREE-free for the pure navMath
// test layer.)
const GROUND_PROBE_DIR = Object.freeze(new THREE.Vector3(0, -1, 0));

// The committed-motion runner. Every camera-owning tween the nav system
// runs — double-click teleport, and the four preset-pose
// motions (pop-to-roof / swoop-to / rise-to-drone / fall-to) — is a "committed
// motion": only its ENDPOINT is validated; the path may pass through solid.
// This module concentrates the parts those tweens duplicated — the ownership
// flags, the anti-stranding cancel, the per-tick write-funnel commit, and the
// onDone settle epilogue — behind one entry point:
//
//   - run(policy): the generic committed lerp for the five PRE-validated motions
//     (teleport + the four presets). No per-tick re-validation; each caller
//     supplies its own per-tick pose math (`onTick`) + exact endpoint
//     (`commitPose`) + a parameterized settle policy.
//
// The settle epilogue is NOT uniform across motions (grounded handling differs;
// letterbox / context-snapshot refresh appear on only some paths), so `run`
// takes a `settle` policy object rather than a shared block. The legit-pose
// snapshot + context-snapshot writers themselves live on the SituationSensor
// (reached via ctx) — the runner's settle only calls into them.
export class CommittedMotionRunner {
  constructor(ctx) {
    this._ctx = ctx;
    // "A preset motion owns the camera" and "the double-click
    // teleport owns the camera" — the two passive-input gates;
    // `ownsCamera()` = their OR.
    this._recoveryActive = false;
    this._teleportActive = false;
    // Own scratch + raycaster for the candidate re-validation probe, so a
    // recovery re-probe never aliases another gesture's scratch even if the
    // suppress-during-tween gate is ever weakened.
    this._tmpV3a = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
  }

  // A camera-owning tween (preset motion OR the double-click
  // teleport) is in flight. The PASSIVE input gates (wheel, WASD, toolbar zoom,
  // the legit-snapshot) read this so neither races the tween.
  ownsCamera() {
    return this._recoveryActive || this._teleportActive;
  }

  // A preset motion (NOT the teleport) is in flight. Read by the context-button
  // busy predicate.
  isRecovering() {
    return this._recoveryActive;
  }

  // Cancel whatever camera-owning tween is in flight and clear its ownership
  // flags. `tick.cancel()` does NOT run the tween's onDone, so the flag clear
  // must happen here — a naive per-flag clear would strand on any cross-tween
  // pre-emption. Every tween-START path routes through this first. Clears
  // recovery + teleport only — NOT plan-view / compass (those own their own
  // lifecycles; a teleport can never start mid-plan-view/compass).
  cancel() {
    this._ctx.tick.cancel();
    this._recoveryActive = false;
    this._teleportActive = false;
    // A focus glide (F key) is a third camera writer outside the tick/runner
    // pair — stop it too, so a starting tween never fights its per-tick lerp.
    // Optional: test harness ctxs may not wire it.
    this._ctx.cancelFocusGlide?.();
  }

  // The generic committed lerp for the
  // five PRE-validated motions
  // (teleport + the four presets). The caller supplies:
  //   - ownership: 'teleport' | 'recovery' (which passive-input gate to hold)
  //   - durationMs
  //   - onTick(eased): the per-motion camera math (position / quaternion /
  //     center / fov). Does NOT clear/dispatch — the runner adds the per-tick
  //     commit.
  //   - commitPose(): snap the exact endpoint (position / quaternion / fov).
  //     Does NOT clear/dispatch.
  //   - settle: the parameterized onDone epilogue (see _applySettle).
  //   - ease (optional): easing passed through to the TickAnimator (defaults
  //     to its easeInOutQuad). The scene-load fly-in uses easeOutCubic for
  //     legacy-EditorControls parity.
  // Every committed motion clears the wheel zoom-undo memory each tick (a tween
  // moves the camera by a non-wheel mechanism): the double-click teleport is not
  // an outlier — like its four preset siblings it commits per tick, so an
  // interrupted teleport can't leave stale zoom-undo memory armed.
  // Returns the TickAnimator handle.
  run({ ownership, durationMs, onTick, commitPose, settle, ease }) {
    const funnel = this._ctx.funnel;
    // Anti-stranding: route every start through cancel first.
    this.cancel();
    // Explicit two-value ownership: 'teleport' or 'recovery'. Reject anything
    // else rather than silently defaulting a typo'd knob into the recovery gate.
    if (ownership === 'teleport') {
      this._teleportActive = true;
    } else if (ownership === 'recovery') {
      this._recoveryActive = true;
    } else {
      throw new Error(
        `CommittedMotionRunner.run: ownership must be 'teleport' or 'recovery', got ${ownership}`
      );
    }
    return this._ctx.tick.animate({
      durationMs,
      ease,
      onTick: (eased, tRaw) => {
        onTick(eased);
        // Terminal-frame gate — onDone's dispatch() owns the
        // settle's single exact-T letterbox resolve + `change`, so skip the
        // per-tick hysteresis commit on the last frame to avoid a double
        // resolve / double `change` emit in the same tickAnimator sub() call.
        if (tRaw < 1) funnel.commitTween('tween');
      },
      onDone: () => {
        commitPose();
        // Clear the wheel zoom-undo memory (a non-wheel move), then run the
        // per-motion settle, then dispatch the terminal `change`. The clear is
        // first and the dispatch last, with the settle side-effects between —
        // matching every original onDone's ordering.
        funnel.invalidateWheelMemory('tween');
        this._recoveryActive = false;
        this._teleportActive = false;
        this._applySettle(settle);
        funnel.dispatch();
      }
    });
  }

  // The parameterized settle epilogue. Order is grounded → reseed → refresh (the
  // steps read the committed pose and write independent state). The terminal
  // `funnel.dispatch()` resolves the letterbox at exact T for EVERY settle
  // (KD-05 / KD-30), so every committed motion — including pop-to-roof and
  // rise-to-drone — canonicalises the letterbox uniformly. modechange
  // still fires before the terminal change (inside dispatch).
  _applySettle(settle) {
    if (!settle) return;
    const ctx = this._ctx;
    if (settle.grounded === 'derive') {
      ctx.grounded.deriveFromPose();
    } else if (settle.grounded === 'force-true') {
      ctx.grounded.grounded = true;
    } else if (settle.grounded === 'force-false-captureH') {
      ctx.grounded.grounded = false;
      ctx.grounded.captureH();
    }
    if (settle.reseedLegit) ctx.sensor.reseedLegitPose();
    // Every committed-motion settle refreshes the context-button snapshot so
    // the button icon reflects the landed pose on the settle frame, not one
    // idle tick later.
    ctx.sensor.refreshContextSnapshot();
  }

  // Re-validate a stored / candidate pose against CURRENT geometry (a tile may
  // have streamed in around it). Probes enclosure + the collision floor at the
  // stored position. `pose` may be a `{ position }` bag (recovery) OR a bare
  // THREE.Vector3-like point (teleport B/C standoff clearance).
  poseStillLegit(pose, opts = {}) {
    const sceneEl = this._ctx.sceneEl;
    if (!sceneEl || !sceneEl.object3D) return true;
    const p = pose.position || pose;
    this._tmpV3a.set(p.x, p.y + ENCLOSURE_PROBE_UP_MARGIN_METRES, p.z);
    this._raycaster.set(this._tmpV3a, GROUND_PROBE_DIR);
    this._raycaster.near = 0;
    this._raycaster.far = Infinity;
    const hits = intersectProbeTargets(this._raycaster, this._ctx);
    let enclosed = false;
    for (const hit of hits) {
      if (isSolidFloorHit(hit) && hit.point.y > p.y + 1e-3) {
        enclosed = true;
        break;
      }
    }
    // Select the floor via the SHARED priority picker (segment/building beats a
    // higher tiles rooftop) — same as the collision / enclosure probes — so
    // legit-pose re-validation reads the same floor the WASD/swoop path does.
    const pick = this._ctx.probe.pickFloorFromHits(hits, p.y, {
      acceptBuildings: true,
      acceptTiles: true
    });
    const floorY = pick ? pick.hit.point.y : null;
    // Overhead solid always disqualifies (enclosure half of the predicate).
    if (enclosed) return false;
    // Floor-clearance (eye-margin above the surface beneath the candidate). The
    // B/C standoff caller has ALREADY raised the candidate to floor+eye-margin
    // using its OWN probe and gated on it, so re-checking here against an
    // INDEPENDENT re-probe is redundant — and worse, the two probes can disagree
    // at the exact boundary by a sub-millimetre, wrongly rejecting a low
    // candidate pinned at the boundary. Trust the caller via `skipFloorClearance`.
    // Recovery callers pass no opts → full check, byte-identical to before.
    if (
      !opts.skipFloorClearance &&
      !isLegitPose({ enclosed, camY: p.y, floorY })
    ) {
      return false;
    }
    // The enclosure half rejects a candidate with solid directly overhead, but a
    // downward-only probe can miss a candidate at mid-interior height inside a
    // closed building with no solid straight up. 3DStreet building glTF is
    // single-sided (FrontSide), so a normal-parity test gives a false negative —
    // instead test AABB containment against the building(s) whose column this
    // candidate sits in (KD-16 sub-note). Opt-in (`checkBuried`) so existing
    // recovery callers, which pass no opts, are byte-identical.
    if (
      opts.checkBuried &&
      this.pointInsideBuildingHit(p, hits, opts.extraBox, opts.boxCache)
    ) {
      return false;
    }
    return true;
  }

  // Is `point` inside the AABB of any building entity struck by the candidate
  // column's downward probe? Reuses the existing `hits` (a downward ray through
  // a building the candidate is inside passes through its roof above and its
  // floor below, so the owning building entity is in the list). Sidedness-
  // independent (AABB, not normal parity). De-dupes by owning entity so each
  // building's Box3 is computed at most once. `extraBox`: the Category-B/C
  // TARGET building's Box3, tested unconditionally (the probe-hit scan only
  // catches buildings the candidate's downward ray actually strikes — a shell
  // building with no interior floor slab would be missed). AABB containment
  // treats the full bounding box as solid, so a concave footprint can
  // false-positive a clear standoff in a notch and pull it inward — accepted as
  // low-cost (the camera never ends up buried, only framed from further back).
  // `boxCache` (optional Map<el, Box3>): when a caller runs this repeatedly over
  // one static scene (e.g. the double-click standoff pull-back), it reuses each
  // building's AABB across calls — the geometry is pose-independent, so a box
  // computed once stays valid. Absent → each call recomputes as before.
  pointInsideBuildingHit(point, hits, extraBox, boxCache) {
    const inBox = (box) =>
      point.x >= box.min.x &&
      point.x <= box.max.x &&
      point.y >= box.min.y &&
      point.y <= box.max.y &&
      point.z >= box.min.z &&
      point.z <= box.max.z;
    if (extraBox && !extraBox.isEmpty() && inBox(extraBox)) return true;
    const seen = new Set();
    for (const hit of hits) {
      if (classifyHitEntity(hit) !== 'building') continue;
      const el = owningEntity(hit.object);
      if (!el || !el.object3D || seen.has(el)) continue;
      seen.add(el);
      let box = boxCache && boxCache.get(el);
      if (!box) {
        box = new THREE.Box3().setFromObject(el.object3D);
        if (boxCache) boxCache.set(el, box);
      }
      if (inBox(box)) return true;
    }
    return false;
  }
}
