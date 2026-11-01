import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useNavigate } from 'react-router-dom';
import {
  X, Wifi, WifiOff, Radio, Info, Network,
  Cpu, Trash2, Activity, Zap, Headphones, Pencil, Check, Ban, Mic, PowerOff, Wrench
} from 'lucide-react';
import { MaintenanceLog } from './MaintenanceLog';
import { InventoryDevice, useDeviceStore } from '../../../stores/deviceStore';
import { useSocket } from '../../../hooks/useSocket';
import { useAudioPatch } from '../../../hooks/useAudioPatch';
import { channelKey } from '../../../lib/channelKey';
import { useChannelStore } from '../../../stores/channelStore';
import { useMaintenance } from '../../../hooks/useMaintenance';
import './DeviceDrawer.css';
import { unsupportedReason } from '@rfdeck/shared-utils';

interface Props {
  device: InventoryDevice | null;
  onClose: () => void;
  /**
   * Which part to land on. A channel's context menu offers "add a maintenance
   * note", and that has to arrive at the log rather than at the top of a long
   * drawer with the log somewhere below the fold.
   */
  initialSection?: 'device' | 'maintenance';
}

export function DeviceDrawer({ device, onClose, initialSection = 'device' }: Props) {
  const maintenanceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!device || initialSection !== 'maintenance') return;
    // After the dialog has mounted and laid out.
    const id = window.setTimeout(() => {
      maintenanceRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 50);
    return () => window.clearTimeout(id);
  }, [device, initialSection]);
  const { removeFromInventory, updateInventoryDevice, setDeviceActive, reconnectDevice } = useDeviceStore();
  const { socket, isConnected } = useSocket();
  // The patch lives on the server: the interface is in the rack, and every
  // client should see the same wiring.
  const {
    devices: audioDevices,
    assignments: audioAssignments,
    hint: audioHint,
    patch: patchAudio,
  } = useAudioPatch();
  const channels = useChannelStore((s) => s.channels.filter(c => device && c.deviceId.startsWith(device.ip)));
  const setDeviceSlots = useDeviceStore((s) => s.setDeviceSlots);

  // Slots to offer. A disabled slot stops reporting entirely, so the stored
  // list is part of the answer — otherwise turning off the last slot would
  // take away the switch that turns it back on.
  const disabledSlotSet = useMemo(() => new Set(
    (device?.disabledSlots ?? '')
      .split(',')
      .map(n => Number(n.trim()))
      .filter(n => Number.isInteger(n) && n > 0),
  ), [device?.disabledSlots]);

  const slotNumbers = useMemo(() => {
    const highest = Math.max(
      0,
      ...channels.map(c => c.channelIndex),
      ...disabledSlotSet,
    );
    return Array.from({ length: highest }, (_, i) => i + 1);
  }, [channels, disabledSlotSet]);
  // Owned here rather than inside the section, so removing a device can say how
  // much history goes with it.
  const maintenance = useMaintenance(device?.id ?? null);

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftIp, setDraftIp] = useState('');
  const [draftPort, setDraftPort] = useState('');
  const [draftPassword, setDraftPassword] = useState('');
  // Explicit, because a blank field means "keep" — there was otherwise no way
  // to say "this device has no password any more".
  const [clearPassword, setClearPassword] = useState(false);
  const [draftDeviceType, setDraftDeviceType] = useState<'input' | 'output'>('input');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (device) {
      setDraftName(device.name);
      setDraftLocation(device.location ?? '');
      setDraftIp(device.ip);
      setDraftPort(String(device.port));
      setDraftPassword('');
      setClearPassword(false);
      setDraftDeviceType(device.deviceType ?? 'input');
      setIsEditing(false);
    }
  }, [device?.id]);

  const handleRemove = () => {
    if (!device) return;
    // Say what else goes. The maintenance log is the only record of work that
    // never appears over the network, so losing it silently to a removal that
    // was meant to tidy the list is not recoverable.
    const n = maintenance.entries.length;
    const warning = n > 0
      ? `\n\nIts maintenance log (${n} ${n === 1 ? 'entry' : 'entries'}) will be deleted too.`
      : '';
    if (window.confirm(`Remove "${device.name}" from inventory?${warning}`)) {
      removeFromInventory(device.id);
      onClose();
    }
  };

  // The dashboard narrowed to this device's channels.
  const navigate = useNavigate();
  const handleViewChannels = () => {
    if (!device) return;
    onClose();
    navigate(`/?device=${encodeURIComponent(device.id)}`);
  };

  const handleIdentify = () => {
    if (device && socket && isConnected) {
      socket.emit('device:identify', { deviceId: `${device.ip}:${device.port}` });
    }
  };

  const cancelEdit = () => {
    if (!device) return;
    setDraftName(device.name);
    setDraftLocation(device.location ?? '');
    setDraftIp(device.ip);
    setDraftPort(String(device.port));
    setDraftPassword('');
    setClearPassword(false);
    setDraftDeviceType(device.deviceType ?? 'input');
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (!device) return;
    const portNum = parseInt(draftPort, 10);
    if (draftIp && !/^\d{1,3}(\.\d{1,3}){3}$/.test(draftIp.trim())) return;
    setSaving(true);
    const update: Record<string, any> = {
      name: draftName.trim() || device.name,
      location: draftLocation.trim() || undefined,
      ip: draftIp.trim() || device.ip,
      port: isNaN(portNum) ? device.port : portNum,
      deviceType: draftDeviceType,
    };
    // Three distinct intents, and the server must be able to tell them apart:
    // omit the key to keep the stored password, send null to remove it, send
    // a value to replace it. A blank field alone cannot express "remove".
    if (clearPassword) update.password = null;
    else if (draftPassword.trim()) update.password = draftPassword.trim();
    await updateInventoryDevice(device.id, update);
    setSaving(false);
    setIsEditing(false);
  };

  return (
    <Dialog.Root open={!!device} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay" />
        <Dialog.Content className="drawer-content" aria-describedby="drawer-description">
          <Dialog.Description id="drawer-description" className="sr-only">
            Device details and configuration for {device?.name}
          </Dialog.Description>

          {device && (
            <>
              {/* Header */}
              <div className="drawer-header">
                <div className="drawer-header-left">
                  <div
                    className="status-dot"
                    style={{
                      background: device.online ? 'var(--color-success)' : 'var(--color-error)',
                      boxShadow: device.online
                        ? '0 0 8px rgba(107, 255, 143, 0.6)'
                        : '0 0 8px rgba(255, 180, 171, 0.4)',
                    }}
                  />
                  <div>
                    <Dialog.Title className="drawer-title">{device.name}</Dialog.Title>
                    <p className="drawer-subtitle">{device.manufacturer} · {device.model}</p>
                  </div>
                </div>
                <div className="drawer-header-actions">
                  {!isEditing ? (
                    <button className="drawer-icon-btn" onClick={() => setIsEditing(true)} title="Edit device">
                      <Pencil size={15} />
                    </button>
                  ) : (
                    <button className="drawer-icon-btn danger" onClick={cancelEdit} title="Cancel">
                      <Ban size={15} />
                    </button>
                  )}
                  <Dialog.Close className="drawer-close" asChild>
                    <button><X size={18} /></button>
                  </Dialog.Close>
                </div>
              </div>

              {/* Active / Inactive toggle — an inactive device is intentionally
                  powered off, so it is not tracked and raises no alerts. */}
              <div className={`active-toggle-bar ${device.active === false ? 'is-inactive' : ''}`}>
                <div className="active-toggle-text">
                  <span className="active-toggle-title">
                    {device.active === false ? 'Inactive' : 'Active'}
                  </span>
                  <span className="active-toggle-desc">
                    {device.active === false
                      ? 'Not monitored — hidden from dashboard, no alerts'
                      : 'Monitored on the dashboard and alert log'}
                  </span>
                </div>
                <button
                  className={`active-switch ${device.active === false ? 'off' : 'on'}`}
                  role="switch"
                  aria-checked={device.active !== false}
                  onClick={() => setDeviceActive(device.id, device.active === false)}
                  title={device.active === false ? 'Set active' : 'Set inactive'}
                >
                  <span className="active-switch-knob" />
                </button>
              </div>

              {/* Static IP: the device keeps its address, so when it is offline
                  RFDeck only retries it there and never searches the network. */}
              <div className="active-toggle-bar">
                <div className="active-toggle-text">
                  <span className="active-toggle-title">Static IP</span>
                  <span className="active-toggle-desc">
                    {device.staticIp
                      ? `Always at ${device.ip}. If it goes offline, RFDeck waits for it there and doesn’t search the network.`
                      : 'Its address can change. If it goes offline, RFDeck searches the network for it.'}
                  </span>
                </div>
                <button
                  className={`active-switch ${device.staticIp ? 'on' : 'off'}`}
                  role="switch"
                  aria-checked={!!device.staticIp}
                  aria-label="Static IP"
                  onClick={() => updateInventoryDevice(device.id, { staticIp: !device.staticIp })}
                  title={device.staticIp ? 'Its address can change' : 'It has a static IP'}
                >
                  <span className="active-switch-knob" />
                </button>
              </div>

              {/* Online Status Banner — only meaningful for active devices */}
              {device.active === false ? (
                <div className="status-banner inactive">
                  <PowerOff size={14} />
                  <span>Device set inactive — monitoring paused</span>
                </div>
              ) : unsupportedReason(device.manufacturer, device.model) ? (
                // Never contacted, so "offline" would be wrong: there is nothing
                // to fix on the device or the network.
                <div className="status-banner inactive">
                  <Ban size={14} />
                  <span>{unsupportedReason(device.manufacturer, device.model)}</span>
                </div>
              ) : (
                device.online && device.authFailed ? (
                  // Reachable but refusing the password. Its own state, not
                  // "online": the device answers, yet no channel will ever
                  // appear until the password is fixed — and a plain green
                  // banner sent the operator to the dashboard looking for cards.
                  <div className="status-banner auth-failed">
                    <Ban size={14} />
                    <span>
                      Connected, but the device refused the password — no channel data.
                      <span className="banner-reason">{device.authFailed}</span>
                    </span>
                    <button
                      className="banner-action"
                      onClick={() => reconnectDevice(device.id)}
                      title="Reconnect now with the stored password"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                <div className={`status-banner ${device.online ? 'online' : 'offline'}`}>
                  {device.online ? <Wifi size={14} /> : <WifiOff size={14} />}
                  <span>{device.online ? 'Device Online' : 'Device Offline / Unreachable'}</span>
                  {device.online && device.channelCount != null && (
                    <span className="banner-channels">
                      {device.activeChannelCount ?? 0}/{device.channelCount} channels active
                    </span>
                  )}
                </div>
                )
              )}

              {/* Scrollable body */}
              <div className="drawer-body">

                {/* Identity */}
                <DrawerSection title="Identity" icon={<Info size={14} />}>
                  {isEditing ? (
                    <>
                      <div className="drawer-row">
                        <span className="drawer-row-label">Name</span>
                        <input
                          className="drawer-input drawer-edit-input"
                          value={draftName}
                          onChange={e => setDraftName(e.target.value)}
                          placeholder="Device name"
                        />
                      </div>
                      <div className="drawer-row">
                        <span className="drawer-row-label">Type</span>
                        <div className="drawer-type-toggle">
                          <button
                            className={`drawer-type-btn ${draftDeviceType === 'input' ? 'active' : ''}`}
                            onClick={() => setDraftDeviceType('input')}
                          >
                            <Mic size={12} /> Input
                          </button>
                          <button
                            className={`drawer-type-btn ${draftDeviceType === 'output' ? 'active' : ''}`}
                            onClick={() => setDraftDeviceType('output')}
                          >
                            <Headphones size={12} /> Output (IEM)
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <DrawerRow label="Name" value={device.name} />
                      {/* Live, not behind the edit pencil.
                          What this is decides which column the device appears
                          in during soundcheck and whether RFDeck alerts on its
                          RF at all — an IEM transmitter receives nothing, so
                          treating one as a microphone means dropout alerts on
                          a device that is working perfectly. RFDeck guesses it
                          from the model, and naming conventions vary, so the
                          correction has to be one click and it has to stick. */}
                      <div className="drawer-row">
                        <span className="drawer-row-label">Type</span>
                        <div className="drawer-type-toggle">
                          <button
                            className={`drawer-type-btn ${device.deviceType !== 'output' ? 'active' : ''}`}
                            onClick={() => updateInventoryDevice(device.id, { deviceType: 'input' })}
                            title="A receiver carrying a microphone"
                          >
                            <Mic size={12} /> Input
                          </button>
                          <button
                            className={`drawer-type-btn ${device.deviceType === 'output' ? 'active' : ''}`}
                            onClick={() => updateInventoryDevice(device.id, { deviceType: 'output' })}
                            title="An IEM transmitter carrying a monitor feed"
                          >
                            <Headphones size={12} /> Output (IEM)
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                  <DrawerRow label="Manufacturer" value={device.manufacturer} />
                  <DrawerRow label="Model" value={device.model} />
                  {device.serial && <DrawerRow label="Serial" value={device.serial} mono />}
                  {device.mac && <DrawerRow label="MAC Address" value={device.mac} mono />}
                </DrawerSection>

                {/* Network */}
                <DrawerSection title="Connection" icon={<Network size={14} />}>
                  {isEditing ? (
                    <>
                      <div className="drawer-row">
                        <span className="drawer-row-label">IP Address</span>
                        <input
                          className="drawer-input drawer-edit-input"
                          value={draftIp}
                          onChange={e => setDraftIp(e.target.value)}
                          placeholder="e.g. 192.168.1.10"
                        />
                      </div>
                      <div className="drawer-row">
                        <span className="drawer-row-label">Port</span>
                        <input
                          className="drawer-input drawer-edit-input"
                          value={draftPort}
                          onChange={e => setDraftPort(e.target.value)}
                          placeholder="443"
                          style={{ width: '80px' }}
                        />
                      </div>
                      <div className="drawer-row">
                        <span className="drawer-row-label">Location</span>
                        <input
                          className="drawer-input drawer-edit-input"
                          value={draftLocation}
                          onChange={e => setDraftLocation(e.target.value)}
                          placeholder="e.g. Stage Left"
                        />
                      </div>
                      {device.manufacturer === 'Sennheiser' && (
                        <>
                        <div className="drawer-row">
                          <span className="drawer-row-label">Password</span>
                          <input
                            type="password"
                            className="drawer-input drawer-edit-input"
                            value={draftPassword}
                            onChange={e => setDraftPassword(e.target.value)}
                            disabled={clearPassword}
                            placeholder={
                              clearPassword ? 'Will be removed on save'
                              : device.hasPassword ? '●●●● (set — leave blank to keep)'
                              : 'No password'
                            }
                          />
                        </div>
                        {device.hasPassword && (
                          <div className="drawer-row">
                            <span className="drawer-row-label" />
                            <label className="drawer-checkbox">
                              <input
                                type="checkbox"
                                checked={clearPassword}
                                onChange={e => setClearPassword(e.target.checked)}
                              />
                              Remove the stored password
                            </label>
                          </div>
                        )}
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <DrawerRow label="IP Address" value={device.ip} mono highlight />
                      <DrawerRow label="Port" value={String(device.port)} mono />
                      <DrawerRow label="Location" value={device.location || '—'} />
                    </>
                  )}
                </DrawerSection>

                {/* Which of this receiver's slots are actually carrying a
                    radio. A four-channel unit with two packs on it is the
                    normal case, and marking the whole device inactive was the
                    only way to silence the empty slots — which took the
                    working mics down with them. */}
                <DrawerSection title="Channels In Use" icon={<Radio size={14} />}>
                  {slotNumbers.length === 0 ? (
                    <p className="drawer-section-desc">
                      {device.online
                        ? 'Waiting for channel data from device…'
                        : 'Device offline — no channels to show.'}
                    </p>
                  ) : (
                    <div className="slot-list">
                      {slotNumbers.map(slot => {
                        const off = disabledSlotSet.has(slot);
                        const ch = channels.find(c => c.channelIndex === slot);
                        return (
                          <label key={slot} className={`slot-row ${off ? 'is-off' : ''}`}>
                            <input
                              type="checkbox"
                              checked={!off}
                              onChange={() => {
                                const next = new Set(disabledSlotSet);
                                if (off) next.delete(slot); else next.add(slot);
                                void setDeviceSlots(device.id, [...next]);
                              }}
                            />
                            <span className="slot-name">
                              {ch?.name || `Channel ${slot}`}
                            </span>
                            <span className="slot-state">
                              {off ? 'Not in use' : 'In use'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <p className="drawer-section-desc">
                    A slot that is not in use raises no alerts and shows no card.
                  </p>
                </DrawerSection>

                {/* Audio patch — which server input each channel is wired to */}
                <DrawerSection title="Audio Inputs" icon={<Headphones size={14} />}>
                  {audioDevices.length === 0 ? (
                    <p className="drawer-section-desc">
                      {audioHint ?? 'No capture devices found on the server.'}
                    </p>
                  ) : channels.length === 0 ? (
                    <p className="drawer-section-desc">
                      {device.online
                        ? 'Waiting for channel data from device…'
                        : 'Device offline — connect to patch audio inputs.'}
                    </p>
                  ) : (
                    <div className="audio-assignments">
                      {channels.map(ch => {
                        const key = channelKey(ch);
                        const current = audioAssignments[key];
                        // Input count comes from the selected interface itself,
                        // so a 2-in box and a 32-in card both list correctly.
                        const selectedDevice = audioDevices.find(d => d.id === current?.deviceId);
                        const inputCount = selectedDevice?.channels ?? 0;

                        return (
                          <div key={ch.id} className="audio-assignment-row">
                            <span className="drawer-row-label">
                              {ch.name || `Channel ${ch.channelIndex}`}
                            </span>
                            <select
                              className="drawer-input audio-input-select"
                              value={current?.deviceId ?? ''}
                              onChange={e => {
                                const id = e.target.value || null;
                                patchAudio(key, id, id ? 1 : null);
                              }}
                            >
                              <option value="">— Not patched —</option>
                              {audioDevices.map(d => (
                                <option key={d.id} value={d.id}>{d.label}</option>
                              ))}
                            </select>
                            <select
                              className="drawer-input audio-input-select"
                              value={current?.inputChannel ?? ''}
                              disabled={!current}
                              onChange={e => patchAudio(key, current!.deviceId, Number(e.target.value))}
                            >
                              {!current && <option value="">—</option>}
                              {Array.from({ length: inputCount }, (_, i) => i + 1).map(n => (
                                <option key={n} value={n}>Input {n}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </DrawerSection>

                {/* Firmware */}
                {device.firmware && (
                  <DrawerSection title="Firmware" icon={<Cpu size={14} />}>
                    <DrawerRow label="Version" value={device.firmware} mono />
                    <div className="fw-check-row">
                      <button className="btn-text-primary">Check for Updates</button>
                    </div>
                  </DrawerSection>
                )}

                {/* Live Stats (if online) */}
                {device.online && (
                  <DrawerSection title="Live Status" icon={<Activity size={14} />}>
                    <DrawerRow
                      label="Channels Active"
                      value={`${device.activeChannelCount ?? 0} / ${device.channelCount ?? '?'}`}
                      mono
                    />
                  </DrawerSection>
                )}

                {/* Notes */}
                {device.notes && (
                  <DrawerSection title="Notes" icon={<Info size={14} />}>
                    <p className="notes-text">{device.notes}</p>
                  </DrawerSection>
                )}

                {/* What has been done to this unit. Always shown, unlike the
                    sections above: an empty log is a prompt to start one. */}
                <div ref={maintenanceRef}>
                  <DrawerSection title="Maintenance" icon={<Wrench size={14} />}>
                    <MaintenanceLog log={maintenance} />
                  </DrawerSection>
                </div>

                {/* Added timestamp */}
                <div className="drawer-added">
                  Added {new Date(device.addedAt).toLocaleDateString('en-US', {
                    year: 'numeric', month: 'long', day: 'numeric'
                  })}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="drawer-footer">
                {isEditing ? (
                  <>
                    <button className="btn-secondary-sm" onClick={cancelEdit}>
                      Cancel
                    </button>
                    <div className="footer-actions-right">
                      <button className="btn-primary-sm" onClick={handleSave} disabled={saving}>
                        <Check size={14} />
                        {saving ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button className="btn-secondary-sm" onClick={handleRemove}>
                      <Trash2 size={14} />
                      Remove
                    </button>
                    <div className="footer-actions-right">
                      {/* Only where the hardware can flash: G3/G4, QLX-D and the
                          PSM1000 have no command for it, and a button that does
                          nothing is worse than none. Unknown until the device has
                          connected, so it stays (disabled) until then. */}
                      {device.canIdentify !== false && (
                        <button
                          className="btn-secondary-sm"
                          onClick={handleIdentify}
                          disabled={!device.online}
                          title="Make the device flash so you can find it in the rack"
                        >
                          <Zap size={14} />
                          Identify
                        </button>
                      )}
                      <button
                        className="btn-primary-sm"
                        onClick={handleViewChannels}
                        title="Open the dashboard showing only this device's channels"
                      >
                        <Radio size={14} />
                        View Channels
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DrawerSection({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="drawer-section">
      <div className="section-header">
        {icon}
        <span className="section-title">{title}</span>
      </div>
      <div className="section-divider" />
      <div className="section-body">{children}</div>
    </div>
  );
}

function DrawerRow({ label, value, mono, highlight }: {
  label: string; value: string; mono?: boolean; highlight?: boolean;
}) {
  return (
    <div className="drawer-row">
      <span className="drawer-row-label">{label}</span>
      <span className={`drawer-row-value ${mono ? 'mono' : ''} ${highlight ? 'highlight' : ''}`}>
        {value}
      </span>
    </div>
  );
}
