import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

interface AndroidApkModalProps {
  isOpen: boolean;
  onClose: () => void;
  lanIps: string[];
  roomCode: string;
}

export const AndroidApkModal: React.FC<AndroidApkModalProps> = ({
  isOpen,
  onClose,
  lanIps,
  roomCode,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const sharedUrl = currentOrigin.includes('ais-dev-')
    ? currentOrigin.replace('ais-dev-', 'ais-pre-')
    : currentOrigin;
  const lanUrl = lanIps.length > 0 ? `http://${lanIps[0]}:3000` : currentOrigin;

  const copyCommand = () => {
    navigator.clipboard?.writeText('chmod +x build-android-apk.sh && ./build-android-apk.sh');
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const copyMobileUrl = () => {
    navigator.clipboard?.writeText(sharedUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="android-apk-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-auto"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.86)' }}
    >
      <div
        className="w-full max-w-[620px] max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 p-5 md:p-6 shadow-2xl space-y-5"
        style={{ backgroundColor: 'rgba(9, 13, 22, 0.98)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
              Android Mobile Deployment · Package ID: com.vectra.ar
            </div>
            <h2
              id="android-apk-modal-title"
              className="font-display text-2xl font-bold uppercase tracking-wide text-slate-50 mt-0.5"
            >
              Android APK & Mobile Installer
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Android APK Modal"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Option 1: Instant Android WebAPK Install (Zero-Build Native Home Screen APK via Android Chrome) */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
              01. Instant Android WebAPK Install (No SDK Needed)
            </h3>
            <span className="text-xs font-mono-tabular text-slate-400">
              Fullscreen · Offline Bots · Rear Camera
            </span>
          </div>

          {/* Why a preview URL might not open on mobile until enabled in AI Studio */}
          <div className="p-3 rounded-lg bg-slate-950 border border-amber-500/40 text-xs text-slate-200 space-y-1.5">
            <div className="font-semibold text-amber-400">
              Important: Why the Preview URL May Show an Error on Your Phone
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-300">
              <li>
                In the <strong>top-right bar of Google AI Studio</strong>, click the{' '}
                <strong className="text-white">Share</strong> button (and set access to Public / Anyone with link) <strong>OR</strong> click{' '}
                <strong className="text-white">Deploy to Cloud Run</strong> (rocket icon).
              </li>
              <li>
                Open that shared/deployed link in <strong>Chrome on your Android phone</strong>.
              </li>
              <li>
                Tap Chrome&apos;s menu <strong>(⋮)</strong> &rarr; <strong>Add to Home screen / Install app</strong>.
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {isInstalled ? (
              <span className="text-xs font-semibold text-emerald-400">
                Installed on Device (Standalone Mode Active)
              </span>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="px-4 py-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Install Android WebAPK Now
              </button>
            ) : null}

            <button
              type="button"
              onClick={copyMobileUrl}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono-tabular text-sky-300 cursor-pointer"
            >
              {copiedUrl ? 'Copied Shared URL!' : 'Copy Shared Mobile URL'}
            </button>

            { isIOS && (
              <span className="text-xs text-slate-400">
                On iOS Safari: Tap Share &rarr; Add to Home Screen.
              </span>
            )}
          </div>
        </div>

        {/* Option 2: Download Native Android APK Source Bundle (Capacitor + Gradle + AndroidManifest.xml) */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-400">
              02. Download Native Android APK Project (.apk Builder)
            </h3>
            <span className="text-xs font-mono-tabular text-slate-400">
              Capacitor + Gradle + GitHub Actions
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Includes pre-built <code className="text-slate-100">dist/</code> assets, <code className="text-slate-100">AndroidManifest.xml</code> (<code className="text-amber-300">CAMERA</code>, <code className="text-amber-300">INTERNET</code>, <code className="text-amber-300">GLES 3.0</code>), <code className="text-slate-100">MainActivity.java</code> (WebView WebRTC rear-camera auto-grant &amp; immersive fullscreen), <code className="text-slate-100">build-android-apk.sh</code>, and a GitHub Actions workflow that outputs <code className="text-amber-300">app-debug.apk</code>.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href="/api/android-apk-bundle"
              download="vectra-ar-android-apk-project.tar.gz"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download Android APK Project (.tar.gz)
            </a>

            <button
              type="button"
              onClick={copyCommand}
              className="px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono-tabular text-slate-200 cursor-pointer"
            >
              {copiedCmd ? 'Copied Build Command!' : 'Copy ./build-android-apk.sh'}
            </button>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800/90 font-mono-tabular text-[11px] text-slate-300 space-y-1">
            <div className="text-slate-400">Compile app-debug.apk locally or push to GitHub Actions:</div>
            <div className="text-amber-300">tar -xzf vectra-ar-android-apk-project.tar.gz</div>
            <div className="text-amber-300">chmod +x build-android-apk.sh && ./build-android-apk.sh</div>
            <div className="text-emerald-400">Output: android/app/build/outputs/apk/debug/app-debug.apk</div>
          </div>
        </div>

        {/* Option 3: Cross-Platform Local Wi-Fi / Hotspot Multiplayer Setup */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
            03. Cross-Platform Mobile Wi-Fi / Hotspot Sync
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Connect two or more Android phones (or phones + laptops) to the same Wi-Fi network or mobile hotspot and enter Room Code <strong className="text-sky-300 font-mono-tabular">{roomCode}</strong>.
          </p>
          <div className="text-xs font-mono-tabular text-slate-400">
            Host Endpoint: <span className="text-slate-200">{lanUrl}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
