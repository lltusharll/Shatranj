import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {CLASSIFICATION_META, evalToNumericCp, formatEval, getMaterialCount} from './classifier';
import {AnalyzedMove, EngineLine, EvalScore, MoveClassification} from './types';

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PIECE_VAL: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = 'abcdefgh';

function sqToRC(sq: string): [number, number] {
  return [Number(sq[1]) - 1, FILES.indexOf(sq[0])];
}

function rcToSq(r: number, c: number): Square | null {
  if (r < 0 || r > 7 || c < 0 || c > 7) return null;
  return (FILES[c] + (r + 1)) as Square;
}

const SLIDER_DIRS: Record<'b' | 'r' | 'q', Array<[number, number]>> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};

const KNIGHT_JUMPS: Array<[number, number]> = [
  [2, 1], [2, -1], [-2, 1], [-2, -1],
  [1, 2], [1, -2], [-1, 2], [-1, -2],
];

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);

function colorLabel(c: Color): string {
  return c === 'w' ? 'White' : 'Black';
}

function enemyOf(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

function listSquaresAttackedByPiece(chess: Chess, sq: Square, piece: {type: PieceSymbol; color: Color}): Square[] {
  const [r, c] = sqToRC(sq);
  const targets: Square[] = [];

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    for (const dc of [-1, 1]) {
      const t = rcToSq(r + dir, c + dc);
      if (t) targets.push(t);
    }
    return targets;
  }

  if (piece.type === 'n') {
    for (const [dr, dc] of KNIGHT_JUMPS) {
      const t = rcToSq(r + dr, c + dc);
      if (t) targets.push(t);
    }
    return targets;
  }

  if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const t = rcToSq(r + dr, c + dc);
        if (t) targets.push(t);
      }
    }
    return targets;
  }

  const dirs = SLIDER_DIRS[piece.type];
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
      const t = rcToSq(nr, nc)!;
      targets.push(t);
      if (chess.get(t)) break;
      nr += dr;
      nc += dc;
    }
  }
  return targets;
}

function lineName(dr: number, dc: number, sq: Square): string {
  if (dr === 0) return `the ${sq[1]}th rank`.replace('1th', '1st').replace('2th', '2nd').replace('3th', '3rd');
  if (dc === 0) return `the ${sq[0]}-file`;
  return 'the diagonal';
}

export interface TacticalEvent {
  kind:
    | 'checkmate'
    | 'double-check'
    | 'check'
    | 'fork'
    | 'pin'
    | 'skewer'
    | 'discovered-check'
    | 'discovered-attack'
    | 'capture'
    | 'sacrifice'
    | 'hanging'
    | 'back-rank'
    | 'promotion'
    | 'castle'
    | 'tempo'
    | 'passed-pawn'
    | 'develop'
    | 'center';
  phrase: string;
  priority: number;
}

/**
 * Inspect exact board geometry before and after a single move and return rich tactical motifs.
 */
export function detectMoveTactics(fenBefore: string, uci: string): {
  san: string;
  color: Color;
  piece: PieceSymbol;
  from: Square;
  to: Square;
  captured?: PieceSymbol;
  events: TacticalEvent[];
  shortAction: string;
  detailLine: string;
} | null {
  try {
    const before = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promo = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
    const movingPiece = before.get(from);
    if (!movingPiece) return null;

    const mover = movingPiece.color;
    const enemy = enemyOf(mover);
    const after = new Chess(fenBefore);
    const mv = after.move({from, to, promotion: promo});
    if (!mv) return null;

    const pName = PIECE_NAME[mv.promotion ?? movingPiece.type];
    const events: TacticalEvent[] = [];

    // 1. Checkmate
    if (after.isCheckmate()) {
      const isBackRank =
        after.isAttacked(to, mover) === false &&
        (mv.piece === 'r' || mv.piece === 'q') &&
        (to[1] === '1' || to[1] === '8');
      events.push({
        kind: 'checkmate',
        phrase: isBackRank ? 'delivers back-rank checkmate!' : 'delivers checkmate!',
        priority: 100,
      });
    }

    // 2. Promotion
    if (mv.promotion) {
      events.push({
        kind: 'promotion',
        phrase: `promotes the pawn into a ${PIECE_NAME[mv.promotion]}`,
        priority: 95,
      });
    }

    // 3. Castling
    if (mv.flags.includes('k')) {
      events.push({
        kind: 'castle',
        phrase: 'castles kingside to tuck the king away safely and activate the rook',
        priority: 55,
      });
    } else if (mv.flags.includes('q')) {
      events.push({
        kind: 'castle',
        phrase: 'castles queenside to shelter the king and swing the rook toward the center',
        priority: 55,
      });
    }

    // 4. Find enemy king square
    let enemyKingSq: Square | null = null;
    for (const row of after.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === enemy) {
          enemyKingSq = cell.square;
        }
      }
    }

    // 5. Check / Double Check / Discovered Check
    const inCheck = after.inCheck();
    let checkers: Square[] = [];
    if (inCheck && enemyKingSq) {
      checkers = after.attackers(enemyKingSq, mover);
      if (checkers.length >= 2) {
        events.push({
          kind: 'double-check',
          phrase: 'delivers a devastating double check — forcing the king to move',
          priority: 92,
        });
      } else if (checkers.length === 1 && checkers[0] !== to) {
        const revealed = after.get(checkers[0]);
        if (revealed) {
          events.push({
            kind: 'discovered-check',
            phrase: `unleashes a discovered check from the ${PIECE_NAME[revealed.type]} on ${checkers[0]}`,
            priority: 90,
          });
        }
      } else {
        const isBackRank =
          enemyKingSq &&
          (enemyKingSq[1] === '1' || enemyKingSq[1] === '8') &&
          (mv.piece === 'r' || mv.piece === 'q') &&
          to[1] === enemyKingSq[1];
        events.push({
          kind: isBackRank ? 'back-rank' : 'check',
          phrase: isBackRank ? `gives a dangerous back-rank check` : 'gives check',
          priority: 62,
        });
      }
    }

    // 6. Fork detection: moved piece attacks >= 2 valuable/undefended enemy pieces simultaneously
    const newPieceObj = after.get(to);
    if (newPieceObj) {
      const attackedSqs = listSquaresAttackedByPiece(after, to, newPieceObj);
      const forkTargets: Array<{sq: Square; type: PieceSymbol; undefended: boolean}> = [];
      for (const tSq of attackedSqs) {
        const target = after.get(tSq);
        if (!target || target.color !== enemy) continue;
        if (target.type === 'p') continue;
        const undef = !after.isAttacked(tSq, enemy);
        const higherVal = PIECE_VAL[target.type] > PIECE_VAL[newPieceObj.type];
        if (target.type === 'k' || target.type === 'q' || higherVal || undef) {
          forkTargets.push({sq: tSq, type: target.type, undefended: undef});
        }
      }
      // Deduplicate and pick top 2-3 most valuable targets
      forkTargets.sort((a, b) => PIECE_VAL[b.type] - PIECE_VAL[a.type]);
      if (forkTargets.length >= 2) {
        const first = `${PIECE_NAME[forkTargets[0].type]}${forkTargets[0].type === 'k' ? '' : ` on ${forkTargets[0].sq}`}`;
        const second = `${PIECE_NAME[forkTargets[1].type]} on ${forkTargets[1].sq}`;
        const isRoyal = forkTargets[0].type === 'k' && forkTargets[1].type === 'q';
        events.push({
          kind: 'fork',
          phrase: isRoyal
            ? `delivers a royal fork of the king and queen with the ${pName}!`
            : `forks the ${first} and ${second} with the ${pName}`,
          priority: 88,
        });
      } else if (
        forkTargets.length === 1 &&
        (forkTargets[0].type === 'q' || (forkTargets[0].type === 'r' && PIECE_VAL[newPieceObj.type] < 5))
      ) {
        events.push({
          kind: 'tempo',
          phrase: `attacks the ${PIECE_NAME[forkTargets[0].type]} on ${forkTargets[0].sq} with tempo`,
          priority: 58,
        });
      }
    }

    // 7. Pin & Skewer detection along rays from the moved piece
    if (newPieceObj && (newPieceObj.type === 'b' || newPieceObj.type === 'r' || newPieceObj.type === 'q')) {
      const [r0, c0] = sqToRC(to);
      for (const [dr, dc] of SLIDER_DIRS[newPieceObj.type]) {
        const hit: Array<{sq: Square; color: Color; type: PieceSymbol}> = [];
        let nr = r0 + dr;
        let nc = c0 + dc;
        while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7 && hit.length < 2) {
          const sq = rcToSq(nr, nc)!;
          const p = after.get(sq);
          if (p) {
            hit.push({sq, color: p.color, type: p.type});
          }
          nr += dr;
          nc += dc;
        }
        if (hit.length === 2 && hit[0].color === enemy && hit[1].color === enemy) {
          const front = hit[0];
          const back = hit[1];
          const ln = lineName(dr, dc, to);
          if (
            (back.type === 'k' || (back.type === 'q' && front.type !== 'q')) &&
            PIECE_VAL[front.type] < PIECE_VAL[back.type]
          ) {
            events.push({
              kind: 'pin',
              phrase: `pins the ${PIECE_NAME[front.type]} on ${front.sq} to the ${PIECE_NAME[back.type]} along ${ln}`,
              priority: 78,
            });
          } else if (
            (front.type === 'k' || front.type === 'q') &&
            PIECE_VAL[back.type] >= 3 &&
            PIECE_VAL[front.type] > PIECE_VAL[back.type]
          ) {
            events.push({
              kind: 'skewer',
              phrase: `skewers the ${PIECE_NAME[front.type]} to win the ${PIECE_NAME[back.type]} on ${back.sq}`,
              priority: 82,
            });
          }
        }
      }
    }

    // 8. Discovered attack (non-check) uncovered by moving from `from`
    if (!inCheck) {
      const [fr, fc] = sqToRC(from);
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const [dr, dc] of dirs) {
        // Look backward from `from` for a friendly slider
        let br = fr - dr;
        let bc = fc - dc;
        let slider: {sq: Square; type: PieceSymbol} | null = null;
        while (br >= 0 && br <= 7 && bc >= 0 && bc <= 7) {
          const s = rcToSq(br, bc)!;
          const p = after.get(s);
          if (p) {
            const isDiag = dr !== 0 && dc !== 0;
            if (
              p.color === mover &&
              (p.type === 'q' || (isDiag && p.type === 'b') || (!isDiag && p.type === 'r'))
            ) {
              slider = {sq: s, type: p.type};
            }
            break;
          }
          br -= dr;
          bc -= dc;
        }
        if (!slider) continue;
        // Look forward from `from` for an enemy valuable piece
        let nr = fr + dr;
        let nc = fc + dc;
        while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
          const s = rcToSq(nr, nc)!;
          const p = after.get(s);
          if (p) {
            if (p.color === enemy && (p.type === 'q' || p.type === 'r' || !after.isAttacked(s, enemy))) {
              events.push({
                kind: 'discovered-attack',
                phrase: `opens a discovered attack from the ${PIECE_NAME[slider.type]} on the ${PIECE_NAME[p.type]} at ${s}`,
                priority: 76,
              });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    }

    // 9. Capture / Exchange / Sacrifice check
    if (mv.captured) {
      const capName = PIECE_NAME[mv.captured];
      const capVal = PIECE_VAL[mv.captured];
      const movedVal = PIECE_VAL[movingPiece.type];
      const isRecapturable = after.isAttacked(to, enemy);
      const isDefended = after.isAttacked(to, mover);

      if (capVal > movedVal && isRecapturable) {
        events.push({
          kind: 'capture',
          phrase: `takes the ${capName} on ${to}, winning material`,
          priority: 72,
        });
      } else if (!isRecapturable) {
        events.push({
          kind: 'capture',
          phrase: `captures the undefended ${capName} on ${to}`,
          priority: 70,
        });
      } else if (movedVal > capVal && isRecapturable) {
        events.push({
          kind: 'sacrifice',
          phrase: `sacrifices the ${pName} for the ${capName} on ${to}`,
          priority: 74,
        });
      } else if (capVal === movedVal && isDefended) {
        events.push({
          kind: 'capture',
          phrase: `trades ${pName}s on ${to}`,
          priority: 48,
        });
      } else {
        events.push({
          kind: 'capture',
          phrase: `captures the ${capName} on ${to}`,
          priority: 52,
        });
      }
    } else if (movingPiece.type !== 'p' && movingPiece.type !== 'k') {
      // Quiet move landing on an attacked square (potential sacrifice or blunder)
      const attackers = after.attackers(to, enemy);
      const defended = after.isAttacked(to, mover);
      if (attackers.length > 0 && !defended) {
        events.push({
          kind: 'hanging',
          phrase: `places the ${pName} on ${to} undefended`,
          priority: 44,
        });
      }
    }

    // 10. Positional themes (only used when no sharper tactic dominates)
    if (movingPiece.type === 'p') {
      const rankNum = Number(to[1]);
      if ((mover === 'w' && rankNum >= 6) || (mover === 'b' && rankNum <= 3)) {
        // Check if passed pawn (no enemy pawns ahead on adjacent/same files)
        const fileIdx = FILES.indexOf(to[0]);
        let blockedByEnemyPawn = false;
        for (let f = Math.max(0, fileIdx - 1); f <= Math.min(7, fileIdx + 1); f++) {
          const startR = mover === 'w' ? rankNum + 1 : 1;
          const endR = mover === 'w' ? 8 : rankNum - 1;
          for (let r = startR; r <= endR; r++) {
            const p = after.get((FILES[f] + r) as Square);
            if (p && p.type === 'p' && p.color === enemy) {
              blockedByEnemyPawn = true;
            }
          }
        }
        if (!blockedByEnemyPawn) {
          events.push({
            kind: 'passed-pawn',
            phrase: `pushes a dangerous passed pawn to ${to}`,
            priority: 45,
          });
        }
      } else if (CENTER_SQUARES.has(to)) {
        events.push({
          kind: 'center',
          phrase: `claims central space on ${to}`,
          priority: 30,
        });
      }
    } else if (
      (movingPiece.type === 'n' || movingPiece.type === 'b') &&
      ((mover === 'w' && from[1] === '1') || (mover === 'b' && from[1] === '8'))
    ) {
      events.push({
        kind: 'develop',
        phrase: `develops the ${pName} actively to ${to}`,
        priority: 32,
      });
    }

    events.sort((a, b) => b.priority - a.priority);

    // Build crisp action phrase
    let shortAction = '';
    if (mv.flags.includes('k')) shortAction = 'castles kingside';
    else if (mv.flags.includes('q')) shortAction = 'castles queenside';
    else if (mv.captured) shortAction = `${pName} takes ${PIECE_NAME[mv.captured]} on ${to}`;
    else if (mv.promotion) shortAction = `pawn promotes to ${PIECE_NAME[mv.promotion]}`;
    else shortAction = `${pName} to ${to}`;

    const topPhrases = events
      .filter((e) => e.priority >= 45)
      .filter((e) => !(mv.captured && e.kind === 'capture' && !e.phrase.includes('undefended') && !e.phrase.includes('winning material') && !e.phrase.includes('trades')))
      .slice(0, 2)
      .map((e) => e.phrase);

    // Avoid repeating "takes X on Y" when shortAction already says it
    const dedupedPhrases = topPhrases.map((p) => {
      if (mv.captured && p.startsWith(`takes the ${PIECE_NAME[mv.captured]} on ${to}, `)) {
        return p.slice(`takes the ${PIECE_NAME[mv.captured]} on ${to}, `.length);
      }
      if (mv.captured && p.startsWith(`captures the undefended ${PIECE_NAME[mv.captured]} on ${to}`)) {
        return 'picking up an undefended piece';
      }
      return p;
    });

    const detailLine =
      dedupedPhrases.length > 0
        ? `${shortAction}, ${dedupedPhrases.join(' and ')}`
        : events[0]
        ? `${events[0].phrase}`
        : `${shortAction}`;

    return {
      san: mv.san,
      color: mover,
      piece: movingPiece.type,
      from,
      to,
      captured: mv.captured,
      events,
      shortAction,
      detailLine,
    };
  } catch {
    return null;
  }
}

export interface LineNarrative {
  headline: string;
  paragraph: string;
  steps: Array<{
    plyIndex: number;
    moveLabel: string;
    san: string;
    uci: string;
    color: Color;
    explanation: string;
    badge?: string;
  }>;
  verdict: string;
  tacticsFound: string[];
}

export function evalVerdictText(score?: EvalScore): string {
  if (!score) return 'Position looks roughly balanced.';
  if (score.mate !== null) {
    if (score.mate > 0) return `Forced checkmate for White in ${score.mate} move${score.mate === 1 ? '' : 's'}.`;
    if (score.mate < 0) return `Forced checkmate for Black in ${Math.abs(score.mate)} move${Math.abs(score.mate) === 1 ? '' : 's'}.`;
  }
  const cp = score.cp ?? 0;
  const abs = Math.abs(cp);
  const side = cp >= 0 ? 'White' : 'Black';
  if (abs < 40) return 'The position is roughly equal.';
  if (abs < 120) return `${side} has a slight edge (${formatEval(score)}).`;
  if (abs < 280) return `${side} holds a clear advantage (${formatEval(score)}).`;
  if (abs < 600) return `${side} is winning decisively (${formatEval(score)}).`;
  return `${side} has an overwhelmingly winning position (${formatEval(score)}).`;
}

/**
 * Convert an engine PV line into a readable, plain-English step-by-step tactical story.
 */
export function explainPvLine(
  startFen: string,
  pvUci: string[],
  score?: EvalScore,
  maxSteps = 6
): LineNarrative {
  const chess = new Chess(startFen);
  const startMatWhite = getMaterialCount(chess, 'w');
  const startMatBlack = getMaterialCount(chess, 'b');
  const startDiff = startMatWhite - startMatBlack;

  const steps: LineNarrative['steps'] = [];
  const tacticsSet = new Set<string>();
  const sentences: string[] = [];

  const limit = Math.min(pvUci.length, maxSteps);
  for (let i = 0; i < limit; i++) {
    const uci = pvUci[i];
    const currentFen = chess.fen();
    const info = detectMoveTactics(currentFen, uci);
    if (!info) break;

    const fullMoveNum = chess.moveNumber();
    const moveLabel = info.color === 'w' ? `${fullMoveNum}. ${info.san}` : `${fullMoveNum}... ${info.san}`;
    const actor = colorLabel(info.color);

    const topEvents = info.events.slice(0, 2);
    for (const ev of topEvents) {
      if (['fork', 'pin', 'skewer', 'discovered-check', 'discovered-attack', 'double-check', 'back-rank', 'checkmate', 'sacrifice', 'promotion'].includes(ev.kind)) {
        tacticsSet.add(ev.kind.replace('-', ' '));
      }
    }

    let badge: string | undefined;
    const primaryKind = topEvents[0]?.kind;
    if (primaryKind === 'checkmate') badge = 'Mate';
    else if (primaryKind === 'fork') badge = 'Fork';
    else if (primaryKind === 'pin') badge = 'Pin';
    else if (primaryKind === 'skewer') badge = 'Skewer';
    else if (primaryKind === 'discovered-check' || primaryKind === 'double-check') badge = 'Discovered!';
    else if (primaryKind === 'discovered-attack') badge = 'Discovery';
    else if (primaryKind === 'back-rank') badge = 'Back Rank';
    else if (primaryKind === 'sacrifice') badge = 'Sacrifice';
    else if (primaryKind === 'promotion') badge = 'Promotion';
    else if (primaryKind === 'capture') badge = 'Capture';
    else if (primaryKind === 'check') badge = 'Check';

    let stepText = '';
    if (info.detailLine.startsWith(info.shortAction)) {
      stepText = `${actor} plays ${info.san} (${info.detailLine}).`;
    } else {
      stepText = `${actor} plays ${info.san} — ${info.detailLine}.`;
    }

    const connector =
      i === 0 ? 'First, ' : i === 1 ? 'If ' : i === 2 ? 'Then ' : i === limit - 1 ? 'Finally, ' : 'Next, ';
    if (i === 1) {
      sentences.push(`${connector}${actor} responds with ${info.san} (${info.shortAction}),`);
    } else {
      sentences.push(`${connector}${stepText}`);
    }

    steps.push({
      plyIndex: i,
      moveLabel,
      san: info.san,
      uci,
      color: info.color,
      explanation: stepText,
      badge,
    });

    try {
      chess.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
      });
    } catch {
      break;
    }
  }

  // Merge natural "First, ... If ..., then ..." phrasing without duplicate clauses
  const parts: string[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    if (i === 1 && i + 1 < sentences.length && s.endsWith(',')) {
      const next = sentences[i + 1].replace(/^Then /, 'then ');
      parts.push(`${s} ${next}`);
      i++;
    } else {
      parts.push(s.replace(/,$/, '.'));
    }
  }
  const paragraph = parts.join(' ');

  // Material swing conclusion
  const endMatWhite = getMaterialCount(chess, 'w');
  const endMatBlack = getMaterialCount(chess, 'b');
  const endDiff = endMatWhite - endMatBlack;
  const swing = endDiff - startDiff;

  let materialNote = '';
  if (Math.abs(swing) >= 1 && !chess.isCheckmate()) {
    const gainer = swing > 0 ? 'White' : 'Black';
    const pts = Math.abs(swing);
    const label = pts === 1 ? 'a pawn' : pts === 2 ? 'two pawns' : pts === 3 ? 'a minor piece' : pts === 5 ? 'a rook' : pts >= 8 ? 'a queen' : `${pts} points of material`;
    materialNote = ` By the end of this line, ${gainer} comes out ahead by ${label}.`;
  }

  const verdict = evalVerdictText(score);
  const fullParagraph = (paragraph.trim() + materialNote + ' ' + verdict).trim();

  const tacticsFound = Array.from(tacticsSet);
  const headline =
    tacticsFound.length > 0
      ? `Key idea: ${tacticsFound.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' · ')}`
      : steps.length > 0
      ? `Best sequence starts with ${steps[0].moveLabel}`
      : 'Evaluating position';

  return {
    headline,
    paragraph: fullParagraph,
    steps,
    verdict,
    tacticsFound,
  };
}

/**
 * Full coaching explanation for a specific played move in the game.
 */
export interface MoveCoachReport {
  title: string;
  classification?: MoveClassification;
  summary: string;
  whyPlayedIssue?: string;
  bestLineNarrative?: LineNarrative;
  refutationNarrative?: LineNarrative;
  materialSummary: string;
  evalShiftText: string;
  specialLabels: string[];
}

export function buildMoveCoachReport(
  move: AnalyzedMove,
  liveLines: EngineLine[] = []
): MoveCoachReport {
  const actor = colorLabel(move.color);
  const meta = move.classification ? CLASSIFICATION_META[move.classification] : undefined;
  const moveTactic = detectMoveTactics(move.fenBefore, move.uci);

  const specialLabels: string[] = [];
  if (move.isForced) specialLabels.push('Forced move');
  if (move.isOnlyMove) specialLabels.push('Only move');
  if (moveTactic) {
    for (const ev of moveTactic.events) {
      if (ev.kind === 'checkmate' && !specialLabels.includes('Checkmate')) specialLabels.push('Checkmate');
      else if (ev.kind === 'fork' && !specialLabels.includes('Fork')) specialLabels.push('Fork');
      else if (ev.kind === 'pin' && !specialLabels.includes('Pin')) specialLabels.push('Pin');
      else if (ev.kind === 'skewer' && !specialLabels.includes('Skewer')) specialLabels.push('Skewer');
      else if ((ev.kind === 'discovered-check' || ev.kind === 'double-check') && !specialLabels.includes('Discovered check')) specialLabels.push('Discovered check');
      else if (ev.kind === 'discovered-attack' && !specialLabels.includes('Discovered attack')) specialLabels.push('Discovered attack');
      else if (ev.kind === 'sacrifice' && !specialLabels.includes('Sacrifice')) specialLabels.push('Sacrifice');
      else if (ev.kind === 'back-rank' && !specialLabels.includes('Back-rank threat')) specialLabels.push('Back-rank threat');
      else if (ev.kind === 'promotion' && !specialLabels.includes('Promotion')) specialLabels.push('Promotion');
    }
  }

  let title = `${actor} played ${move.san}`;
  if (meta) {
    title = move.isOnlyMove && move.classification === 'great'
      ? `Great (Only move) — ${move.san}`
      : move.isForced
      ? `Forced — ${move.san}`
      : `${meta.label} — ${move.san}`;
  }

  let summary = '';
  if (move.isForced) {
    summary = `This was the only legal move available for ${actor}.`;
  } else if (move.classification === 'book') {
    summary = move.openingName
      ? `This is standard opening theory in the ${move.openingName}${move.eco ? ` (${move.eco})` : ''}. Both sides are following well-tested developing moves.`
      : 'This move follows established opening theory.';
  } else if (move.classification === 'brilliant') {
    summary = `Outstanding sacrifice! ${actor} plays ${move.san}${moveTactic ? ` (${moveTactic.detailLine})` : ''}. Even though material is offered, concrete calculation proves it stays winning or holds the top engine evaluation.`;
  } else if (move.classification === 'great') {
    summary = `Only move! ${move.san} was the single move that kept the position strongly on track${moveTactic ? ` — ${moveTactic.detailLine}` : ''}. Any other try would drop a large chunk of advantage.`;
  } else if (move.classification === 'best') {
    summary = `${move.san} matches the engine’s #1 choice.${moveTactic ? ` It ${moveTactic.detailLine}.` : ''}`;
  } else if (move.classification === 'excellent') {
    summary = `Very strong move. ${move.san} keeps almost the entire evaluation of the best move${moveTactic ? ` and ${moveTactic.detailLine}` : ''}.`;
  } else if (move.classification === 'good') {
    summary = `Solid move. ${move.san}${moveTactic ? ` (${moveTactic.detailLine})` : ''}, though the engine slightly preferred another option.`;
  } else if (move.classification === 'inaccuracy') {
    summary = `A small slip. ${move.san} loses a little ground${move.bestMoveSan ? ` compared to ${move.bestMoveSan}` : ''}.`;
  } else if (move.classification === 'mistake') {
    summary = `That’s a mistake. ${move.san} hands the opponent real counterplay or material${move.bestMoveSan ? ` — ${move.bestMoveSan} was much stronger` : ''}.`;
  } else if (move.classification === 'miss') {
    summary = `Missed opportunity! Your opponent left a tactical opening, and ${move.san} let it slip away${move.bestMoveSan ? `. Playing ${move.bestMoveSan} would have punished it` : ''}.`;
  } else if (move.classification === 'blunder') {
    summary = `Tough blunder. ${move.san} makes a decisive concession${move.bestMoveSan ? ` where ${move.bestMoveSan} would have saved or won the game` : ''}.`;
  } else {
    summary = moveTactic
      ? `${actor} played ${move.san}, which ${moveTactic.detailLine}.`
      : `${actor} played ${move.san}. Run analysis to see the exact engine line and evaluation.`;
  }

  let evalShiftText = '';
  if (move.evalBefore && move.evalAfter) {
    const beforeStr = formatEval(move.evalBefore);
    const afterStr = formatEval(move.evalAfter);
    const swingCp = evalToNumericCp(move.evalAfter) - evalToNumericCp(move.evalBefore);
    if (move.evalBefore.mate !== null || move.evalAfter.mate !== null || Math.abs(swingCp) >= 20) {
      evalShiftText = `${beforeStr} → ${afterStr}`;
    } else {
      evalShiftText = `${afterStr} (steady)`;
    }
  }

  // Material balance after move
  const chessAfter = new Chess(move.fenAfter);
  const wMat = getMaterialCount(chessAfter, 'w');
  const bMat = getMaterialCount(chessAfter, 'b');
  const diff = wMat - bMat;
  const materialSummary =
    diff === 0 ? 'Material is equal.' : diff > 0 ? `White is up +${diff} in material.` : `Black is up +${Math.abs(diff)} in material.`;

  // Best line narrative (from stored review or live analysis)
  let bestLineNarrative: LineNarrative | undefined;
  if (move.bestLinePvUci && move.bestLinePvUci.length > 0 && move.bestMoveSan && move.bestMoveSan !== move.san) {
    bestLineNarrative = explainPvLine(move.fenBefore, move.bestLinePvUci, move.bestLineScore ?? move.evalBefore, 5);
  } else if (liveLines.length > 0 && liveLines[0].pvUci.length > 0) {
    bestLineNarrative = explainPvLine(move.fenAfter, liveLines[0].pvUci, liveLines[0].score, 5);
  }

  // Refutation line for inaccuracy / mistake / miss / blunder
  let refutationNarrative: LineNarrative | undefined;
  let whyPlayedIssue: string | undefined;
  const isError =
    move.classification === 'inaccuracy' ||
    move.classification === 'mistake' ||
    move.classification === 'miss' ||
    move.classification === 'blunder';

  if (isError && liveLines.length > 0 && liveLines[0].pvUci.length > 0) {
    refutationNarrative = explainPvLine(move.fenAfter, liveLines[0].pvUci, liveLines[0].score, 4);
    whyPlayedIssue = `Why ${move.san} gets punished: ${refutationNarrative.paragraph}`;
  }

  return {
    title,
    classification: move.classification,
    summary,
    whyPlayedIssue,
    bestLineNarrative,
    refutationNarrative,
    materialSummary,
    evalShiftText,
    specialLabels,
  };
}
