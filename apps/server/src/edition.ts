import fs from 'fs';
import path from 'path';
import { log } from './logger';

/**
 * Which edition of RFDeck this is: its name and identity, read from
 * `edition.json`.
 *
 * The core's file says "RFDeck". A paid edition ships its own and points
 * `RFDECK_EDITION_FILE` at it, so its name, app id and About text change
 * without a core file changing. The desktop shell, the web interface's header
 * and `/health` all read the same file.
 *
 * Not to be confused with `RFDECK_EDITION`, which says what shape this install
 * runs in (desktop or server), not what it is called.
 */
export interface Edition {
  /** Stable, lowercase: `rfdeck` for the core. */
  id: string;
  productName: string;
  appId: string;
  about: string;
  /**
   * When this build was made (YYYY-MM-DD), when the build stamps it. What a
   * license's updates window is compared with.
   */
  buildDate?: string;
}

export const CORE_EDITION: Edition = {
  id: 'rfdeck',
  productName: 'RFDeck',
  appId: 'com.rfdeck.desktop',
  about: 'Monitoring for wireless microphones and in-ear monitors, across brands.',
};

function parse(raw: unknown): Edition | null {
  const e = raw as Partial<Edition> | null;
  if (!e || typeof e !== 'object') return null;
  if (![e.id, e.productName, e.appId, e.about].every(v => typeof v === 'string' && v.trim())) return null;
  const buildDate = typeof e.buildDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.buildDate) ? e.buildDate : undefined;
  return { id: e.id!, productName: e.productName!, appId: e.appId!, about: e.about!, ...(buildDate ? { buildDate } : {}) };
}

/** The edition file: `RFDECK_EDITION_FILE`, else the core's `edition.json` at the repository root. */
export function readEdition(env: NodeJS.ProcessEnv = process.env): Edition {
  const candidates = env.RFDECK_EDITION_FILE?.trim()
    ? [path.resolve(env.RFDECK_EDITION_FILE.trim())]
    : [path.resolve(__dirname, '..', '..', '..', 'edition.json')];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const edition = parse(JSON.parse(fs.readFileSync(file, 'utf8')));
      if (edition) return edition;
      log.warn(`[Edition] ${file} is missing id, productName, appId or about; using the core's`);
    } catch (err) {
      log.warn(`[Edition] Could not read ${file}: ${(err as Error).message}; using the core's`);
    }
  }
  return CORE_EDITION;
}
