import fs from 'fs';
import path from 'path';
import { log } from '../logger';
import type { RfdeckExtension } from './types';

/**
 * Which extensions to load, by module name or path.
 *
 * - `RFDECK_EXTENSIONS`, a JSON array: how the desktop shell passes the list
 *   from its own package manifest.
 * - Otherwise `extensions.json` beside the database: how a headless install
 *   lists them.
 *
 * The core build sets neither, so it loads nothing.
 */
export function extensionSpecifiers(dataDir: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const fromEnv = env.RFDECK_EXTENSIONS?.trim();
  if (fromEnv) return parseList(fromEnv, 'RFDECK_EXTENSIONS');
  const file = path.join(dataDir, 'extensions.json');
  if (!fs.existsSync(file)) return [];
  return parseList(fs.readFileSync(file, 'utf8'), file);
}

function parseList(text: string, source: string): string[] {
  try {
    const list = JSON.parse(text);
    if (Array.isArray(list) && list.every(s => typeof s === 'string')) return list;
  } catch { /* reported below */ }
  throw new Error(`${source} must be a JSON array of module names or paths`);
}

/** Is this module's default export an extension? */
export function isExtension(value: unknown): value is RfdeckExtension {
  const e = value as Partial<RfdeckExtension> | null;
  return !!e && typeof e.name === 'string' && typeof e.version === 'string';
}

/**
 * Load the listed extensions. A listed extension that won't load stops the
 * server: an edition running without the features it was installed for (its
 * access control, say) must not look like it's working.
 */
export function loadExtensions(dataDir: string, env: NodeJS.ProcessEnv = process.env): RfdeckExtension[] {
  return extensionSpecifiers(dataDir, env).map(specifier => {
    const resolved = specifier.startsWith('.') ? path.resolve(dataDir, specifier) : specifier;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(resolved);
    const extension = mod?.default ?? mod;
    if (!isExtension(extension)) {
      throw new Error(`${specifier} does not export an RFDeck extension (a name and a version)`);
    }
    log.info(`[Extensions] Loaded ${extension.name} ${extension.version}`);
    return extension;
  });
}
