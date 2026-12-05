import {useEffect, useState} from 'react';
import {Navbar} from '../components/Navbar';
import {HeroSection} from '../components/HeroSection';
import {Footer} from '../components/Footer';
import {SnowCanvas} from '../components/SnowCanvas';
import type {PublicServerConfig} from '../types/server';

const FALLBACK_CONFIG: PublicServerConfig = {
  wsUrl: 'wss://ws.example.com',
  serverName: 'ZefirCraft',
  motd: 'Tarayıcıdan İndirmeden Oyna · zefircraft.us.ci',
  activePlayers: 0,
  clientReady: false,
  clientFiles: {
    indexHtml: false,
    classesJs: false,
    assetsEpk: false,
    workers: false,
  },
  showAdminEntry: false,
};

export function LandingPage() {
  const [config, setConfig] = useState<PublicServerConfig>(FALLBACK_CONFIG);

  useEffect(() => {
    let active = true;

    const fetchConfig = async () => {
      try {
        const res = await fetch('/api/public-config');
        if (!res.ok) return;
        const data = (await res.json()) as PublicServerConfig;
        if (active) setConfig(data);
      } catch {
        // Keep initial defaults if API is temporarily unreachable
      }
    };

    fetchConfig();
    const timer = window.setInterval(fetchConfig, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-[#070B12] text-slate-100">
      <SnowCanvas />
      <div className="relative z-20 flex min-h-screen flex-col">
        <Navbar serverName={config.serverName} />
        <main className="flex flex-1 items-center">
          <HeroSection config={config} />
        </main>
        <Footer serverName={config.serverName} showAdminEntry={config.showAdminEntry} />
      </div>
    </div>
  );
}
