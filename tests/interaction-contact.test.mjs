import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { projectContactToCard, constrainArmTarget } from "../styles/2din3dland/interaction-contact.js";

test("projects different world targets onto the billboard without changing screen position", () => {
  const camera = new THREE.PerspectiveCamera(50, 0.5625, 0.1, 100);
  camera.position.set(0, 0, 8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const world = new THREE.Group();
  world.position.set(0.3, 0, 0);
  const card = new THREE.Object3D();
  card.position.set(-0.4, 0, 0);
  world.add(card);
  world.updateMatrixWorld(true);
  for (const target of [[0.1, 0.2, 0.8], [-0.5, -0.3, -0.2]]) {
    const local = projectContactToCard(THREE, camera, world, card, target);
    assert.ok(local);
    const projected = card.localToWorld(new THREE.Vector3(...local, 0)).project(camera);
    const actual = world.localToWorld(new THREE.Vector3(...target)).project(camera);
    assert.ok(Math.abs(projected.x - actual.x) < 1e-8);
    assert.ok(Math.abs(projected.y - actual.y) < 1e-8);
  }
});

test("clamps out-of-reach contact rather than stretching the arm", () => {
  const result = constrainArmTarget([0, 0], [3, 4], 2);
  assert.equal(result.reachable, false);
  assert.ok(Math.abs(result.hand[0] - 1.2) < 1e-9 && Math.abs(result.hand[1] - 1.6) < 1e-9);
  assert.deepEqual(constrainArmTarget([1, 2], [2, 2], 2), { hand: [2, 2], reachable: true });
});

test("rejects targets behind the camera instead of projecting a false contact", () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const root = new THREE.Group();
  const card = new THREE.Object3D();
  root.add(card);
  root.updateMatrixWorld(true);
  assert.equal(projectContactToCard(THREE, camera, root, card, [0, 0, 6]), null);
});
