export interface ResolvedLanTarget {
  httpBase: string;
  wsUrl: string;
  needsExplicitHost: boolean;
  mixedContentBlocked: boolean;
  displayHost: string;
}

export interface ActiveLanRoom {
  roomId: string;
  playerCount: number;
  maxHp: number;
  staminaPreset: string;
  players?: string[];
}

export function isCapacitorLocalOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const port = window.location.port;
  const proto = window.location.protocol;
  // Capacitor Android serves bundled files from http://localhost or https://localhost (port empty)
  return (host === 'localhost' && port === '') || proto === 'capacitor:' || proto === 'file:';
}

export function isTailscaleIpv4(ip: string): boolean {
  const match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const o1 = Number(match[1]);
  const o2 = Number(match[2]);
  return o1 === 100 && o2 >= 64 && o2 <= 127;
}

function isLocalLanOrTailscaleHost(hostWithoutPort: string): boolean {
  return (
    /^(\d{1,3}\.){3}\d{1,3}$/.test(hostWithoutPort) ||
    /^localhost$/i.test(hostWithoutPort) ||
    /\.local$/i.test(hostWithoutPort) ||
    /\.ts\.net$/i.test(hostWithoutPort) ||
    // Tailscale MagicDNS short hostnames (e.g. "gaming-pc" or "desktop-123")
    /^[a-z0-9-]+$/i.test(hostWithoutPort)
  );
}

function checkMixedContent(httpBase: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'https:' && httpBase.startsWith('http://');
}

export function resolveLanTarget(customServerUrl: string): ResolvedLanTarget {
  const envDefault =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_LAN_SERVER_URL) ||
    '';
  const raw = (customServerUrl || envDefault).trim();

  if (raw) {
    // Support full URLs, bare IP:port, Tailscale IPs (100.x.y.z), MagicDNS (pc or pc.tailnet.ts.net), ws://, wss://
    const hasScheme = /^(https?|wss?):\/\//i.test(raw);
    let candidate = raw;
    if (!hasScheme) {
      const hostOnly = raw.split('/')[0].split('?')[0].split('#')[0];
      const hostNoPort = hostOnly.split(':')[0];
      const explicitPortMatch = hostOnly.match(/:(\d+)$/);
      const isLocalOrTailscale = isLocalLanOrTailscaleHost(hostNoPort);
      const isCustomNonTlsPort = Boolean(explicitPortMatch && explicitPortMatch[1] !== '443');
      const withPort =
        isLocalOrTailscale && !explicitPortMatch ? `${hostOnly}:3000` : hostOnly;
      const scheme = isLocalOrTailscale || isCustomNonTlsPort ? 'http' : 'https';
      candidate = `${scheme}://${withPort}`;
    }

    try {
      const parsed = new URL(candidate);
      const isWsScheme = parsed.protocol === 'ws:' || parsed.protocol === 'wss:';
      const httpProtocol = isWsScheme
        ? parsed.protocol === 'wss:'
          ? 'https:'
          : 'http:'
        : parsed.protocol;
      const wsProtocol = httpProtocol === 'https:' ? 'wss:' : 'ws:';

      const httpBase = `${httpProtocol}//${parsed.host}`;
      const wsUrl = `${wsProtocol}//${parsed.host}/ws`;
      const mixedContentBlocked = checkMixedContent(httpBase);

      return {
        httpBase,
        wsUrl,
        needsExplicitHost: false,
        mixedContentBlocked,
        displayHost: parsed.host,
      };
    } catch {
      // Fallback string normalization
      const cleaned = raw.replace(/\/+$/, '').replace(/\/ws$/i, '');
      const httpBase = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
      const wsUrl = httpBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws';
      return {
        httpBase,
        wsUrl,
        needsExplicitHost: false,
        mixedContentBlocked: checkMixedContent(httpBase),
        displayHost: httpBase.replace(/^https?:\/\//i, ''),
      };
    }
  }

  // No custom host provided -> auto-detect current server origin
  if (typeof window === 'undefined' || isCapacitorLocalOrigin()) {
    return {
      httpBase: '',
      wsUrl: '',
      needsExplicitHost: true,
      mixedContentBlocked: false,
      displayHost: 'Not Configured',
    };
  }

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return {
    httpBase: window.location.origin,
    wsUrl: `${proto}//${window.location.host}/ws`,
    needsExplicitHost: false,
    mixedContentBlocked: false,
    displayHost: window.location.host,
  };
}

export async function probeLanServer(
  customServerUrl: string,
  timeoutMs = 4500
): Promise<{
  ok: boolean;
  localIPs: string[];
  tailscaleIPs: string[];
  hostname?: string;
  activeRooms: ActiveLanRoom[];
  appUrl?: string;
  error?: string;
}> {
  const target = resolveLanTarget(customServerUrl);
  if (target.needsExplicitHost || !target.httpBase) {
    return {
      ok: false,
      localIPs: [],
      tailscaleIPs: [],
      activeRooms: [],
      error:
        'Enter LAN / Tailscale Host IP (e.g. 192.168.1.10:3000 or 100.x.y.z:3000) or use Direct P2P.',
    };
  }

  if (target.mixedContentBlocked) {
    return {
      ok: false,
      localIPs: [],
      tailscaleIPs: [],
      activeRooms: [],
      error: `Browser HTTPS blocks ws://${target.displayHost}. Open http://${target.displayHost} directly, run "tailscale serve 3000" for an https://*.ts.net URL, or use the Android APK.`,
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${target.httpBase}/api/ping`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return {
        ok: false,
        localIPs: [],
        tailscaleIPs: [],
        activeRooms: [],
        error: `Server responded HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    return {
      ok: true,
      localIPs: Array.isArray(data?.localIPs) ? data.localIPs : [],
      tailscaleIPs: Array.isArray(data?.tailscaleIPs) ? data.tailscaleIPs : [],
      hostname: typeof data?.hostname === 'string' ? data.hostname : undefined,
      activeRooms: Array.isArray(data?.activeRooms) ? data.activeRooms : [],
      appUrl: typeof data?.appUrl === 'string' ? data.appUrl : undefined,
    };
  } catch {
    window.clearTimeout(timer);
    return {
      ok: false,
      localIPs: [],
      tailscaleIPs: [],
      activeRooms: [],
      error: `Could not reach ${target.displayHost}. Ensure host is running on same Wi-Fi or Tailscale tailnet (port 3000), or use Direct P2P.`,
    };
  }
}

/**
 * Probes common mobile hotspot / local router / emulator host addresses in parallel
 * so mobile APK players can find a PC/host server in one tap without typing IPs.
 */
export async function scanCommonLanHosts(): Promise<string[]> {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return [];
  }
  const candidates = [
    '192.168.43.1:3000', // Android Wi-Fi Hotspot gateway
    '192.168.137.1:3000', // Windows Mobile Hotspot gateway
    '172.20.10.1:3000', // iOS Personal Hotspot gateway
    '192.168.1.1:3000',
    '192.168.0.1:3000',
    '10.0.2.2:3000', // Android Emulator host loopback
  ];

  // Also test common .2-.12 addresses on 192.168.1.x & 192.168.0.x & 192.168.43.x
  for (let i = 2; i <= 12; i++) {
    candidates.push(`192.168.1.${i}:3000`);
    candidates.push(`192.168.0.${i}:3000`);
  }

  const results = await Promise.all(
    candidates.map(async (host) => {
      const res = await probeLanServer(host, 1200);
      return res.ok ? host : null;
    })
  );

  return results.filter((h): h is string => Boolean(h));
}
