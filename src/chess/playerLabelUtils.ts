export function normalizePlayerKey(name: string): string {
  // Handle "Carlsen, Magnus" -> "magnus carlsen" so seeds from Top 25 and Followed match identically
  const trimmed = name.trim();
  const normalized = trimmed.includes(',')
    ? trimmed
        .split(',')
        .map((s) => s.trim())
        .reverse()
        .join(' ')
    : trimmed;
  return normalized.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function cleanRawPlayerLabel(rawName: string): {
  displayName: string;
  title?: string;
  rating?: number;
} {
  let s = (rawName || '').trim();
  const ratingMatch = s.match(/\((\d{3,4})\)\s*$/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : undefined;
  if (ratingMatch) {
    s = s.slice(0, ratingMatch.index).trim();
  }
  const titleMatch = s.match(/^(GM|IM|FM|CM|NM|WGM|WIM|WFM|WCM|AGM|AIM)\s+(.+)$/);
  const title = titleMatch ? titleMatch[1] : undefined;
  if (titleMatch) {
    s = titleMatch[2].trim();
  }
  return {displayName: s, title, rating};
}

export function isGenericPlayerLabel(rawName: string): boolean {
  const {displayName} = cleanRawPlayerLabel(rawName);
  const clean = displayName.trim();
  if (!clean || clean.length < 2) return true;
  if (
    /^(white|black|you|guest|free board|waiting|waiting\.\.\.|waiting…|player\s*[12]?(\s*\((white|black)\))?)$/i.test(
      clean
    )
  ) {
    return true;
  }
  if (/^stockfish/i.test(clean) || /\belo\)\s*$/i.test(rawName)) {
    return true;
  }
  // Personality bot labels start with an emoji prefix and rating e.g. "🤖 ...", "👑 ..."
  if (/^\p{Extended_Pictographic}/u.test(clean)) {
    return true;
  }
  return false;
}
