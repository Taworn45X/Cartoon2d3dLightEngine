/**
 * Node-side Asset Catalog loader and assetLock builder/verifier.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  indexCatalog,
  fingerprintAsset,
  lookupCatalogItem,
  resolveCharacterLook,
} from "./catalog-resolver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ENGINE_ROOT = path.resolve(__dirname, "../..");

const cachedCatalogs = new Map();

export function loadAssetCatalog(engineRoot = DEFAULT_ENGINE_ROOT) {
  const root = path.resolve(engineRoot);
  if (cachedCatalogs.has(root)) return cachedCatalogs.get(root);

  const catalogDir = path.join(root, "assets", "catalog");
  const read = (file) => JSON.parse(fs.readFileSync(path.join(catalogDir, file), "utf8"));
  const raw = {
    index: read("index.json"),
    characters: read("characters.json"),
    outfits: read("outfits.json"),
    props: read("props.json"),
    scenes: read("scenes.json"),
  };
  const indexed = indexCatalog(raw);
  cachedCatalogs.set(root, indexed);
  return indexed;
}

/**
 * Collect all catalog assets referenced by a storyboard and build a deterministic lock object.
 */
export function buildAssetLock(storyboard, catalog) {
  const assets = {};
  const addItem = (item) => {
    if (!item?.id) return;
    assets[item.id] = `${item.version || "1.0.0"}#${fingerprintAsset(item)}`;
  };

  const castMap = storyboard.cast || {};
  for (const alias of Object.keys(castMap)) {
    const res = resolveCharacterLook(catalog, { cast: alias }, castMap);
    for (const ref of res.refs) addItem(ref.item);
  }

  for (const shot of storyboard.shots || []) {
    const sceneItem = catalog.scenesByStage.get(shot.scene) || catalog.scenesById.get(shot.scene);
    if (sceneItem) addItem(sceneItem);

    for (const actor of shot.actors || []) {
      const res = resolveCharacterLook(catalog, actor, castMap);
      for (const ref of res.refs) addItem(ref.item);
    }

    for (const prop of shot.props || []) {
      if (prop.asset) {
        const found = lookupCatalogItem(catalog.propsById, prop.asset).item;
        if (found) addItem(found);
      } else if (prop.type) {
        const found = catalog.propsByType.get(prop.type);
        if (found) addItem(found);
      }
      if (prop.cast || prop.character || prop.outfit) {
        const res = resolveCharacterLook(catalog, prop, castMap);
        for (const ref of res.refs) addItem(ref.item);
      }
    }
  }

  const sortedAssets = {};
  for (const key of Object.keys(assets).sort()) {
    sortedAssets[key] = assets[key];
  }

  return {
    catalogVersion: catalog.catalogVersion,
    assets: sortedAssets,
  };
}

/**
 * Verify storyboard.assetLock against the current catalog.
 * Returns array of mismatch error strings (empty if valid).
 */
export function verifyAssetLock(storyboard, catalog) {
  const lock = storyboard?.assetLock;
  if (!lock) return [];
  const errors = [];
  if (lock.catalogVersion && lock.catalogVersion !== catalog.catalogVersion) {
    errors.push(`assetLock.catalogVersion: locked "${lock.catalogVersion}" != current "${catalog.catalogVersion}"`);
  }
  const expected = buildAssetLock(storyboard, catalog).assets;
  const lockedAssets = lock.assets || {};

  // 1. Every asset referenced by the storyboard MUST be present and match its hash
  for (const [id, current] of Object.entries(expected)) {
    const pinned = lockedAssets[id];
    if (!pinned) {
      errors.push(`assetLock.assets: missing lock entry for referenced asset "${id}" (expected ${current}). Run "cli.mjs lock" to update.`);
    } else if (pinned !== current) {
      errors.push(`assetLock.assets["${id}"]: pinned ${pinned} != catalog ${current}`);
    }
  }

  // 2. Every extra pinned entry in assetLock must still exist and match catalog
  for (const [id, pinned] of Object.entries(lockedAssets)) {
    if (id in expected) continue;
    const item =
      catalog.characters.get(id) ||
      catalog.outfits.get(id) ||
      catalog.propsById.get(id) ||
      catalog.scenesById.get(id);
    if (!item) {
      errors.push(`assetLock.assets["${id}"]: asset no longer exists in catalog.`);
    } else {
      const actual = `${item.version || "1.0.0"}#${fingerprintAsset(item)}`;
      if (actual !== pinned) {
        errors.push(`assetLock.assets["${id}"]: pinned ${pinned} != catalog ${actual}`);
      }
    }
  }
  return errors;
}
