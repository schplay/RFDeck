import { Puzzle } from 'lucide-react';
import type { WebExtensionRegistry } from './types';

/**
 * An example registry using every contribution point once, kept in the tree so
 * the typecheck holds the points to a real use of them. The core build never
 * includes it; to see it, build with
 * `RFDECK_WEB_EXTENSIONS=src/extensions/example.tsx`.
 */
function ExamplePage() {
  return <div className="settings-page"><h1>Example</h1><p>Added by the example extension.</p></div>;
}

function ExamplePanel() {
  return <p className="settings-desc">A settings tab added by the example extension.</p>;
}

function ExampleHeaderItem() {
  return <span className="topbar-divider" aria-hidden />;
}

function ExampleDashboardPanel() {
  return <p className="settings-desc">A dashboard panel added by the example extension.</p>;
}

const example: WebExtensionRegistry = {
  routes: [{ path: 'example', label: 'Example', element: <ExamplePage />, nav: { section: 'Show', icon: Puzzle } }],
  settingsPanels: [{ id: 'example', label: 'Example', icon: Puzzle, Component: ExamplePanel }],
  headerItems: [{ id: 'example', Component: ExampleHeaderItem }],
  channelMenuItems: [{ id: 'example', label: 'Example action', icon: Puzzle, onSelect: id => console.info(`[example] ${id}`) }],
  dashboardPanels: [{ id: 'example', Component: ExampleDashboardPanel }],
  // Everything but settings, as a role might.
  useCan: permission => permission !== 'settings.manage',
};

export default example;
