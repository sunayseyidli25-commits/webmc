import {Link} from 'react-router-dom';

interface FooterProps {
  serverName: string;
  showAdminEntry?: boolean;
}

// Quiet, clean footer with wordmark and essential site links
export function Footer({serverName, showAdminEntry}: FooterProps) {
  return (
    <footer className="border-t border-slate-800/80 bg-[#070B12] py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
        <div>
          <span className="font-display text-lg font-bold text-slate-100">{serverName}</span>
          <p className="mt-1 text-xs text-slate-500">
            © {new Date().getFullYear()} {serverName}. Tarayıcı tabanlı Minecraft sunucu platformu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-slate-400">
          <a href="#oyun-modlari" className="hover:text-slate-200 transition-colors">
            Oyun Modları
          </a>
          <Link to="/play" className="hover:text-slate-200 transition-colors">
            Oyna
          </Link>
          {showAdminEntry && (
            <Link to="/admin" className="hover:text-slate-200 transition-colors">
              Yönetim Paneli
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}
