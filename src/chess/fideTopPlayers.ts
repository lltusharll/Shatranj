/**
 * Official FIDE Top 25 Open & Top 25 Women Standard (Classical) rating lists
 * (December 2026 FIDE snapshot), plus live enrichment from Lichess's public FIDE API.
 */

export type TopPlayerCategory = 'open' | 'women';

export interface FideTopPlayer {
  rank: number;
  name: string;
  federation: string;
  rating: number;
  birthYear: number;
  category: TopPlayerCategory;
  title?: string;
  chessComUsername?: string;
  lichessUsername?: string;
}

export interface LiveFideProfile {
  id: number;
  name: string;
  title?: string;
  federation?: string;
  year?: number;
  standard?: number;
  rapid?: number;
  blitz?: number;
  photoUrl?: string;
}

export const FIDE_SNAPSHOT_LABEL = 'December 2026 · FIDE Standard';

export const FIDE_TOP_25_OPEN: FideTopPlayer[] = [
  {rank: 1, name: 'Magnus Carlsen', federation: 'NOR', rating: 2804, birthYear: 1990, category: 'open', title: 'GM', chessComUsername: 'magnuscarlsen', lichessUsername: 'DrNykterstein'},
  {rank: 2, name: 'Fabiano Caruana', federation: 'USA', rating: 2792, birthYear: 1992, category: 'open', title: 'GM', chessComUsername: 'fabianocaruana'},
  {rank: 3, name: 'Hikaru Nakamura', federation: 'USA', rating: 2792, birthYear: 1987, category: 'open', title: 'GM', chessComUsername: 'hikaru', lichessUsername: 'Hikaru'},
  {rank: 4, name: 'Javokhir Sindarov', federation: 'UZB', rating: 2782, birthYear: 2005, category: 'open', title: 'GM', chessComUsername: 'Javokhir_Sindarov05'},
  {rank: 5, name: 'Wei Yi', federation: 'CHN', rating: 2758, birthYear: 1999, category: 'open', title: 'GM', chessComUsername: 'GMWeiYi'},
  {rank: 6, name: 'Wesley So', federation: 'USA', rating: 2757, birthYear: 1993, category: 'open', title: 'GM', chessComUsername: 'GMWSO'},
  {rank: 7, name: 'Alireza Firouzja', federation: 'FRA', rating: 2756, birthYear: 2003, category: 'open', title: 'GM', chessComUsername: 'firouzja2003', lichessUsername: 'alireza2003'},
  {rank: 8, name: 'Anish Giri', federation: 'NED', rating: 2756, birthYear: 1994, category: 'open', title: 'GM', chessComUsername: 'anishgiri', lichessUsername: 'AnishGiri'},
  {rank: 9, name: 'Nodirbek Abdusattorov', federation: 'UZB', rating: 2751, birthYear: 2004, category: 'open', title: 'GM', chessComUsername: 'ChessWarrior7197'},
  {rank: 10, name: 'Praggnanandhaa R', federation: 'IND', rating: 2751, birthYear: 2005, category: 'open', title: 'GM', chessComUsername: 'rpragchess'},
  {rank: 11, name: 'Vincent Keymer', federation: 'GER', rating: 2750, birthYear: 2004, category: 'open', title: 'GM', chessComUsername: 'vincentkeymer'},
  {rank: 12, name: 'Jan-Krzysztof Duda', federation: 'POL', rating: 2740, birthYear: 1998, category: 'open', title: 'GM', chessComUsername: 'Polish_fighter3000'},
  {rank: 13, name: 'Viswanathan Anand', federation: 'IND', rating: 2739, birthYear: 1969, category: 'open', title: 'GM', chessComUsername: 'thevish'},
  {rank: 14, name: 'Leinier Dominguez Perez', federation: 'USA', rating: 2732, birthYear: 1983, category: 'open', title: 'GM'},
  {rank: 15, name: 'Le Quang Liem', federation: 'VIE', rating: 2731, birthYear: 1991, category: 'open', title: 'GM', chessComUsername: 'liemchess'},
  {rank: 16, name: 'Ian Nepomniachtchi', federation: 'RUS', rating: 2725, birthYear: 1990, category: 'open', title: 'GM', chessComUsername: 'lachesisq'},
  {rank: 17, name: 'Arjun Erigaisi', federation: 'IND', rating: 2724, birthYear: 2003, category: 'open', title: 'GM', chessComUsername: 'arjunerigaisi'},
  {rank: 18, name: 'Jorden van Foreest', federation: 'NED', rating: 2722, birthYear: 1999, category: 'open', title: 'GM', chessComUsername: 'jordenvanforeest'},
  {rank: 19, name: 'Levon Aronian', federation: 'USA', rating: 2720, birthYear: 1982, category: 'open', title: 'GM', chessComUsername: 'levonaronian'},
  {rank: 20, name: 'M. Amin Tabatabaei', federation: 'IRI', rating: 2720, birthYear: 2001, category: 'open', title: 'GM', chessComUsername: 'AminTabatabaei'},
  {rank: 21, name: 'Ding Liren', federation: 'CHN', rating: 2719, birthYear: 1992, category: 'open', title: 'GM', chessComUsername: 'chefshouse'},
  {rank: 22, name: 'Yagiz Kaan Erdogmus', federation: 'TUR', rating: 2719, birthYear: 2011, category: 'open', title: 'GM', chessComUsername: 'YagizKaanErdogmus'},
  {rank: 23, name: 'Richard Rapport', federation: 'HUN', rating: 2715, birthYear: 1996, category: 'open', title: 'GM', lichessUsername: 'RichardRapport'},
  {rank: 24, name: 'Dmitry Andreikin', federation: 'FID', rating: 2714, birthYear: 1990, category: 'open', title: 'GM', chessComUsername: 'fairchess_on_youtube', lichessUsername: 'FairChess_on_YouTube'},
  {rank: 25, name: 'Hans Moke Niemann', federation: 'USA', rating: 2712, birthYear: 2003, category: 'open', title: 'GM', chessComUsername: 'HansOnTwitch'},
];

export const FIDE_TOP_25_WOMEN: FideTopPlayer[] = [
  {rank: 1, name: 'Hou Yifan', federation: 'CHN', rating: 2596, birthYear: 1994, category: 'women', title: 'GM', chessComUsername: 'yifan0227'},
  {rank: 2, name: 'Zhu Jiner', federation: 'CHN', rating: 2559, birthYear: 2002, category: 'women', title: 'GM', chessComUsername: 'zhu_jiner'},
  {rank: 3, name: 'Ju Wenjun', federation: 'CHN', rating: 2553, birthYear: 1991, category: 'women', title: 'GM', chessComUsername: 'juwenjun'},
  {rank: 4, name: 'Lei Tingjie', federation: 'CHN', rating: 2540, birthYear: 1997, category: 'women', title: 'GM', chessComUsername: 'leitingjie'},
  {rank: 5, name: 'Aleksandra Goryachkina', federation: 'FID', rating: 2540, birthYear: 1998, category: 'women', title: 'GM', chessComUsername: 'Aleksandra_Goryachkina'},
  {rank: 6, name: 'Bibisara Assaubayeva', federation: 'KAZ', rating: 2537, birthYear: 2004, category: 'women', title: 'IM', chessComUsername: 'BibisaraAssaubayeva'},
  {rank: 7, name: 'Tan Zhongyi', federation: 'CHN', rating: 2531, birthYear: 1991, category: 'women', title: 'GM', chessComUsername: 'tanzhongyi'},
  {rank: 8, name: 'Polina Shuvalova', federation: 'FID', rating: 2527, birthYear: 2001, category: 'women', title: 'IM', chessComUsername: 'Polina_Shuvalova'},
  {rank: 9, name: 'Anna Muzychuk', federation: 'UKR', rating: 2524, birthYear: 1990, category: 'women', title: 'GM', chessComUsername: 'annamuzychuk'},
  {rank: 10, name: 'Humpy Koneru', federation: 'IND', rating: 2520, birthYear: 1987, category: 'women', title: 'GM', chessComUsername: 'koneruhumpy'},
  {rank: 11, name: 'Kateryna Lagno', federation: 'RUS', rating: 2499, birthYear: 1989, category: 'women', title: 'GM', chessComUsername: 'KaterynaLagno'},
  {rank: 12, name: 'Divya Deshmukh', federation: 'IND', rating: 2488, birthYear: 2005, category: 'women', title: 'IM', chessComUsername: 'divya_deshmukh'},
  {rank: 13, name: 'Alexandra Kosteniuk', federation: 'SUI', rating: 2478, birthYear: 1984, category: 'women', title: 'GM', chessComUsername: 'chessqueen', lichessUsername: 'alexandrakosteniuk'},
  {rank: 14, name: 'Alina Kashlinskaya', federation: 'POL', rating: 2474, birthYear: 1993, category: 'women', title: 'IM', chessComUsername: 'AlinaKashlinskaya'},
  {rank: 15, name: 'Alice Lee', federation: 'USA', rating: 2473, birthYear: 2009, category: 'women', title: 'IM', chessComUsername: 'alicelee2009'},
  {rank: 16, name: 'Song Yuxin', federation: 'CHN', rating: 2468, birthYear: 2005, category: 'women', title: 'WGM'},
  {rank: 17, name: 'Nana Dzagnidze', federation: 'GEO', rating: 2467, birthYear: 1987, category: 'women', title: 'GM'},
  {rank: 18, name: 'Nino Batsiashvili', federation: 'GEO', rating: 2463, birthYear: 1987, category: 'women', title: 'GM'},
  {rank: 19, name: 'Mariya Muzychuk', federation: 'UKR', rating: 2463, birthYear: 1992, category: 'women', title: 'GM', chessComUsername: 'mariyamuzychuk'},
  {rank: 20, name: 'Anastasiia Hnatyshyn', federation: 'UKR', rating: 2462, birthYear: 2010, category: 'women', title: 'WIM'},
  {rank: 21, name: 'Vaishali Rameshbabu', federation: 'IND', rating: 2456, birthYear: 2001, category: 'women', title: 'GM', chessComUsername: 'vaishalichess'},
  {rank: 22, name: 'Carissa Yip', federation: 'USA', rating: 2453, birthYear: 2003, category: 'women', title: 'IM', chessComUsername: 'carissayip'},
  {rank: 23, name: 'Stavroula Tsolakidou', federation: 'GRE', rating: 2452, birthYear: 2000, category: 'women', title: 'IM'},
  {rank: 24, name: 'Afruza Khamdamova', federation: 'UZB', rating: 2445, birthYear: 2009, category: 'women', title: 'WIM'},
  {rank: 25, name: 'Harika Dronavalli', federation: 'IND', rating: 2444, birthYear: 1991, category: 'women', title: 'GM', chessComUsername: 'harikadronavalli'},
];

const liveProfileCache = new Map<string, LiveFideProfile | null>();

export async function fetchLiveFideProfileByName(name: string): Promise<LiveFideProfile | null> {
  const key = name.toLowerCase().trim();
  if (liveProfileCache.has(key)) return liveProfileCache.get(key) ?? null;
  try {
    const res = await fetch(`https://lichess.org/api/fide/player?q=${encodeURIComponent(name)}`, {
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      id?: number;
      name?: string;
      title?: string;
      federation?: string;
      year?: number;
      standard?: number;
      rapid?: number;
      blitz?: number;
      photo?: {small?: string; medium?: string};
    }>;
    if (!Array.isArray(data) || data.length === 0) {
      liveProfileCache.set(key, null);
      return null;
    }
    const best = data[0];
    if (!best.id || !best.name) return null;
    const profile: LiveFideProfile = {
      id: best.id,
      name: best.name,
      title: best.title,
      federation: best.federation,
      year: best.year,
      standard: best.standard,
      rapid: best.rapid,
      blitz: best.blitz,
      photoUrl: best.photo?.medium || best.photo?.small,
    };
    liveProfileCache.set(key, profile);
    return profile;
  } catch {
    return null;
  }
}
