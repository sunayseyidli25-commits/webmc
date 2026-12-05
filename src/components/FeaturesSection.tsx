import {Link} from 'react-router-dom';

const STEPS = [
  {
    number: '01.',
    title: 'İndirme Yok, Bekleme Yok',
    description:
      'Hemen Oyna butonuna bastığında Eaglercraft 26.3 web istemcisi doğrudan tarayıcında açılır. Java veya harici başlatıcı kurman gerekmez.',
  },
  {
    number: '02.',
    title: 'Otomatik Sunucu Bağlantısı',
    description:
      'Çok Oyunculu sekmesine girdiğinde KuzeyMC WebSocket sunucusu hazır olarak listelenir. Tek tıkla lobiye bağlanabilirsin.',
  },
  {
    number: '03.',
    title: 'Her Cihazda Tam Ekran',
    description:
      'Masaüstü, dizüstü veya tablet tarayıcılarında tam ekran tuşunu kullanarak kesintisiz ve düşük gecikmeli bir deneyim yaşa.',
  },
];

// Concise editorial 3-step guide explaining browser gameplay
export function FeaturesSection() {
  return (
    <section
      id="nasil-oynanir"
      className="border-t border-slate-800/80 bg-[#0A101B]/60 py-16 lg:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-50 text-balance sm:text-4xl">
            Nasıl Oynanır?
          </h2>
          <p className="mt-2 text-base text-slate-400">
            Üç adımda tarayıcından sunucuya katıl ve kış sezonunu keşfet.
          </p>
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="flex flex-col justify-between border-t border-slate-800 pt-6"
            >
              <div>
                <span className="font-mono text-sm font-medium text-sky-300">{step.number}</span>
                <h3 className="mt-2 font-display text-xl font-semibold text-slate-50">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-400">{step.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl border border-slate-800 bg-[#0E1522] p-6 sm:flex-row sm:items-center sm:p-8">
          <div>
            <h3 className="font-display text-xl font-bold text-slate-50">
              Donmuş Kaleye Katılmaya Hazır mısın?
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              Tarayıcı istemcisini şimdi aç ve dilediğin oyun modunda yerini al.
            </p>
          </div>
          <Link
            to="/play"
            className="inline-flex items-center justify-center rounded-xl bg-sky-400 px-6 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            HEMEN OYNA
          </Link>
        </div>
      </div>
    </section>
  );
}
