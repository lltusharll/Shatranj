export interface FederationInfo {
  code: string;
  name: string;
  flag: string;
}

const FEDERATION_MAP: Record<string, {name: string; flag: string}> = {
  NOR: {name: 'Norway', flag: '🇳🇴'},
  USA: {name: 'United States', flag: '🇺🇸'},
  IND: {name: 'India', flag: '🇮🇳'},
  CHN: {name: 'China', flag: '🇨🇳'},
  UZB: {name: 'Uzbekistan', flag: '🇺🇿'},
  FRA: {name: 'France', flag: '🇫🇷'},
  NED: {name: 'Netherlands', flag: '🇳🇱'},
  GER: {name: 'Germany', flag: '🇩🇪'},
  POL: {name: 'Poland', flag: '🇵🇱'},
  VIE: {name: 'Vietnam', flag: '🇻🇳'},
  RUS: {name: 'Russia', flag: '🇷🇺'},
  IRI: {name: 'Iran', flag: '🇮🇷'},
  TUR: {name: 'Turkey', flag: '🇹🇷'},
  HUN: {name: 'Hungary', flag: '🇭🇺'},
  FID: {name: 'FIDE', flag: '🌐'},
  KAZ: {name: 'Kazakhstan', flag: '🇰🇿'},
  UKR: {name: 'Ukraine', flag: '🇺🇦'},
  SUI: {name: 'Switzerland', flag: '🇨🇭'},
  GEO: {name: 'Georgia', flag: '🇬🇪'},
  GRE: {name: 'Greece', flag: '🇬🇷'},
  ESP: {name: 'Spain', flag: '🇪🇸'},
  ENG: {name: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿'},
  GBR: {name: 'United Kingdom', flag: '🇬🇧'},
  ARM: {name: 'Armenia', flag: '🇦🇲'},
  AZE: {name: 'Azerbaijan', flag: '🇦🇿'},
  ROU: {name: 'Romania', flag: '🇷🇴'},
  CZE: {name: 'Czechia', flag: '🇨🇿'},
  ISR: {name: 'Israel', flag: '🇮🇱'},
  BUL: {name: 'Bulgaria', flag: '🇧🇬'},
  SRB: {name: 'Serbia', flag: '🇷🇸'},
  CRO: {name: 'Croatia', flag: '🇭🇷'},
  SWE: {name: 'Sweden', flag: '🇸🇪'},
  DEN: {name: 'Denmark', flag: '🇩🇰'},
  ITA: {name: 'Italy', flag: '🇮🇹'},
  BRA: {name: 'Brazil', flag: '🇧🇷'},
  ARG: {name: 'Argentina', flag: '🇦🇷'},
  CUB: {name: 'Cuba', flag: '🇨🇺'},
  PER: {name: 'Peru', flag: '🇵🇪'},
  CAN: {name: 'Canada', flag: '🇨🇦'},
  AUS: {name: 'Australia', flag: '🇦🇺'},
  PHI: {name: 'Philippines', flag: '🇵🇭'},
  INA: {name: 'Indonesia', flag: '🇮🇩'},
  EGY: {name: 'Egypt', flag: '🇪🇬'},
  SLO: {name: 'Slovenia', flag: '🇸🇮'},
  AUT: {name: 'Austria', flag: '🇦🇹'},
  SVK: {name: 'Slovakia', flag: '🇸🇰'},
  LAT: {name: 'Latvia', flag: '🇱🇻'},
  LTU: {name: 'Lithuania', flag: '🇱🇹'},
  EST: {name: 'Estonia', flag: '🇪🇪'},
  MEX: {name: 'Mexico', flag: '🇲🇽'},
  COL: {name: 'Colombia', flag: '🇨🇴'},
  MGL: {name: 'Mongolia', flag: '🇲🇳'},
  JPN: {name: 'Japan', flag: '🇯🇵'},
  KOR: {name: 'South Korea', flag: '🇰🇷'},
  SCO: {name: 'Scotland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿'},
};

const ALPHA2_TO_ALPHA3: Record<string, string> = {
  NO: 'NOR', US: 'USA', IN: 'IND', CN: 'CHN', UZ: 'UZB', FR: 'FRA', NL: 'NED',
  DE: 'GER', PL: 'POL', VN: 'VIE', RU: 'RUS', IR: 'IRI', TR: 'TUR', HU: 'HUN',
  KZ: 'KAZ', UA: 'UKR', CH: 'SUI', GE: 'GEO', GR: 'GRE', ES: 'ESP', GB: 'GBR',
  AM: 'ARM', AZ: 'AZE', RO: 'ROU', CZ: 'CZE', IL: 'ISR', BG: 'BUL', RS: 'SRB',
  HR: 'CRO', SE: 'SWE', DK: 'DEN', IT: 'ITA', BR: 'BRA', AR: 'ARG', CU: 'CUB',
  PE: 'PER', CA: 'CAN', AU: 'AUS', PH: 'PHI', ID: 'INA', EG: 'EGY', SI: 'SLO',
  AT: 'AUT', SK: 'SVK', LV: 'LAT', LT: 'LTU', EE: 'EST', MX: 'MEX', CO: 'COL',
  MN: 'MGL', JP: 'JPN', KR: 'KOR',
};

export function getFederationInfo(code?: string): FederationInfo | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  const normalized = ALPHA2_TO_ALPHA3[upper] ?? upper;
  const hit = FEDERATION_MAP[normalized];
  if (hit) return {code: normalized, name: hit.name, flag: hit.flag};
  // Fallback for 2-letter ISO code flag emoji generation
  if (/^[A-Z]{2}$/.test(upper)) {
    const flag = upper.replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
    return {code: upper, name: upper, flag};
  }
  return {code: upper, name: upper, flag: '🏳️'};
}

export function getFullTitleLabel(title?: string): string | undefined {
  if (!title) return undefined;
  const map: Record<string, string> = {
    GM: 'Grandmaster',
    IM: 'International Master',
    FM: 'FIDE Master',
    CM: 'Candidate Master',
    WGM: 'Woman Grandmaster',
    WIM: 'Woman International Master',
    WFM: 'Woman FIDE Master',
    WCM: 'Woman Candidate Master',
    NM: 'National Master',
  };
  return map[title.toUpperCase()] ?? title;
}

export const COUNTRY_OPTIONS: Array<{code: string; label: string}> = [
  {code: 'IND', label: '🇮🇳 India'},
  {code: 'USA', label: '🇺🇸 United States'},
  {code: 'GBR', label: '🇬🇧 United Kingdom'},
  {code: 'CAN', label: '🇨🇦 Canada'},
  {code: 'AUS', label: '🇦🇺 Australia'},
  {code: 'GER', label: '🇩🇪 Germany'},
  {code: 'FRA', label: '🇫🇷 France'},
  {code: 'NED', label: '🇳🇱 Netherlands'},
  {code: 'ESP', label: '🇪🇸 Spain'},
  {code: 'NOR', label: '🇳🇴 Norway'},
  {code: 'POL', label: '🇵🇱 Poland'},
  {code: 'UKR', label: '🇺🇦 Ukraine'},
  {code: 'CHN', label: '🇨🇳 China'},
  {code: 'UZB', label: '🇺🇿 Uzbekistan'},
  {code: 'KAZ', label: '🇰🇿 Kazakhstan'},
  {code: 'BRA', label: '🇧🇷 Brazil'},
  {code: 'ARG', label: '🇦🇷 Argentina'},
  {code: 'VIE', label: '🇻🇳 Vietnam'},
  {code: 'PHI', label: '🇵🇭 Philippines'},
  {code: 'JPN', label: '🇯🇵 Japan'},
  {code: 'SUI', label: '🇨🇭 Switzerland'},
  {code: 'SWE', label: '🇸🇪 Sweden'},
  {code: 'ITA', label: '🇮🇹 Italy'},
  {code: 'TUR', label: '🇹🇷 Turkey'},
];
