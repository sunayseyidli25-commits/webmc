import type {GameModeItem} from '../types/server';

// Game modes showcased on the landing page with generated arctic voxel artwork
export const GAME_MODES: GameModeItem[] = [
  {
    id: 'skyblock',
    title: 'Skyblock',
    subtitle: 'Gökyüzü Adaları & Ekonomi',
    description:
      'Buzullarla kaplı uçan adanda sıfırdan başla. Minyonlar kur, adanı büyüt ve sezon liderlik tablosunda üst sıralara tırman.',
    meta: ['Tekli veya Takım', 'Özel Minyonlar', 'Sezonluk Ekonomi'],
    image: '/src/assets/images/mode_skyblock_1796462673552.jpg',
    featured: true,
  },
  {
    id: 'bedwars',
    title: 'BedWars',
    subtitle: 'Hızlı Takım Savaşları',
    description:
      'Kendi yatağını obsidyen ve tuzaklarla savun, rakiplerin adalarına köprü kur ve son kalan takım olarak zaferi kazan.',
    meta: ['1v1 / 2v2 / 4v4', 'Hızlı Eşleşme', 'Sıralamalı'],
    image: '/src/assets/images/mode_bedwars_1796462674450.jpg',
  },
  {
    id: 'survival',
    title: 'Survival',
    subtitle: 'Kuzey Diyarı Hayatta Kalma',
    description:
      'Karlı çam ormanlarında kendi bölgeni koruma altına al, klanını kur, ticaret yap ve zorlu kış zindanlarını keşfet.',
    meta: ['Arazi Koruma', 'Klan Sistemi', 'Açık Dünya'],
    image: '/src/assets/images/mode_survival_1796462675405.jpg',
  },
  {
    id: 'arena',
    title: '1v1 Arena',
    subtitle: 'Rekabetçi Düello',
    description:
      'Eşit kitlerle saf PvP yeteneğini kanıtla. Düşük gecikmeli düello arenalarında ELO puanını yükselt.',
    meta: ['ELO Sıralaması', 'Özel Kitler', 'Anında Maç'],
    image: '/src/assets/images/mode_arena_1796462675836.jpg',
  },
];
