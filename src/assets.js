// utils.js - platform-aware asset helpers
import { readdirSync, existsSync, statSync } from 'fs';
import { resolve, join, extname, relative as _relative } from 'path';

/**
 * Walk a directory and produce a flat asset map where keys
 * are relative paths (posix style) and values are absolute paths.
 */
function fromDirectory(dirPath, options = {}) {
  const baseDir = resolve(dirPath);
  const prefix = options.prefix || '';
  const extensions = options.extensions || null; // null = all files

  const assets = {};

  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        if (extensions && !extensions.includes(extname(entry.name))) continue;
        const relative = _relative(baseDir, fullPath).replace(/\\/g, '/');
        const key = prefix ? `${prefix}${relative}` : relative;
        assets[key] = fullPath;
      }
    }
  }

  if (!existsSync(baseDir) || !statSync(baseDir).isDirectory()) {
    throw new Error(`Directory not found: ${dirPath}`);
  }

  walk(baseDir);
  return assets;
}

/**
 * fromFiles(fileMap)
 * - old behaviour: accept flat map { key: path } -> return resolved absolute paths
 * - keeps backwards compatibility
 */
function fromFiles(fileMap) {
  const assets = {};
  for (const [key, filePath] of Object.entries(fileMap)) {
    const resolved = resolve(filePath);
    if (!existsSync(resolved)) {
      throw new Error(`Asset file not found: ${filePath}`);
    }
    assets[key] = resolved;
  }
  return assets;
}

/**
 * Merge multiple asset dictionaries into one (shallow)
 */
function merge(...assetDicts) {
  return Object.assign({}, ...assetDicts);
}

/**
 * NEW: fromDirectoryPerPlatform(baseDir, options)
 *
 * Scans baseDir and returns a platform-mapped asset object:
 * {
 *   default: { 'a.txt': '/abs/path' },
 *   'linux-x64': { 'config.json': '/abs/path' },
 *   'win32-x64': { 'prebuilds/win32-x64/renderer.node': '/abs/path' }
 * }
 *
 * Behavior:
 * - Files directly under baseDir -> added to `default`
 * - Each subdirectory of baseDir -> treated as a platform key (name of the folder)
 *   and scanned recursively; keys are relative to that platform folder.
 *
 * Options:
 * - options.prefix (string): prefix to add to keys (applied per-platform)
 * - options.extensions (array|null): filter by extensions (eg ['.json','.txt'])
 */
function fromDirectoryPerPlatform(baseDir, options = {}) {
  const resolvedBase = resolve(baseDir);
  if (!existsSync(resolvedBase) || !statSync(resolvedBase).isDirectory()) {
    throw new Error(`Directory not found: ${baseDir}`);
  }

  const result = { default: {} };

  // 1) files/dirs directly in baseDir (default)
  const entries = readdirSync(resolvedBase, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(resolvedBase, entry.name);
    if (entry.isDirectory()) continue; // handled below
    if (entry.isFile()) {
      // relative to base dir
      const rel = _relative(resolvedBase, full).replace(/\\/g, '/');
      if (!result.default) result.default = {};
      result.default[rel] = full;
    }
  }

  // 2) each subdirectory is a platform key
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const platformKey = entry.name;
    const platformDir = join(resolvedBase, platformKey);
    // reuse existing fromDirectory walker but relative to platformDir
    const platformAssets = {};
    (function walk(dir) {
      const children = readdirSync(dir, { withFileTypes: true });
      for (const child of children) {
        const fullPath = join(dir, child.name);
        if (child.isDirectory()) {
          walk(fullPath);
        } else if (child.isFile()) {
          // relative to the platformDir
          const rel = _relative(platformDir, fullPath).replace(/\\/g, '/');
          platformAssets[rel] = fullPath;
        }
      }
    })(platformDir);

    // Only include platform if it has files
    if (Object.keys(platformAssets).length) {
      result[platformKey] = platformAssets;
    }
  }

  // Guarantee default exists
  if (!result.default) result.default = {};

  return result;
}

/**
 * NEW: fromFilesPerPlatform(fileMap, baseDir?)
 *
 * Accepts either:
 * - flat map: { 'config.json': './config/prod.json' } -> returns { default: { 'config.json': '/abs' } }
 * - platform map: { default: {...}, 'linux-x64': {...} } -> resolves paths to absolute and returns normalized map
 *
 * baseDir is used to resolve relative paths (defaults to process.cwd()).
 */
function fromFilesPerPlatform(fileMap, baseDir = process.cwd()) {
  if (!fileMap) return null;
  const resolvedBase = resolve(baseDir);

  // detect if already platform map: top-level values are objects
  const topValues = Object.values(fileMap);
  const looksLikePlatformMap = topValues.some(v => v && typeof v === 'object' && !Array.isArray(v));

  const out = {};

  if (!looksLikePlatformMap) {
    // flat map -> default
    out.default = {};
    for (const [k, p] of Object.entries(fileMap)) {
      const resolved = resolve(resolvedBase, p);
      if (!existsSync(resolved)) throw new Error(`Asset file not found: ${p}`);
      out.default[k] = resolved;
    }
    return out;
  }

  // platform map -> resolve each inner mapping
  for (const [platformKey, mapping] of Object.entries(fileMap)) {
    if (!mapping) continue;
    if (typeof mapping !== 'object' || Array.isArray(mapping)) {
      throw new Error(`Invalid mapping for ${platformKey}`);
    }
    const mapped = {};
    for (const [k, p] of Object.entries(mapping)) {
      const resolved = resolve(resolvedBase, p);
      if (!existsSync(resolved)) throw new Error(`Asset file not found for ${platformKey}:${p}`);
      mapped[k] = resolved;
    }
    out[platformKey] = mapped;
  }

  // ensure default exists
  if (!out.default) out.default = {};

  return out;
}

export default {
  fromDirectory,
  fromFiles,
  merge,
  fromDirectoryPerPlatform,
  fromFilesPerPlatform
};

