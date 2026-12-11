/** Project a shot-local target onto a camera-facing card, preserving its screen position. */
export function projectContactToCard(THREE, camera, shotGroup, card, targetPosition) {
  if (!Array.isArray(targetPosition) || targetPosition.length < 3 ||
      !targetPosition.every(Number.isFinite)) return null;
  card.updateWorldMatrix(true, false);
  const target = shotGroup.localToWorld(new THREE.Vector3(...targetPosition));
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const direction = target.clone().sub(origin);
  const forward = camera.getWorldDirection(new THREE.Vector3());
  if (direction.dot(forward) <= 0) return null;
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(card.matrixWorld);
  const center = card.getWorldPosition(new THREE.Vector3());
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center);
  const hit = new THREE.Ray(origin, direction.normalize()).intersectPlane(plane, new THREE.Vector3());
  if (!hit) return null;
  card.worldToLocal(hit);
  return [hit.x, hit.y];
}

/** Limit a hand target to the arm's anatomical reach and report unreachable targets. */
export function constrainArmTarget(shoulder, target, maxReach) {
  const dx = target[0] - shoulder[0];
  const dy = target[1] - shoulder[1];
  const distance = Math.hypot(dx, dy);
  if (distance <= maxReach || distance === 0) return { hand: [...target], reachable: true };
  const ratio = Math.max(0, maxReach) / distance;
  return { hand: [shoulder[0] + dx * ratio, shoulder[1] + dy * ratio], reachable: false };
}
