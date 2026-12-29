/**
 * The camera's way from the viewer's view to above a car or behind a helicopter, when
 * Drive or Fly is pressed (docs/shots.md, "Handing over to a vehicle"). Pure
 * math, shared with the vehicles' own cameras so that both agree on where
 * the camera ends up.
 */
import * as THREE from 'three';

/**
 * How high above the parked helicopter's origin the flown one starts, so that
 * its wheels (the collider's bottom, 1.75 m down) are on the ground, not in it.
 */
export const HELI_SPAWN_LIFT = 1.85;

/** The chase camera at rest: metres behind and above, and what it aims at. */
export const HELI_CHASE = { distance: 24, height: 8, lookUp: 1.5 };
/** A drive starts looking straight down from this far above the car. */
export const CAR_CAMERA_HEIGHT = 18;

/** The chase view of a vehicle at `spawn` facing `yaw` (radians; 0 is -Z). */
export function chaseView(spawn, yaw, { distance, height, lookUp }) {
  return {
    position: new THREE.Vector3(
      spawn.x + Math.sin(yaw) * distance,
      spawn.y + height,
      spawn.z + Math.cos(yaw) * distance
    ),
    lookAt: new THREE.Vector3(spawn.x, spawn.y + lookUp, spawn.z)
  };
}

/** Straight down on a vehicle at `spawn`, north up. */
export const topDownView = ({ x, y, z }) => ({
  position: new THREE.Vector3(x, y + CAR_CAMERA_HEIGHT, z),
  lookAt: new THREE.Vector3(x, y, z)
});

const UP = new THREE.Vector3(0, 1, 0);
const NO_TURN = new THREE.Quaternion();

// Straight above, the radius is 0 and has no ratio, so ratios are taken of
// the radius plus this.
const NEAR = 5;

/** Around `center`: { radius, angle, height }. */
function around(center, position) {
  const x = position.x - center.x;
  const z = position.z - center.z;
  return {
    radius: Math.hypot(x, z),
    angle: Math.atan2(x, z),
    height: position.y - center.y
  };
}

/**
 * From `from` ({ position, quaternion, fov }) to `view` ({ position, lookAt,
 * fov }). The camera turns to the vehicle first, and circles it while closing
 * in: a straight line from a view of its nose would go through it, and whip
 * the picture round.
 *
 * Returns { ms, pose(t) } for t from 0 to 1; the pose object is reused.
 */
export function createApproach(from, view) {
  const start = {
    position: from.position.clone(),
    quaternion: from.quaternion.clone(),
    fov: from.fov
  };
  const a = around(view.lookAt, start.position);
  const b = around(view.lookAt, view.position);
  // The short way round.
  const turn =
    THREE.MathUtils.euclideanModulo(b.angle - a.angle + Math.PI, 2 * Math.PI) -
    Math.PI;
  const aim = new THREE.Matrix4();
  const out = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    fov: start.fov
  };
  const aimAt = (quaternion, position) =>
    quaternion.setFromRotationMatrix(aim.lookAt(position, view.lookAt, UP));
  // How the starting view differs from looking at the vehicle. This fades,
  // rather than the view itself, which would lag behind the circling.
  const startOffset = aimAt(new THREE.Quaternion(), start.position)
    .invert()
    .multiply(start.quaternion);
  const offset = new THREE.Quaternion();
  const pose = (t) => {
    const along = THREE.MathUtils.smoothstep(t, 0, 1);
    // By ratio, so that closing in looks equally fast near and far.
    const radius =
      (a.radius + NEAR) * ((b.radius + NEAR) / (a.radius + NEAR)) ** along -
      NEAR;
    const angle = a.angle + turn * along;
    const closed =
      Math.abs(b.radius - a.radius) > 1
        ? (radius - a.radius) / (b.radius - a.radius)
        : along;
    out.position.set(
      view.lookAt.x + Math.sin(angle) * radius,
      view.lookAt.y + THREE.MathUtils.lerp(a.height, b.height, closed),
      view.lookAt.z + Math.cos(angle) * radius
    );
    if (t <= 0) out.position.copy(start.position);
    aimAt(out.quaternion, out.position);
    offset
      .copy(startOffset)
      .slerp(NO_TURN, THREE.MathUtils.smoothstep(t, 0, 0.8));
    out.quaternion.multiply(offset);
    out.fov = THREE.MathUtils.lerp(start.fov, view.fov, along);
    return out;
  };
  const facing = pose(1).quaternion.angleTo(start.quaternion);
  const closing = Math.abs(Math.log((a.radius + NEAR) / (b.radius + NEAR)));
  // Longer for a big turn: a fast one is sickening to watch.
  const turned = Math.max(Math.abs(turn), facing) / Math.PI;
  const ms = Math.min(4500, 1500 + 400 * closing + 2500 * turned);
  return { ms, pose };
}
