import type { ComponentType, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * What an edition of RFDeck can add to the web interface, resolved at build
 * time.
 *
 * The core imports `@rfdeck/web-extensions`, which in the core build is an
 * empty registry (`none.ts`). A paid edition's build points the alias at its
 * own package (`RFDECK_WEB_EXTENSIONS`, see vite.config.ts), so its pages are
 * ordinary React components added through these points, and no core file
 * changes.
 */

/** The sidebar's sections, as the core groups its own pages. */
export type NavSection = 'Live' | 'Show' | 'Hardware' | 'Displays';

/** A page, inside the core's layout. */
export interface ExtensionRoute {
  /** Relative to the root, like the core's own: `team`, not `/team`. */
  path: string;
  label: string;
  element: ReactNode;
  /** Listed in the sidebar, when given. */
  nav?: { section: NavSection; icon: LucideIcon };
}

/** A tab on the Settings page. */
export interface ExtensionSettingsPanel {
  id: string;
  label: string;
  icon: LucideIcon;
  Component: ComponentType;
}

/** Something in the header beside the account menu. */
export interface ExtensionHeaderItem {
  id: string;
  Component: ComponentType;
}

/** An entry in a channel's right-click menu. */
export interface ExtensionChannelMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect(channelId: string): void;
}

/** A panel under the dashboard's channels. */
export interface ExtensionDashboardPanel {
  id: string;
  Component: ComponentType;
}

/**
 * What the core asks before offering a control. In the core build everything
 * is allowed; an edition with roles answers for its signed-in person. The
 * server enforces the same rules: this only keeps the interface from offering
 * what will be refused.
 */
export type Permission =
  /** Change settings, including access and the cloud link. */
  | 'settings.manage'
  /** Change the rig: mute, frequency, gain. */
  | 'devices.control'
  /** Change who can reach RFDeck: the PIN and remote access. */
  | 'access.manage';

export interface WebExtensionRegistry {
  routes?: ExtensionRoute[];
  settingsPanels?: ExtensionSettingsPanel[];
  headerItems?: ExtensionHeaderItem[];
  channelMenuItems?: ExtensionChannelMenuItem[];
  dashboardPanels?: ExtensionDashboardPanel[];
  /** A React hook. Called on every render of the controls it gates. */
  useCan?: (permission: Permission) => boolean;
  /** Headers added to every request to the server, such as a signed-in user's token. */
  requestHeaders?: () => Record<string, string>;
  /** Fields added to the socket handshake's `auth`, read on every (re)connect. */
  socketAuth?: () => Record<string, unknown>;
  /** The server refused a request with this code (any but `PIN_REQUIRED`, which the core handles). */
  onUnauthorized?: (code: string) => void;
  /**
   * What stands between a browser and the interface, in place of the core's
   * PIN prompt (`PinGate`, exported from the extension surface for an edition
   * that still wants it).
   */
  gate?: ComponentType<{ children: ReactNode }>;
}
