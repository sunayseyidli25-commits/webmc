import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Check, Copy, Play, Users} from 'lucide-react';
import type {PublicServerConfig} from '../types/server';

interface HeroSectionProps {
  config: PublicServerConfig;
}

const HERO_IMAGE = '/src/assets/images/hero_winter_citadel_1796462674254.jpg';

// Dominant above-the-fold winter citadel hero with primary PLAY NOW CTA and live player counter
export function HeroSection({config}: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(config.wsUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="relative overflow-hidden border-b border-slate-800/80">
      {/* Full-bleed winter citadel artwork with measured contrast scrim */}
      <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-20">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left column: Value proposition, live counter, primary CTA */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-sm font-medium text-sky-300">
              {config.motd || 'Tarayıcıdan İndirmeden Oyna · Kış Sezonu'}
            </p>

            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-slate-50 text-balance sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
              İndirmeden, Doğrudan Tarayıcıda Minecraft Oyna
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Ekstra kurulum veya başlatıcı gerekmez. Tek tıkla tam ekran tarayıcı istemcisini aç,
              Skyblock, BedWars, Survival ve 1v1 Arena modlarında arkadaşlarınla buluş.
            </p>

            {/* Primary CTA and live player count */}
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link
                to="/play"
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-sky-400 px-8 py-4 text-base font-bold text-slate-950 shadow-[0_0_28px_rgba(56,189,248,0.28)] transition-all duration-150 hover:bg-sky-300 hover:shadow-[0_0_36px_rgba(56,189,248,0.42)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B12]"
              >
                <Play className="h-5 w-5 fill-slate-950" aria-hidden="true" />
                <span>HEMEN OYNA</span>
              </Link>

              <div className="flex items-center gap-2.5 text-sm text-slate-200">
                <Users className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
                <span className="font-mono font-semibold tabular-nums text-slate-50">
                  {config.activePlayers}
                </span>
                <span className="text-slate-400">çevrimiçi oyuncu</span>
              </div>
            </div>

            {/* Unboxed metadata strip + copyable WebSocket address */}
            <div
              id="baglanti"
              className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-800/80 pt-5 text-sm text-slate-400"
            >
              <span>WebSocket Sunucusu:</span>
              <code className="font-mono text-xs text-sky-300 sm:text-sm">{config.wsUrl}</code>
              <button
                type="button"
                onClick={handleCopyAddress}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    <span>Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Adresi Kopyala</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right column: 16:9 Winter Citadel focal visual */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0E1522] sm:min-h-[340px]">
              {!imgError ? (
                <img
                  src={HERO_IMAGE}
                  alt="KuzeyMC kış temalı kale ve kuzey ışıkları"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[320px] items-center justify-center bg-gradient-to-br from-[#0E1522] via-[#132036] to-[#070B12] p-8 text-center">
                  <span className="font-display text-2xl font-semibold text-sky-300">
                    {config.serverName} · Kış Arenası
                  </span>
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B12]/80 via-[#070B12]/15 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 px-5 py-4 text-xs text-slate-300">
                <span>Eaglercraft 26.3 Web İstemcisi</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="truncate text-sky-300">
                  {config.clientReady ? 'Tarayıcı İstemcisi Hazır' : 'İstemci Dosyaları Bekleniyor'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
