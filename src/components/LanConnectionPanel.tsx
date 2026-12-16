import React, { useState, useEffect, useRef } from 'react';
import { PlayMode, HudTelemetry } from './ArenaCanvas';
import {
  ActiveLanRoom,
  probeLanServer,
  resolveLanTarget,
  scanCommonLanHosts,
} from '../game/network';
import {
  DirectP2PBridge,
  createShortP2PPairCode,
  joinByPairCode,
} from '../game/p2p';

interface LanConnectionPanelProps {
  playMode: PlayMode;
  setPlayMode: (m: PlayMode) => void;
  roomCode: string;
  setRoomCode: (code: string) => void;
  lanServerUrl: string;
  setLanServerUrl: (url: string) => void;
  playerName: string;
  setPlayerName: (name: string) => void;
  telemetry: HudTelemetry;
  onReconnectLan: (overrideHost?: string, overrideRoom?: string) => void;
  onAttachDirectP2P: (bridge: DirectP2PBridge) => void;
  onDisconnectDirectP2P: () => void;
  onLanIpsDiscovered?: (ips: string[]) => void;
  active?: boolean;
  compact?: boolean;
}

function generateShortRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const LanConnectionPanel: React.FC<LanConnectionPanelProps> = ({
  setPlayMode,
  roomCode,
  setRoomCode,
  lanServerUrl,
  setLanServerUrl,
  playerName,
  setPlayerName,
  telemetry,
  onReconnectLan,
  onAttachDirectP2P,
  onDisconnectDirectP2P,
  onLanIpsDiscovered,
  active = true,
  compact = false,
}) => {
  const [hostDraft, setHostDraft] = useState(lanServerUrl);
  const [probing, setProbing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [tailscaleIps, setTailscaleIps] = useState<string[]>([]);
  const [hostName, setHostName] = useState<string>('');
  const [activeRooms, setActiveRooms] = useState<ActiveLanRoom[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  // Direct P2P (Short 6-char Pair Code + Offline Compressed Fallback)
  const [p2pOpen, setP2pOpen] = useState(false);
  const [p2pMode, setP2pMode] = useState<'host' | 'guest'>('host');
  const [p2pShortCode, setP2pShortCode] = useState('');
  const [p2pInviteOut, setP2pInviteOut] = useState('');
  const [p2pAnswerOut, setP2pAnswerOut] = useState('');
  const [p2pInputCode, setP2pInputCode] = useState('');
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pMessage, setP2pMessage] = useState('');
  const [copiedFlag, setCopiedFlag] = useState<'short' | 'invite' | 'answer' | null>(null);
  const p2pBridgeRef = useRef<DirectP2PBridge | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setHostDraft(lanServerUrl);
  }, [lanServerUrl]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    probeLanServer(lanServerUrl).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setLanIps(res.localIPs);
        setTailscaleIps(res.tailscaleIPs);
        setHostName(res.hostname || '');
        onLanIpsDiscovered?.(res.localIPs);
        setActiveRooms(res.activeRooms);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [active, lanServerUrl, onLanIpsDiscovered]);

  const target = resolveLanTarget(hostDraft);

  const getSignalHttpBase = (): string => {
    if (target.httpBase && !target.mixedContentBlocked) {
      return target.httpBase;
    }
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      if (window.location.hostname !== 'localhost' || window.location.port !== '') {
        return window.location.origin;
      }
    }
    return '';
  };

  const buildCrossDeviceJoinUrl = (): string => {
    const cleanRoom = roomCode.trim().toUpperCase() || 'LAN-ALPHA';
    let base = '';
    if (target.httpBase && !target.httpBase.includes('localhost') && !target.httpBase.includes('127.0.0.1')) {
      base = target.httpBase;
    } else if (typeof window !== 'undefined') {
      const { hostname, origin } = window.location;
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        if (lanIps.length > 0) base = `http://${lanIps[0]}:3000`;
        else if (tailscaleIps.length > 0) base = `http://${tailscaleIps[0]}:3000`;
        else base = origin;
      } else if (hostname.includes('ais-dev-')) {
        base = origin.replace('ais-dev-', 'ais-pre-');
      } else {
        base = origin;
      }
    }
    return `${base}/?mode=multiplayer&room=${encodeURIComponent(cleanRoom)}`;
  };

  const handleCopyPhoneLink = async () => {
    const url = buildCrossDeviceJoinUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setProbeMessage(`Share this link on your Phone / PC: ${url}`);
    }
  };

  const handleConnectLanHost = async () => {
    const trimmed = hostDraft.trim();
    setLanServerUrl(trimmed);
    setProbing(true);
    setProbeMessage('Testing host...');
    const res = await probeLanServer(trimmed);
    setProbing(false);
    if (res.ok) {
      setLanIps(res.localIPs);
      setTailscaleIps(res.tailscaleIPs);
      setHostName(res.hostname || '');
      onLanIpsDiscovered?.(res.localIPs);
      setActiveRooms(res.activeRooms);
      setProbeMessage('Host reachable! Joining room...');
      setPlayMode('multiplayer');
      onReconnectLan(trimmed, roomCode);
    } else {
      setProbeMessage(res.error || 'Could not reach host.');
    }
  };

  const handleScanWifi = async () => {
    setScanning(true);
    setProbeMessage('Scanning local Wi-Fi & mobile hotspot hosts...');
    try {
      const found = await scanCommonLanHosts();
      if (found.length > 0) {
        const best = found[0];
        setHostDraft(best);
        setLanServerUrl(best);
        const res = await probeLanServer(best);
        if (res.ok) {
          setLanIps(res.localIPs);
          setTailscaleIps(res.tailscaleIPs);
          setHostName(res.hostname || '');
          onLanIpsDiscovered?.(res.localIPs);
          setActiveRooms(res.activeRooms);
        }
        setProbeMessage(`Found host at ${best}! Connecting...`);
        setPlayMode('multiplayer');
        onReconnectLan(best, roomCode);
      } else {
        setProbeMessage(
          'No PC LAN host found on common Wi-Fi IPs. Enter Host / Tailscale IP or use a 6-Char Pair Code.'
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const copyText = async (text: string, which: 'short' | 'invite' | 'answer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(which);
      window.setTimeout(() => setCopiedFlag(null), 1600);
    } catch {
      setP2pMessage('Copy manually from the box.');
    }
  };

  const handleCreateP2PInvite = async () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setP2pBusy(true);
    setP2pMessage('Creating short pair code...');
    setP2pShortCode('');
    setP2pInviteOut('');
    setP2pAnswerOut('');
    try {
      const bridge = new DirectP2PBridge();
      p2pBridgeRef.current = bridge;
      const signalBase = getSignalHttpBase();
      const { shortCode, offlineToken } = await createShortP2PPairCode(bridge, signalBase);

      if (shortCode && signalBase) {
        setP2pShortCode(shortCode);
        setPlayMode('multiplayer');
        onAttachDirectP2P(bridge);
        setP2pMessage(
          `Tell the other player (Phone or PC) to enter code ${shortCode}. Auto-linking...`
        );

        pollTimerRef.current = window.setInterval(async () => {
          try {
            const pollRes = await fetch(
              `${signalBase}/api/signal/${encodeURIComponent(shortCode)}`
            );
            if (!pollRes.ok) return;
            const pollData = await pollRes.json();
            if (pollData?.answer && p2pBridgeRef.current === bridge) {
              if (pollTimerRef.current !== null) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              await bridge.acceptHostAnswer(pollData.answer);
              setP2pMessage('Phone & Computer linked directly!');
            }
          } catch {
            // keep polling silently
          }
        }, 900);
      } else {
        setP2pInviteOut(offlineToken);
        setP2pMessage('Offline mode: share this compact code, then paste the reply below.');
      }
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Failed to create pair code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleAcceptOfflineAnswer = async () => {
    const bridge = p2pBridgeRef.current;
    if (!bridge || !p2pInputCode.trim()) return;
    setP2pBusy(true);
    setP2pMessage('Linking directly...');
    try {
      setPlayMode('multiplayer');
      onAttachDirectP2P(bridge);
      await bridge.acceptHostAnswer(p2pInputCode.trim());
      setP2pMessage('Devices linked directly!');
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Invalid Reply Code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleJoinP2PInvite = async () => {
    if (!p2pInputCode.trim()) return;
    setP2pBusy(true);
    setP2pMessage('Joining match...');
    try {
      const bridge = new DirectP2PBridge();
      p2pBridgeRef.current = bridge;
      setPlayMode('multiplayer');
      onAttachDirectP2P(bridge);
      const signalBase = getSignalHttpBase();
      const result = await joinByPairCode(bridge, p2pInputCode.trim(), signalBase);
      if (result.viaShortCode) {
        setP2pAnswerOut('');
        setP2pMessage('Handshake sent! Connecting directly to host...');
      } else if (result.offlineReplyToken) {
        setP2pAnswerOut(result.offlineReplyToken);
        setP2pMessage('Send this compact Reply Code to the Host.');
      }
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Could not join with that code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleDisconnectP2P = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    p2pBridgeRef.current = null;
    onDisconnectDirectP2P();
    setP2pShortCode('');
    setP2pInviteOut('');
    setP2pAnswerOut('');
    setP2pInputCode('');
    setP2pMessage('Switched back to standard Room mode.');
  };

  const statusText = telemetry.wsConnected
    ? `Connected · ${telemetry.connectedPeers + 1} in ${roomCode}`
    : telemetry.lanStatus === 'needs-host'
      ? 'Set Host IP or use 6-Char Code'
      : telemetry.lanStatus === 'connecting'
        ? 'Connecting...'
        : telemetry.lanError || 'Not connected';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Callsign & Shared Room Code + New Short Room + Copy Phone Join Link */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="block">
          <span className="text-[11px] text-slate-300 block mb-1">Operative Callsign</span>
          <input
            type="text"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            maxLength={16}
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
          />
        </label>
        <div>
          <span className="text-[11px] text-slate-300 block mb-1">
            Cross-Device Room Code (Phone + PC)
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              maxLength={12}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tabular text-sky-300 uppercase focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => {
                const nextCode = generateShortRoomCode();
                setRoomCode(nextCode);
                setPlayMode('multiplayer');
                onReconnectLan(hostDraft.trim(), nextCode);
              }}
              title="Generate short 4-character room code"
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-amber-300 whitespace-nowrap cursor-pointer"
            >
              4-Char
            </button>
            <button
              type="button"
              onClick={handleCopyPhoneLink}
              title="Copy 1-tap join link for Phone or Computer"
              className="px-2.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-[11px] uppercase whitespace-nowrap cursor-pointer"
            >
              {copiedLink ? 'Copied' : 'Invite Link'}
            </button>
          </div>
        </div>
      </div>

      {/* LAN / Tailscale Host IP or URL + Connect + Scan Wi-Fi */}
      <div className="space-y-1.5">
        <label className="block">
          <span className="text-[11px] text-slate-300 block mb-1">
            LAN / Tailscale Host IP or MagicDNS URL (blank = Auto on browser)
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="e.g. 192.168.1.15:3000, 100.x.y.z:3000, or pc.ts.net"
              value={hostDraft}
              onChange={(e) => setHostDraft(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              disabled={probing || scanning}
              onClick={handleConnectLanHost}
              className="px-3 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {probing ? 'Testing...' : 'Connect'}
            </button>
            <button
              type="button"
              disabled={probing || scanning}
              onClick={handleScanWifi}
              title="Scan common hotspot & Wi-Fi IPs for a VECTRA host"
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-display font-bold text-[11px] uppercase tracking-wider cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {scanning ? 'Scanning' : 'Scan Wi-Fi'}
            </button>
          </div>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono-tabular truncate">Target: {target.displayHost}</span>
          {hostDraft && (
            <button
              type="button"
              onClick={() => {
                setHostDraft('');
                setLanServerUrl('');
                setProbeMessage('');
                onReconnectLan('', roomCode);
              }}
              className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
            >
              Reset to Auto
            </button>
          )}
        </div>

        {probeMessage && (
          <div className="text-[11px] text-amber-300 font-medium leading-snug">{probeMessage}</div>
        )}
      </div>

      {/* Live Status, Roster & Active Rooms */}
      <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span>Cross-Device Sync:</span>
          <span
            className={`font-mono-tabular font-semibold text-right ${
              telemetry.wsConnected
                ? 'text-emerald-400'
                : telemetry.lanStatus === 'connecting'
                  ? 'text-sky-300'
                  : 'text-amber-400'
            }`}
          >
            {statusText}
          </span>
        </div>

        {telemetry.wsConnected && (
          <div className="text-[11px] text-slate-300">
            <span className="text-slate-400">Players in Room: </span>
            <span className="text-emerald-300 font-medium">
              {playerName} (You)
              {telemetry.roomPeers.length > 0
                ? `, ${telemetry.roomPeers.join(', ')}`
                : ' — open Invite Link or same Room Code on Phone/PC'}
            </span>
          </div>
        )}

        {lanIps.length > 0 && (
          <div className="text-[11px] text-slate-300 font-mono-tabular truncate">
            Same-Wi-Fi Host URL: http://{lanIps[0]}:3000
          </div>
        )}

        {tailscaleIps.length > 0 && (
          <div className="text-[11px] text-sky-300 font-mono-tabular truncate">
            Tailscale Host: http://{tailscaleIps[0]}:3000
            {hostName ? ` (or ${hostName}:3000)` : ''}
          </div>
        )}

        {activeRooms.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-slate-400">Active Rooms:</span>
            {activeRooms.map((r) => (
              <button
                key={r.roomId}
                type="button"
                onClick={() => {
                  setRoomCode(r.roomId);
                  setPlayMode('multiplayer');
                  onReconnectLan(hostDraft.trim(), r.roomId);
                }}
                className="px-2 py-0.5 rounded bg-slate-950 border border-sky-500/50 text-[11px] font-mono-tabular text-sky-300 hover:bg-slate-800 cursor-pointer"
              >
                {r.roomId} ({r.playerCount})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Direct P2P with Short 6-Char Pair Code */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/70">
        <button
          type="button"
          onClick={() => setP2pOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-left text-[11px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
        >
          <span>Quick 6-Char P2P Pair Code (Phone ↔ Computer)</span>
          <span className="font-mono-tabular text-slate-400">{p2pOpen ? 'Hide ▲' : 'Open ▼'}</span>
        </button>

        {p2pOpen && (
          <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 space-y-2.5 text-[11px]">
            <p className="text-slate-400 leading-snug">
              Pair 1 Phone and 1 Computer directly using a 6-character code — no long text copy-paste needed.
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setP2pMode('host');
                  setP2pMessage('');
                }}
                className={`py-1.5 rounded-md font-semibold border cursor-pointer ${
                  p2pMode === 'host'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                1. Host (Get Code)
              </button>
              <button
                type="button"
                onClick={() => {
                  setP2pMode('guest');
                  setP2pMessage('');
                }}
                className={`py-1.5 rounded-md font-semibold border cursor-pointer ${
                  p2pMode === 'guest'
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                2. Join (Enter Code)
              </button>
            </div>

            {p2pMode === 'host' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={p2pBusy}
                  onClick={handleCreateP2PInvite}
                  className="w-full py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {p2pBusy ? 'Generating Code...' : 'Generate 6-Char Pair Code'}
                </button>

                {p2pShortCode && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-amber-400/60">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Your Pair Code</div>
                      <div className="text-xl font-mono-tabular font-bold tracking-[0.25em] text-amber-300">
                        {p2pShortCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(p2pShortCode, 'short')}
                      className="px-3 py-1.5 rounded bg-slate-800 border border-slate-600 text-slate-100 font-semibold cursor-pointer"
                    >
                      {copiedFlag === 'short' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {/* Offline fallback UI shown ONLY if no signaling server could issue a 6-char code */}
                {!p2pShortCode && p2pInviteOut && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        value={p2pInviteOut}
                        className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-[10px] text-amber-200"
                      />
                      <button
                        type="button"
                        onClick={() => copyText(p2pInviteOut, 'invite')}
                        className="px-2.5 py-1.5 rounded bg-slate-800 border border-slate-600 text-slate-200 font-semibold cursor-pointer"
                      >
                        {copiedFlag === 'invite' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Paste Reply Code (VP2D:...)"
                        value={p2pInputCode}
                        onChange={(e) => setP2pInputCode(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-[10px] text-slate-100 placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        disabled={p2pBusy || !p2pInputCode.trim()}
                        onClick={handleAcceptOfflineAnswer}
                        className="px-2.5 py-1.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold uppercase cursor-pointer disabled:opacity-50"
                      >
                        Link
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Enter 6-Char Code (e.g. K7M9P2)"
                    value={p2pInputCode}
                    onChange={(e) => setP2pInputCode(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-xs uppercase text-slate-100 placeholder:text-slate-500 placeholder:normal-case"
                  />
                  <button
                    type="button"
                    disabled={p2pBusy || !p2pInputCode.trim()}
                    onClick={handleJoinP2PInvite}
                    className="px-3.5 py-2 rounded bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    {p2pBusy ? '...' : 'Join'}
                  </button>
                </div>
                {p2pAnswerOut && (
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={p2pAnswerOut}
                      className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-[10px] text-sky-200"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(p2pAnswerOut, 'answer')}
                      className="px-2.5 py-1.5 rounded bg-slate-800 border border-slate-600 text-slate-200 font-semibold cursor-pointer"
                    >
                      {copiedFlag === 'answer' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {p2pMessage && <div className="text-amber-300 leading-snug">{p2pMessage}</div>}

            {p2pBridgeRef.current && (
              <button
                type="button"
                onClick={handleDisconnectP2P}
                className="text-rose-300 hover:text-rose-200 underline cursor-pointer"
              >
                Disconnect Direct P2P &amp; Return to Room Mode
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
