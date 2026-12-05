import {useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight, Snowflake} from 'lucide-react';
import {GAME_MODES} from '../data/gameModes';
import type {GameModeItem} from '../types/server';

function GameModeCard({mode}: {mode: GameModeItem}) {
  const [imgError, setImgError] = useState(false);

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0E1522] transition-colors duration-150 hover:border-sky-400/50 ${
        mode.featured ? 'md:col-span-2 lg:grid lg:grid-cols-12' : ''
      }`}
    >
      {/* Visual container */}
      <div
        className={`relative overflow-hidden bg-slate-950 ${
          mode.featured ? 'aspect-[16/10] lg:col-span-6 lg:aspect-auto lg:h-full' : 'aspect-[4/3]'
        }`}
      >
        {!imgError ? (
          <img
            src={mode.image}
            alt={`${mode.title} oyun modu görseli`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0F1B2E] to-[#070B12] p-6 text-center">
            <Snowflake className="h-8 w-8 text-sky-400" aria-hidden="true" />
            <span className="font-display text-lg font-semibold text-slate-100">{mode.title}</span>
          </div>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0E1522] via-transparent to-transparent opacity-70"
        />
      </div>

      {/* Content block */}
      <div
        className={`flex flex-1 flex-col justify-between p-6 ${
          mode.featured ? 'lg:col-span-6 lg:p-8' : ''
        }`}
      >
        <div>
          <p className="text-xs font-medium text-sky-300">{mode.subtitle}</p>
          <h3 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-50">
            {mode.title}
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-[15px]">
            {mode.description}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-4">
          {/* Unboxed metadata with typographic dot separators */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            {mode.meta.map((item, idx) => (
              <span key={item} className="inline-flex items-center gap-2">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                )}
                <span>{item}</span>
              </span>
            ))}
          </div>

          <Link
            to="/play"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 transition-colors hover:text-sky-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            <span>Oyna</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}

// Responsive game modes showcase for Skyblock, BedWars, Survival, and 1v1 Arena
export function GameModesSection() {
  return (
    <section id="oyun-modlari" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-50 text-balance sm:text-4xl">
            Oyun Modları
          </h2>
          <p className="mt-2 max-w-2xl text-base text-slate-400">
            İster ada inşa et, ister takımınla yatakları savun. Tüm modlara tek tarayıcı penceresinden katıl.
          </p>
        </div>

        <Link
          to="/play"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
        >
          <span>İstemciyi Başlat</span>
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {GAME_MODES.map((mode) => (
          <GameModeCard key={mode.id} mode={mode} />
        ))}
      </div>
    </section>
  );
}
