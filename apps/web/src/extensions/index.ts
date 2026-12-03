import registry from '@rfdeck/web-extensions';
import editionFile from '@rfdeck/edition';
import type { Permission, WebExtensionRegistry } from './types';

export type * from './types';

/** The edition's extensions: none in the core build. */
export const extensions: WebExtensionRegistry = registry;

/** Which edition this is: its name for the header and the page title. */
export const edition = editionFile as { id: string; productName: string; about: string };

const allowAll = (_permission: Permission) => true;
const useCanFromEdition = extensions.useCan ?? allowAll;

/** May the person here do this? Always yes in the core build. */
export function useCan(permission: Permission): boolean {
  return useCanFromEdition(permission);
}
