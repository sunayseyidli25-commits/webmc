import {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  FileWarning,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCw,
  Settings,
  Smartphone,
} from 'lucide-react';
import type {PublicServerConfig} from '../types/server';

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  return /(Android|iPhone|iPad|iPod|Mobi)/i.test(ua) || coarse;
}

export function PlayPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [config, setConfig] = useState<PublicServerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isMobile] = useState<boolean>(() => detectMobileDevice());
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );
  const [forcePortraitPlay, setForcePortraitPlay] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  // Track viewport orientation to prevent portrait WebGL OOM allocations on phones
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Listen for WebGL context loss notifications from the embedded ZefirCraft iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data && event.data.type === 'zefircraft:webglcontextlost') {
        setWebglLost(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Load public server configuration and poll while client auto-provisioning runs
  useEffect(() => {
    let active = true;
    let pollTimer: number | undefined;

    const loadConfig = async (isInitial: boolean) => {
      try {
        const res = await fetch('/api/public-config');
        if (!res.ok) return;
        const data = (await res.json()) as PublicServerConfig;
        if (!active) return;
        setConfig(data);
        if (!data.clientReady && data.clientProvisioning) {
          pollTimer = window.setTimeout(() => {
            void loadConfig(false);
          }, 2500);
        }
      } catch {
        // Fallback handled in UI
      } finally {
        if (active && isInitial) setLoading(false);
      }
    };

    void loadConfig(true);

    return () => {
      active = false;
      if (pollTimer !== undefined) {
        window.clearTimeout(pollTimer);
      }
    };
  }, []);

  // Track active browser player presence while /play is open
  useEffect(() => {
    const clientId = createSessionId();

    const sendHeartbeat = () => {
      fetch('/api/presence', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({clientId}),
      }).catch(() => {});
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 20000);

    return () => {
      window.clearInterval(interval);
      fetch(`/api/presence/${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
        keepalive: true,
      }).catch(() => {});
    };
  }, []);

  // Sync fullscreen state with browser Fullscreen API
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser permission rejection
    }
  };

  const handleCopyWs = async () => {
    if (!config?.wsUrl) return;
    try {
      await navigator.clipboard.writeText(config.wsUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleRestartClient = () => {
    setWebglLost(false);
    setIframeKey((k) => k + 1);
  };

  const wsUrl = config?.wsUrl ?? 'wss://ws.example.com';
  const waitLandscape = isMobile && isPortrait && !forcePortraitPlay;
  const clientSrc = isMobile
    ? `/client/index.html?server=${encodeURIComponent(wsUrl)}&device=mobile-low&gpu=weak`
    : `/client/index.html?server=${encodeURIComponent(wsUrl)}`;

  return (
    <div
      ref={containerRef}
      className="relative h-dvh w-screen overflow-hidden bg-[#05080F] text-slate-100"
    >
      {/* Floating top overlay controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#070B12]/85 px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-md transition-colors hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Siteye Dön</span>
          </Link>

          <button
            type="button"
            onClick={handleCopyWs}
            title="WebSocket sunucu adresini kopyala"
            className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#070B12]/85 px-3 py-2 text-xs text-slate-300 backdrop-blur-md transition-colors hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span className="font-mono">{wsUrl}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {config?.clientReady && !waitLandscape && (
            <button
              type="button"
              onClick={handleRestartClient}
              title="İstemciyi Yeniden Başlat"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#070B12]/85 px-3 py-2 text-xs font-semibold text-slate-200 backdrop-blur-md transition-colors hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:text-sm"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Yenile</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#070B12]/85 px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-md transition-colors hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:text-sm"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
                <span>Tam Ekrandan Çık</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>Tam Ekran</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main game viewport */}
      {loading ? (
        <div className="flex h-full w-full items-center justify-center">
          <p className="text-sm text-slate-400">Oyun istemcisi hazırlanıyor...</p>
        </div>
      ) : !config?.clientReady ? (
        <div className="flex h-full w-full items-center justify-center px-4 pt-14">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0E1522] p-6 sm:p-8">
            <div className="flex items-start gap-3.5">
              {config?.clientProvisioning ? (
                <Loader2
                  className="mt-0.5 h-6 w-6 animate-spin text-sky-400 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <FileWarning className="mt-0.5 h-6 w-6 text-sky-400 shrink-0" aria-hidden="true" />
              )}
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-50">
                  {config?.clientProvisioning
                    ? 'Oyun İstemcisi Hazırlanıyor'
                    : 'Oyun İstemcisi Henüz Hazır Değil'}
                </h1>
                {config?.clientProvisioning ? (
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    Sunucu oyun istemcisini otomatik olarak indirip Türkçe hazırlıyor. İşlem
                    tamamlandığında oyun kendiliğinden başlayacaktır.
                  </p>
                ) : (
                  <>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      Tarayıcı istemcisini başlatmak için yönetici panelinden otomatik kurulumu
                      başlatabilir veya{' '}
                      <code className="font-mono text-sky-300">.zip</code> /{' '}
                      <code className="font-mono text-sky-300">.html</code> istemci dosyasını
                      yükleyebilirsiniz.
                    </p>
                    {config?.clientError && (
                      <p className="mt-2 text-xs text-amber-300">{config.clientError}</p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-5 text-xs text-slate-400">
              <div>
                <span>Tanımlı Sunucu: </span>
                <code className="font-mono text-sky-300">{wsUrl}</code>
              </div>

              <div className="flex items-center gap-3">
                {config?.showAdminEntry && !config?.clientProvisioning && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400/60 hover:text-sky-300"
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Yönetici Paneli</span>
                  </Link>
                )}
                <Link
                  to="/"
                  className="inline-flex items-center rounded-lg bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  Ana Sayfaya Dön
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : waitLandscape ? (
        <div className="flex h-full w-full items-center justify-center px-5 pt-14">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0E1522] p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/10 text-sky-300">
              <Smartphone className="h-6 w-6 -rotate-90" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-slate-50">
              Cihazınızı Yatay Çevirin
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Mobil tarayıcılarda grafik belleği taşmasını önlemek ve oyunu akıcı oynatmak için
              ekranı yatay konuma çevirin. Yatay moda geçildiğinde oyun otomatik başlar.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setForcePortraitPlay(true)}
                className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400/60 hover:text-sky-300"
              >
                Yine de Dikey Başlat
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <iframe
            key={iframeKey}
            title="ZefirCraft Web İstemcisi"
            src={clientSrc}
            className="h-full w-full border-0 bg-black"
            allow="fullscreen; autoplay; clipboard-read; clipboard-write"
          />

          {webglLost && (
            <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-lg flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-[#0E1522]/95 px-4 py-3 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
              <span>
                Grafik belleği (WebGL) sıfırlandı. İstemciyi düşük bellek moduyla yeniden
                başlatabilirsiniz.
              </span>
              <button
                type="button"
                onClick={handleRestartClient}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap shrink-0"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Yeniden Başlat</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
