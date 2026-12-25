import React, {useMemo, useState} from 'react';
import {getFederationInfo} from '../chess/countries';
import {getCachedPlayerProfile, normalizePlayerKey} from '../chess/playerProfileCache';

interface PlayerAvatarProps {
  name: string;
  federation?: string;
  fideId?: string | number;
  avatarUrl?: string;
  fidePhotoUrl?: string;
  chessComAvatarUrl?: string;
  lichessAvatarUrl?: string;
  sizeClass?: string;
  roundedClass?: string;
  showFlagFallback?: boolean;
}

function initialsOf(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  const parts = clean.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Displays a player's portrait following priority:
 *   1. FIDE photo (cached or direct ratings.fide.com portrait)
 *   2. Chess.com avatar
 *   3. Lichess / explicit fallback avatar
 * Falls back cleanly to country flag or crisp initials if offline / unavailable.
 */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  federation,
  fideId,
  avatarUrl,
  fidePhotoUrl,
  chessComAvatarUrl,
  lichessAvatarUrl,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-xl',
  showFlagFallback = true,
}) => {
  const candidates = useMemo(() => {
    const cached = name ? getCachedPlayerProfile(normalizePlayerKey(name)) : null;
    const resolvedFideId = fideId ?? cached?.fide?.id ?? cached?.fideId;
    const urls: Array<string | undefined> = [
      fidePhotoUrl,
      cached?.fidePhotoUrl,
      cached?.fide?.photoUrl,
      resolvedFideId ? `https://ratings.fide.com/img/players/${resolvedFideId}.jpg` : undefined,
      chessComAvatarUrl,
      cached?.chessComAvatarUrl,
      cached?.avatarUrl,
      avatarUrl,
      lichessAvatarUrl,
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const u of urls) {
      if (u && /^https?:\/\//i.test(u) && !seen.has(u)) {
        seen.add(u);
        out.push(u);
      }
    }
    return out;
  }, [name, fideId, avatarUrl, fidePhotoUrl, chessComAvatarUrl, lichessAvatarUrl]);

  const [idx, setIdx] = useState(0);
  const src = candidates[idx];
  const fed = getFederationInfo(federation);

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        loading="lazy"
        onError={() => setIdx((prev) => prev + 1)}
        className={`${sizeClass} ${roundedClass} object-cover object-top shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} shrink-0 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-display text-xs font-bold flex items-center justify-center border border-emerald-500/15 select-none`}
      title={fed ? fed.name : name}
    >
      {showFlagFallback && fed ? <span className="text-base leading-none">{fed.flag}</span> : initialsOf(name)}
    </div>
  );
};
