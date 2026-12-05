import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Menu, X} from 'lucide-react';

interface NavbarProps {
  serverName: string;
}

// Strict 3-zone top bar: wordmark | concise single-line links | single primary CTA
export function Navbar({serverName}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B12]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single text element wordmark */}
        <Link
          to="/"
          className="font-display text-xl font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
        >
          {serverName}
        </Link>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Ana menü"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <a
            href="#oyun-modlari"
            className="hover:text-sky-300 hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            Oyun Modları
          </a>
          <a
            href="#nasil-oynanir"
            className="hover:text-sky-300 hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            Nasıl Oynanır
          </a>
          <a
            href="#baglanti"
            className="hover:text-sky-300 hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            Sunucu Adresi
          </a>
        </nav>

        {/* Zone 3: Single primary action + mobile drawer trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/play"
            className="inline-flex items-center justify-center rounded-lg bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B12]"
          >
            Hemen Oyna
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800 text-slate-200 hover:bg-slate-900 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive mobile drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobil menü"
          className="border-t border-slate-800/80 bg-[#0A101B] px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-2 text-sm font-medium text-slate-200">
            <a
              href="#oyun-modlari"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-sky-300"
            >
              Oyun Modları
            </a>
            <a
              href="#nasil-oynanir"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-sky-300"
            >
              Nasıl Oynanır
            </a>
            <a
              href="#baglanti"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-sky-300"
            >
              Sunucu Adresi
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
