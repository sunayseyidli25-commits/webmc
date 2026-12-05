import {Link} from 'react-router-dom';

interface NavbarProps {
  serverName: string;
}

// Strict 3-zone top bar: wordmark | concise single-line links | single primary CTA
export function Navbar({serverName}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B12]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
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
          className="hidden sm:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <a
            href="#baglanti"
            className="hover:text-sky-300 hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            Sunucu Adresi
          </a>
          <Link
            to="/play"
            className="hover:text-sky-300 hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-sm"
          >
            Web İstemcisi
          </Link>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <Link
            to="/play"
            className="inline-flex items-center justify-center rounded-lg bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B12]"
          >
            Hemen Oyna
          </Link>
        </div>
      </div>
    </header>
  );
}
