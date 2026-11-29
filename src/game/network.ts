export interface ResolvedLanTarget {
  httpBase: string;
  wsUrl: string;
  needsExplicitHost: boolean;
  displayHost: string;
}

export interface ActiveLanRoom {
  roomId: string;
  playerCount: number;
  maxHp: number;
  staminaPreset: string;
}

export function isCapacitorLocalOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const port = window.location.port;
  const proto = window.location.protocol;
  // Capacitor Android serves bundled files from http://localhost or https://localhost (port empty)
  return (host === 'localhost' && port === '') || proto === 'capacitor:' || proto === 'file:';
}

export function resolveLanTarget(customServerUrl: string): ResolvedLanTarget {
  const raw = customServerUrl.trim();

  if (raw) {
    let cleaned = raw.replace(/\/+$/, '').replace(/\/ws$/i, '');

    if (/^wss?:\/\//i.test(cleaned)) {
      const wsUrl = `${cleaned}/ws`;
      const httpBase = cleaned.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
      return {
        httpBase,
        wsUrl,
        needsExplicitHost: false,
        displayHost: httpBase.replace(/^https?:\/\//i, ''),
      };
    }

    if (/^https?:\/\//i.test(cleaned)) {
      const wsBase = cleaned.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
      return {
        httpBase: cleaned,
        wsUrl: `${wsBase}/ws`,
        needsExplicitHost: false,
        displayHost: cleaned.replace(/^https?:\/\//i, ''),
      };
    }

    // Bare IP or hostname (e.g. "192.168.1.15:3000", "192.168.1.15", or "my-app.run.app")
    const isPrivateIpOrLocal =
      /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(cleaned) ||
      /^localhost(:\d+)?$/i.test(cleaned) ||
      /\.local(:\d+)?$/i.test(cleaned);

    if (isPrivateIpOrLocal) {
      if (!/:\d+$/.test(cleaned)) {
        cleaned = `${cleaned}:3000`;
      }
      return {
        httpBase: `http://${cleaned}`,
        wsUrl: `ws://${cleaned}/ws`,
        needsExplicitHost: false,
        displayHost: cleaned,
      };
    }

    // Public domain without scheme -> default to https / wss
    return {
      httpBase: `https://${cleaned}`,
      wsUrl: `wss://${cleaned}/ws`,
      needsExplicitHost: false,
      displayHost: cleaned,
    };
  }

  // No custom host provided -> auto-detect current server origin
  if (typeof window === 'undefined' || isCapacitorLocalOrigin()) {
    return {
      httpBase: '',
      wsUrl: '',
      needsExplicitHost: true,
      displayHost: 'Not Configured',
    };
  }

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return {
    httpBase: window.location.origin,
    wsUrl: `${proto}//${window.location.host}/ws`,
    needsExplicitHost: false,
    displayHost: window.location.host,
  };
}

export async function probeLanServer(customServerUrl: string): Promise<{
  ok: boolean;
  localIPs: string[];
  activeRooms: ActiveLanRoom[];
  error?: string;
}> {
  const target = resolveLanTarget(customServerUrl);
  if (target.needsExplicitHost || !target.httpBase) {
    return {
      ok: false,
      localIPs: [],
      activeRooms: [],
      error: 'Enter your LAN host IP (e.g. 192.168.1.10:3000) or deployed server URL.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${target.httpBase}/api/ping`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, localIPs: [], activeRooms: [], error: `Server responded HTTP ${res.status}` };
    }
    const data = await res.json();
    return {
      ok: true,
      localIPs: Array.isArray(data?.localIPs) ? data.localIPs : [],
      activeRooms: Array.isArray(data?.activeRooms) ? data.activeRooms : [],
    };
  } catch {
    window.clearTimeout(timer);
    return {
      ok: false,
      localIPs: [],
      activeRooms: [],
      error: `Could not reach ${target.displayHost}. Check same Wi-Fi & port 3000.`,
    };
  }
}
