import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChannelStrip } from '../../components/channel/ChannelStrip';
import { ChannelActions } from '../../components/channel/ChannelActions';
import { DenseTile } from '../../components/channel/DenseTile';
import { ChannelContextMenu, DrawerSection } from '../../components/channel/ChannelContextMenu';
import { contextMenuFor } from '../../stores/contextMenuStore';
import { SoloGroups } from '../../components/audio/SoloGroups';
import { useDeviceStore } from '../../stores/deviceStore';
import { useActiveChannels } from '../../hooks/useActiveChannels';
import { useUiStore } from '../../stores/uiStore';
import { useLiveStore } from '../../stores/liveStore';
import { GoLivePanel } from '../../components/live/GoLivePanel';
import { DeviceDrawer } from '../inventory/components/DeviceDrawer';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { useLayoutStore, sortChannels, useDragReorder, useFlipAnimation } from '../../stores/layoutStore';
import { Ban, LayoutGrid, List, Grid3x3, Search, ArrowUpDown, WifiOff, Lock, Unlock, X } from 'lucide-react';
import { useConnectionHealth } from '../../hooks/useConnectionHealth';
import { channelStatus, channelPlace, batteryTone } from '../../lib/channelStatus';
import { useBatteryThresholds } from '../../stores/batteryStore';
import { extensions } from '../../extensions';
import './MonitoringDashboard.css';

export default function MonitoringDashboard() {
  const channels = useActiveChannels();
  const { inventory } = useDeviceStore();
  // Connected but refusing the password — no cards, and the reason is not
  // visible from here unless we say it.
  const authFailedDevices = inventory.filter(d => d.active !== false && d.authFailed);
  // Persisted rather than component state: a wall display left on the dense
  // grid has to come back as the dense grid after a reload.
  const viewMode = useLayoutStore(s => s.dashboardView);
  const setViewMode = useLayoutStore(s => s.setDashboardView);
  const [searchQuery, setSearchQuery] = useState('');
  // One device's channels only, from "View Channels" in the device drawer.
  // In the address, so it survives a reload and can be cleared with Back.
  const [searchParams, setSearchParams] = useSearchParams();
  const deviceFilterId = searchParams.get('device');
  const deviceFilter = deviceFilterId ? inventory.find(d => d.id === deviceFilterId) ?? null : null;
  const clearDeviceFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('device');
    setSearchParams(next);
  };
  const orderMode = useLayoutStore(s => s.orderMode);
  const customOrder = useLayoutStore(s => s.customOrder);
  const setOrderMode = useLayoutStore(s => s.setOrderMode);
  const [sortBy, setSortBy] = useState<'name' | 'frequency' | 'battery' | 'custom'>(
    orderMode === 'custom' ? 'custom' : 'name'
  );

  const handleSortChange = (value: string) => {
    setSortBy(value as any);
    // Keep the shared layout store in sync so the Backstage view follows.
    setOrderMode(value === 'custom' ? 'custom' : 'alpha');
  };

  // O(1) device lookup by IP — recomputed only when inventory changes
  const deviceByIp = useMemo(() => {
    const map = new Map<string, typeof inventory[number]>();
    for (const d of inventory) map.set(d.ip, d);
    return map;
  }, [inventory]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const filtered = channels.filter(ch =>
      (!deviceFilter || ch.deviceId.split(':')[0] === deviceFilter.ip) &&
      (ch.name.toLowerCase().includes(q) ||
       ch.deviceId.toLowerCase().includes(q))
    );
    if (sortBy === 'custom') return sortChannels(filtered, 'custom', customOrder);
    return filtered.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'frequency') return a.frequency - b.frequency;
      if (sortBy === 'battery') return (a.batteryPercent ?? 100) - (b.batteryPercent ?? 100);
      return 0;
    });
  }, [channels, searchQuery, sortBy, customOrder, deviceFilter]);

  const { handlers: dragHandlers } = useDragReorder(filteredChannels);
  const setFlipRef = useFlipAnimation(filteredChannels.map(ch => ch.id).join('|'));
  const { isConnected, isChannelStale } = useConnectionHealth();
  const thresholds = useBatteryThresholds();
  const { live, loaded: liveLoaded, fetchLive } = useLiveStore();
  useEffect(() => { void fetchLive(); }, [fetchLive]);
  const mutesLocked = useUiStore(s => s.mutesLocked);
  const setMutesLocked = useUiStore(s => s.setMutesLocked);

  // Double-clicking a channel opens the details drawer for its parent device.
  // Held by ID so the drawer reflects live store updates rather than a snapshot.
  const [drawerDeviceId, setDrawerDeviceId] = useState<string | null>(null);
  const [drawerSection, setDrawerSection] = useState<DrawerSection>('device');
  const drawerDevice = useMemo(
    () => inventory.find(d => d.id === drawerDeviceId) ?? null,
    [inventory, drawerDeviceId]
  );
  const openDeviceFor = (ch: { deviceId: string }) => {
    const dev = deviceByIp.get(ch.deviceId.split(':')[0]);
    if (dev) setDrawerDeviceId(dev.id);
  };

  // Nothing is tracked until the operator goes live, so the dashboard would
  // otherwise be empty with no explanation. This is the answer to "why is
  // nothing here", and the one action worth offering at that moment.
  if (liveLoaded && !live) {
    return (
      <div className="dashboard-page">
        <GoLivePanel />
      </div>
    );
  }

  return (
    <div className={`dashboard-page ${!isConnected ? 'is-disconnected' : ''}`}>
      {/* Frozen telemetry that still looks plausible is more dangerous than an
          obvious outage — make the loss impossible to miss. */}
      {!isConnected && (
        <div className="connection-banner" role="alert">
          <WifiOff size={15} />
          <span>
            <strong>Disconnected from RFDeck.</strong> Readings below are the last
            values received and are no longer updating.
          </span>
        </div>
      )}

      <header className="dashboard-header">
        <div className="header-left">
          <h1>Monitoring</h1>
          <span className="channel-count">{filteredChannels.length} channels</span>
          {deviceFilter && (
            <span className="device-filter-chip">
              Only {deviceFilter.name}
              <button onClick={clearDeviceFilter} aria-label="Show every device's channels" title="Show every device's channels">
                <X size={12} />
              </button>
            </span>
          )}
        </div>
        
        <div className="dashboard-toolbar">
          <div className="search-bar">
            <Search size={14} className="search-icon" />
            <input 
              type="text" 
              placeholder="Filter channels..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="toolbar-group">
            <div className="sort-select">
              <ArrowUpDown size={14} />
              <select value={sortBy} onChange={(e) => handleSortChange(e.target.value)}>
                <option value="name">Sort by Name</option>
                <option value="frequency">Sort by Frequency</option>
                <option value="battery">Sort by Battery</option>
                <option value="custom">Custom Order</option>
              </select>
            </div>

            {/* Eight recallable listen buses. */}
            <SoloGroups />

            {/* Global mute lock. Locked is the resting state during a show:
                a Mute is one click from silencing a performer mid-line, and
                the dashboard is touched constantly. Unlocking is deliberate. */}
            <button
              className={`mute-lock-toggle ${mutesLocked ? 'locked' : 'unlocked'}`}
              onClick={() => setMutesLocked(!mutesLocked)}
              aria-pressed={mutesLocked}
              title={mutesLocked
                ? 'Mute buttons are locked on every card. Click to unlock.'
                : 'Mute buttons are live. Click to lock them for the show.'}
            >
              {mutesLocked ? <Lock size={14} /> : <Unlock size={14} />}
              {mutesLocked ? 'Mutes locked' : 'Mutes unlocked'}
            </button>

            <div className="view-toggle">
              <button
                className={viewMode === 'grid' ? 'active' : ''}
                onClick={() => setViewMode('grid')}
                title="Grid View"
              >
                <LayoutGrid size={16} />
              </button>
              <button
                className={viewMode === 'list' ? 'active' : ''}
                onClick={() => setViewMode('list')}
                title="List View"
              >
                <List size={16} />
              </button>
              {/* Every channel on one screen, for a big rig or a wall display.
                  Cards stay the default; this is the view for "is anything
                  wrong", answered without scrolling. */}
              <button
                className={viewMode === 'dense' ? 'active' : ''}
                onClick={() => setViewMode('dense')}
                title="Dense View"
              >
                <Grid3x3 size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* A device that is connected but refusing its password has no cards
          here, and this is where the operator goes looking for them. Say why. */}
      {authFailedDevices.length > 0 && (
        <div className="dashboard-notice auth-failed" role="status">
          <Ban size={14} />
          <span>
            {authFailedDevices.length === 1
              ? <><strong>{authFailedDevices[0].name}</strong> is connected but refused its password — no channels until it is fixed in Inventory.</>
              : <>{authFailedDevices.length} devices are connected but refused their passwords — no channels until they are fixed in Inventory: {authFailedDevices.map(d => d.name).join(', ')}.</>}
          </span>
        </div>
      )}

      <div className={`dashboard-content ${viewMode}`}>
        {filteredChannels.length === 0 ? (
          <div className="empty-state">
            <p>No channels match your filters, or no devices connected.</p>
          </div>
        ) : viewMode === 'grid' ? (
          filteredChannels.map(ch => {
            const dev = deviceByIp.get(ch.deviceId.split(':')[0]);
            return (
              <div
                key={ch.id}
                ref={setFlipRef(ch.id)}
                className={isChannelStale(ch.id) ? 'channel-stale' : undefined}
                onDoubleClick={() => openDeviceFor(ch)}
                onContextMenu={contextMenuFor(ch.id)}
                title={isChannelStale(ch.id)
                  ? 'No recent telemetry — showing last known values'
                  : 'Double-click for device details, right-click for actions'}
                {...dragHandlers(ch)}
              >
                {/* Per-strip boundary: one malformed channel degrades to an
                    error card instead of blanking the whole dashboard. */}
                <ErrorBoundary label={ch.name || `CH ${ch.channelIndex}`} variant="card">
                  <ChannelStrip
                    channel={ch}
                    deviceType={dev?.deviceType}
                    deviceOnline={dev?.online ?? true}
                    deviceName={dev?.name}
                    stale={isChannelStale(ch.id)}
                  />
                </ErrorBoundary>
              </div>
            );
          })
        ) : viewMode === 'dense' ? (
          filteredChannels.map(ch => {
            const dev = deviceByIp.get(ch.deviceId.split(':')[0]);
            return (
              <ErrorBoundary key={ch.id} label={ch.name || `CH ${ch.channelIndex}`} variant="card">
                <DenseTile
                  channel={ch}
                  online={dev?.online ?? true}
                  stale={isChannelStale(ch.id)}
                  onOpen={() => openDeviceFor(ch)}
                  onContextMenu={contextMenuFor(ch.id)}
                />
              </ErrorBoundary>
            );
          })
        ) : (
          <div className="channel-list">
            <div className="list-header">
              <div className="col-status">Status</div>
              <div className="col-name">Name</div>
              <div className="col-freq">Frequency</div>
              <div className="col-meters">RF Levels</div>
              <div className="col-batt">Battery</div>
              <div className="col-actions">Actions</div>
            </div>
            {filteredChannels.map(ch => {
              const dev = deviceByIp.get(ch.deviceId.split(':')[0]);
              const online = dev?.online ?? true;
              const st = channelStatus(ch, online, isChannelStale(ch.id), thresholds);
              return (
                <div
                  key={ch.id}
                  className={`list-row ${!online ? 'list-row-offline' : ''}`}
                  onDoubleClick={() => openDeviceFor(ch)}
                  onContextMenu={contextMenuFor(ch.id)}
                  title="Double-click for device details, right-click for actions"
                >
                  <div className="col-status">
                    <div className={`status-indicator tone-${st.tone}`} title={st.label} />
                  </div>
                  <div className="col-name">
                    <strong>{ch.name || `CH ${ch.channelIndex}`}</strong>
                    <span>{channelPlace(ch, dev?.name)}{st.tone !== 'good' ? ` · ${st.label}` : ''}</span>
                  </div>
                  <div className="col-freq">{ch.frequency > 0 ? (ch.frequency / 1000).toFixed(3) : '—'} MHz</div>
                  <div className="col-meters">
                    <div className="mini-meter" style={{ '--fill': `${online ? ch.rfLevelA : 0}%` } as any} />
                    <div className="mini-meter" style={{ '--fill': `${online ? ch.rfLevelB : 0}%` } as any} />
                  </div>
                  <div className={`col-batt batt-${batteryTone(ch.batteryPercent, thresholds)}`}>
                    {ch.batteryPercent != null ? Math.round(ch.batteryPercent) : '--'}%
                  </div>
                  <div className="col-actions">
                    {/* The same controls the cards carry, from the same
                        component — the list used to draw two buttons of its
                        own that were wired to nothing. */}
                    <ChannelActions channel={ch} compact disabled={!online} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(extensions.dashboardPanels ?? []).map(panel => <panel.Component key={panel.id} />)}

      {/* Device details — opened by double-clicking a channel, or from its menu */}
      <DeviceDrawer
        device={drawerDevice}
        initialSection={drawerSection}
        onClose={() => { setDrawerDeviceId(null); setDrawerSection('device'); }}
      />

      {/* One menu for every channel on the page, whichever view it is in. */}
      <ChannelContextMenu
        onOpenDevice={(dev, section) => { setDrawerSection(section); setDrawerDeviceId(dev.id); }}
      />
    </div>
  );
}

