import React, { useState, useEffect, useRef } from 'react';
import { PlayMode, HudTelemetry } from './ArenaCanvas';
import {
  ActiveLanRoom,
  probeLanServer,
  resolveLanTarget,
  scanCommonLanHosts,
} from '../game/network';
import { DirectP2PBridge } from '../game/p2p';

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
  const [activeRooms, setActiveRooms] = useState<ActiveLanRoom[]>([]);

  // Direct P2P (WebRTC) pairing state
  const [p2pOpen, setP2pOpen] = useState(false);
  const [p2pMode, setP2pMode] = useState<'host' | 'guest'>('host');
  const [p2pInviteOut, setP2pInviteOut] = useState('');
  const [p2pAnswerOut, setP2pAnswerOut] = useState('');
  const [p2pInputCode, setP2pInputCode] = useState('');
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pMessage, setP2pMessage] = useState('');
  const [copiedFlag, setCopiedFlag] = useState<'invite' | 'answer' | null>(null);
  const p2pBridgeRef = useRef<DirectP2PBridge | null>(null);

  useEffect(() => {
    setHostDraft(lanServerUrl);
  }, [lanServerUrl]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    probeLanServer(lanServerUrl).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setLanIps(res.localIPs);
        onLanIpsDiscovered?.(res.localIPs);
        setActiveRooms(res.activeRooms);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [active, lanServerUrl, onLanIpsDiscovered]);

  const target = resolveLanTarget(hostDraft);

  const handleConnectLanHost = async () => {
    const trimmed = hostDraft.trim();
    setLanServerUrl(trimmed);
    setProbing(true);
    setProbeMessage('Testing LAN host...');
    const res = await probeLanServer(trimmed);
    setProbing(false);
    if (res.ok) {
      setLanIps(res.localIPs);
      onLanIpsDiscovered?.(res.localIPs);
      setActiveRooms(res.activeRooms);
      setProbeMessage('Host reachable! Joining LAN room...');
      setPlayMode('multiplayer');
      onReconnectLan(trimmed, roomCode);
    } else {
      setProbeMessage(res.error || 'Could not reach LAN host.');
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
          onLanIpsDiscovered?.(res.localIPs);
          setActiveRooms(res.activeRooms);
        }
        setProbeMessage(`Found LAN host at ${best}! Connecting...`);
        setPlayMode('multiplayer');
        onReconnectLan(best, roomCode);
      } else {
        setProbeMessage(
          'No PC LAN host found on common Wi-Fi IPs. Enter Host IP manually or use Direct P2P below.'
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const copyText = async (text: string, which: 'invite' | 'answer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(which);
      window.setTimeout(() => setCopiedFlag(null), 1600);
    } catch {
      setP2pMessage('Copy manually from the text box.');
    }
  };

  const handleCreateP2PInvite = async () => {
    setP2pBusy(true);
    setP2pMessage('Creating WebRTC hotspot invite...');
    setP2pAnswerOut('');
    try {
      const bridge = new DirectP2PBridge();
      p2pBridgeRef.current = bridge;
      const invite = await bridge.createHostInvite();
      setP2pInviteOut(invite);
      setP2pMessage('Share this Invite Code with the other player, then paste their Reply Code below.');
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Failed to create P2P invite.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleAcceptP2PAnswer = async () => {
    const bridge = p2pBridgeRef.current;
    if (!bridge || !p2pInputCode.trim()) return;
    setP2pBusy(true);
    setP2pMessage('Linking directly with guest phone...');
    try {
      setPlayMode('multiplayer');
      onAttachDirectP2P(bridge);
      await bridge.acceptHostAnswer(p2pInputCode.trim());
      setP2pMessage('Direct P2P tunnel negotiated!');
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Invalid Reply Code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleJoinP2PInvite = async () => {
    if (!p2pInputCode.trim()) return;
    setP2pBusy(true);
    setP2pMessage('Generating P2P Reply Code...');
    try {
      const bridge = new DirectP2PBridge();
      p2pBridgeRef.current = bridge;
      setPlayMode('multiplayer');
      onAttachDirectP2P(bridge);
      const reply = await bridge.joinFromInvite(p2pInputCode.trim());
      setP2pAnswerOut(reply);
      setP2pMessage('Copy this Reply Code and send it back to the Host to open the match.');
    } catch (err) {
      setP2pMessage(err instanceof Error ? err.message : 'Invalid Invite Code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleDisconnectP2P = () => {
    p2pBridgeRef.current = null;
    onDisconnectDirectP2P();
    setP2pInviteOut('');
    setP2pAnswerOut('');
    setP2pInputCode('');
    setP2pMessage('Switched back to standard LAN server mode.');
  };

  const statusText = telemetry.wsConnected
    ? `Connected · ${telemetry.connectedPeers + 1} in ${roomCode}`
    : telemetry.lanStatus === 'needs-host'
      ? 'Set Host IP or use Direct P2P'
      : telemetry.lanStatus === 'connecting'
        ? 'Connecting...'
        : telemetry.lanError || 'Not connected';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Callsign & Shared Room Code */}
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
        <label className="block">
          <span className="text-[11px] text-slate-300 block mb-1">Shared LAN Room Code</span>
          <input
            type="text"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            maxLength={12}
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tabular text-sky-300 uppercase focus:outline-none focus:border-sky-400"
          />
        </label>
      </div>

      {/* LAN Host IP / URL + Connect + Scan Wi-Fi */}
      <div className="space-y-1.5">
        <label className="block">
          <span className="text-[11px] text-slate-300 block mb-1">
            LAN Host IP / Server URL (blank = Auto on browser)
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="e.g. 192.168.1.15:3000"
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

      {/* Live LAN Status, Roster & Active Rooms */}
      <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span>LAN Sync Status:</span>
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
              {telemetry.roomPeers.length > 0 ? `, ${telemetry.roomPeers.join(', ')}` : ' — waiting for peers'}
            </span>
          </div>
        )}

        {lanIps.length > 0 && (
          <div className="text-[11px] text-slate-300 font-mono-tabular truncate">
            Same-Wi-Fi Host URL: http://{lanIps[0]}:3000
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

      {/* Collapsible Serverless Phone-to-Phone Direct P2P Pairing */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/70">
        <button
          type="button"
          onClick={() => setP2pOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-left text-[11px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
        >
          <span>Direct P2P (Phone-to-Phone Hotspot · No PC Server)</span>
          <span className="font-mono-tabular text-slate-400">{p2pOpen ? 'Hide ▲' : 'Open ▼'}</span>
        </button>

        {p2pOpen && (
          <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 space-y-2.5 text-[11px]">
            <p className="text-slate-400 leading-snug">
              Play 1v1 between two Android phones or laptops on the same Wi-Fi / hotspot without running a server.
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
                1. Host Match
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
                2. Join Match
              </button>
            </div>

            {p2pMode === 'host' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={p2pBusy}
                  onClick={handleCreateP2PInvite}
                  className="w-full py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {p2pBusy ? 'Preparing...' : 'Create P2P Invite Code'}
                </button>
                {p2pInviteOut && (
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
                )}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Paste Guest Reply Code (VP2PA:...)"
                    value={p2pInputCode}
                    onChange={(e) => setP2pInputCode(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-[10px] text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={p2pBusy || !p2pInputCode.trim()}
                    onClick={handleAcceptP2PAnswer}
                    className="px-2.5 py-1.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    Link
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Paste Host Invite Code (VP2PO:...)"
                    value={p2pInputCode}
                    onChange={(e) => setP2pInputCode(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-[10px] text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={p2pBusy || !p2pInputCode.trim()}
                    onClick={handleJoinP2PInvite}
                    className="px-2.5 py-1.5 rounded bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    Reply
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

            {p2pMessage && <div className="text-amber-300">{p2pMessage}</div>}

            {p2pBridgeRef.current && (
              <button
                type="button"
                onClick={handleDisconnectP2P}
                className="text-rose-300 hover:text-rose-200 underline cursor-pointer"
              >
                Disconnect Direct P2P &amp; Return to LAN Server
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
