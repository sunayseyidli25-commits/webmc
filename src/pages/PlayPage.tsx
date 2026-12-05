import {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  FileWarning,
  Maximize2,
  Minimize2,
  Settings,
} from 'lucide-react';
import type {PublicServerConfig} from '../types/server';

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function PlayPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [config, setConfig] = useState<PublicServerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Load public server configuration and client readiness
  useEffect(() => {
    let active = true;
    fetch('/api/public-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicServerConfig | null) => {
        if (active && data) {
          setConfig(data);
        }
      })
      .catch(() => {
        // Fallback handled in UI
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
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

  const wsUrl = config?.wsUrl ?? 'wss://ws.example.com';

  return (
    <div
      ref={containerRef}
      className="relative h-screen w-screen overflow-hidden bg-[#05080F] text-slate-100"
    >
      {/* Floating top overlay controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-3 p-3 sm:p-4">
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

        <button
          type="button"
          onClick={handleToggleFullscreen}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#070B12]/85 px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-md transition-colors hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:text-sm"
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

      {/* Main game viewport */}
      {loading ? (
        <div className="flex h-full w-full items-center justify-center">
          <p className="text-sm text-slate-400">Oyun istemcisi hazırlanıyor...</p>
        </div>
      ) : config?.clientReady ? (
        <iframe
          title="Eaglercraft 26.3 Web İstemcisi"
          src={`/client/index.html?server=${encodeURIComponent(wsUrl)}`}
          className="h-full w-full border-0 bg-black"
          allow="fullscreen; autoplay; clipboard-read; clipboard-write"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center px-4 pt-14">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0E1522] p-6 sm:p-8">
            <div className="flex items-start gap-3.5">
              <FileWarning className="mt-0.5 h-6 w-6 text-sky-400 shrink-0" aria-hidden="true" />
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-50">
                  Oyun İstemcisi Henüz Yüklenmedi
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Tarayıcı istemcisini başlatmak için yönetici panelinden Eaglercraft{' '}
                  <code className="font-mono text-sky-300">.zip</code> veya{' '}
                  <code className="font-mono text-sky-300">.html</code> dosyasını yüklemeniz
                  gerekiyor.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-5 text-xs text-slate-400">
              <div>
                <span>Tanımlı Sunucu: </span>
                <code className="font-mono text-sky-300">{wsUrl}</code>
              </div>

              <div className="flex items-center gap-3">
                {config?.showAdminEntry && (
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
      )}
    </div>
  );
}
