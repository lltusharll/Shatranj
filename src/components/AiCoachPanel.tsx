import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Copy,
  Database,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {buildFullPromptBundle, CoachContextPayload} from '../chess/coachPrompts';
import {
  clearVectorStore,
  getAllVectorEntries,
  indexChessHistoryToVectorStore,
  searchVectorStore,
  VectorSearchHit,
} from '../chess/vectorStore';
import {PuzzleItem, SavedGame} from '../chess/types';

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  recalled?: Array<{title: string; kind: string; score: number}>;
}

export interface CoachPositionContext {
  fen: string;
  pgn: string;
  turn: 'w' | 'b';
  openingName?: string;
  lastMove?: {
    ply?: number;
    san?: string;
    uci?: string;
    classification?: string;
    evalBefore?: string;
    evalAfter?: string;
    bestMoveSan?: string;
    bestLinePvSan?: string[];
  };
  engineLines: Array<{
    multipv: number;
    scoreText: string;
    pvSan: string[];
  }>;
  playerRating?: number;
}

interface AiCoachPanelProps {
  context: CoachPositionContext;
  savedGames: SavedGame[];
  blunderPuzzles: PuzzleItem[];
  isOnline: boolean;
}

const QUICK_PROMPTS = [
  'What is the main plan here?',
  'Why is Stockfish’s top move best?',
  'Find similar mistakes in my history',
];

export const AiCoachPanel: React.FC<AiCoachPanelProps> = ({
  context,
  savedGames,
  blunderPuzzles,
  isOnline,
}) => {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [indexedCount, setIndexedCount] = useState(0);
  const [indexing, setIndexing] = useState(false);
  const [indexMsg, setIndexMsg] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void getAllVectorEntries().then((list) => setIndexedCount(list.length));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages, busy]);

  const handleIndexHistory = async () => {
    if (!isOnline || indexing) return;
    setError(null);
    setIndexMsg(null);
    setIndexing(true);
    try {
      const res = await indexChessHistoryToVectorStore(
        savedGames,
        blunderPuzzles,
        (done, total) => setIndexMsg(`Indexing ${done}/${total}…`)
      );
      setIndexedCount(res.total);
      setIndexMsg(
        res.added > 0
          ? `Indexed ${res.added} new item${res.added === 1 ? '' : 's'} locally.`
          : 'Vector store is up to date.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Indexing failed.');
    } finally {
      setIndexing(false);
    }
  };

  const handleClearIndex = async () => {
    await clearVectorStore();
    setIndexedCount(0);
    setIndexMsg('Local vector store cleared.');
  };

  const retrieveMemories = async (queryText: string): Promise<VectorSearchHit[]> => {
    if (!isOnline || indexedCount === 0) return [];
    try {
      return await searchVectorStore(queryText, 4);
    } catch {
      return [];
    }
  };

  const handleCopyPrompt = async () => {
    setError(null);
    try {
      const q = input.trim();
      const hits = await retrieveMemories(
        `${q} ${context.openingName ?? ''} ${context.lastMove?.san ?? ''} ${context.fen}`
      );
      const payload: CoachContextPayload = {
        ...context,
        recalledMemories: hits.map((h) => ({
          title: h.entry.title,
          text: h.entry.text,
          kind: h.entry.kind,
          score: h.score,
        })),
      };
      const bundle = buildFullPromptBundle(
        q,
        payload,
        messages.slice(-6).map((m) => ({role: m.role, text: m.text}))
      );
      await navigator.clipboard.writeText(bundle);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setError('Clipboard copy failed.');
    }
  };

  const handleExplainMove = async () => {
    if (!isOnline || busy) return;
    setError(null);
    setBusy(true);
    const label = context.lastMove?.san
      ? `Explain move ${context.lastMove.san}${context.lastMove.classification ? ` (${context.lastMove.classification})` : ''}`
      : 'Explain this position';
    const userMsg: CoachMessage = {id: `u-${Date.now()}`, role: 'user', text: label};
    setMessages((prev) => [...prev, userMsg]);
    try {
      const hits = await retrieveMemories(
        `${context.openingName ?? ''} ${context.lastMove?.san ?? ''} ${context.lastMove?.classification ?? ''} ${context.fen}`
      );
      const res = await fetch('/api/coach/explain-move', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          context: {
            ...context,
            recalledMemories: hits.map((h) => ({
              title: h.entry.title,
              text: h.entry.text,
              kind: h.entry.kind,
              score: h.score,
            })),
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {reply?: string; error?: string};
      if (!res.ok) throw new Error(data.error || 'Coach request failed.');
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply || 'No explanation returned.',
          recalled: hits.map((h) => ({
            title: h.entry.title,
            kind: h.entry.kind,
            score: Math.round(h.score * 100),
          })),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Coach.');
    } finally {
      setBusy(false);
    }
  };

  const handleAsk = async (rawQuestion?: string) => {
    const question = (rawQuestion ?? input).trim();
    if (!question || !isOnline || busy) return;
    setError(null);
    setInput('');
    setBusy(true);
    const historyForApi = messages.slice(-6).map((m) => ({role: m.role, text: m.text}));
    setMessages((prev) => [...prev, {id: `u-${Date.now()}`, role: 'user', text: question}]);

    try {
      const hits = await retrieveMemories(`${question} ${context.openingName ?? ''} ${context.lastMove?.san ?? ''}`);
      const res = await fetch('/api/coach/ask', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          question,
          history: historyForApi,
          context: {
            ...context,
            recalledMemories: hits.map((h) => ({
              title: h.entry.title,
              text: h.entry.text,
              kind: h.entry.kind,
              score: h.score,
            })),
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {reply?: string; error?: string};
      if (!res.ok) throw new Error(data.error || 'Coach request failed.');
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply || 'No reply returned.',
          recalled: hits.map((h) => ({
            title: h.entry.title,
            kind: h.entry.kind,
            score: Math.round(h.score * 100),
          })),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Coach.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Grounded header + Vector Store control */}
      <div className="p-2.5 rounded-2xl v3-surface-subtle space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Database className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--v3-primary)'}} />
            <span className="text-[11px] font-semibold truncate">
              Personal Vector Memory · {indexedCount} item{indexedCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleIndexHistory()}
              disabled={!isOnline || indexing}
              className="min-h-[26px] px-2 rounded-lg text-[10px] font-semibold v3-primary-btn disabled:opacity-40 inline-flex items-center gap-1"
            >
              {indexing && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{indexing ? 'Indexing…' : 'Index History'}</span>
            </button>
            {indexedCount > 0 && (
              <button
                type="button"
                onClick={() => void handleClearIndex()}
                aria-label="Clear vector store"
                title="Clear vector store"
                className="min-h-[26px] min-w-[26px] rounded-lg inline-flex items-center justify-center hover:text-rose-500 opacity-70 hover:opacity-100"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
        {indexMsg && (
          <div className="text-[10.5px]" style={{color: 'var(--v3-muted)'}}>
            {indexMsg}
          </div>
        )}
      </div>

      {/* One-tap Explain Move grounded in Stockfish + Copy Prompt */}
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <button
          type="button"
          onClick={() => void handleExplainMove()}
          disabled={!isOnline || busy}
          className="min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-primary-btn disabled:opacity-45"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span className="truncate">
            {context.lastMove?.san
              ? `Explain ${context.lastMove.san} with Stockfish`
              : 'Explain this position'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyPrompt()}
          title="Copy prepared Stockfish prompt"
          className="min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-secondary-btn shrink-0"
        >
          {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedPrompt ? 'Copied!' : 'Prompt'}</span>
        </button>
      </div>

      {/* Quick prompt chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={!isOnline || busy}
            onClick={() => void handleAsk(q)}
            className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium v3-surface-subtle hover:opacity-85 disabled:opacity-40 text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {!isOnline && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
          AI Coach requires an online connection. Stockfish analysis works offline anytime.
        </div>
      )}

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-400 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Conversation feed */}
      <div className="space-y-2 max-h-[250px] overflow-y-auto thin-scroll pr-0.5">
        {messages.length === 0 ? (
          <div className="py-5 text-center text-[11px]" style={{color: 'var(--v3-muted)'}}>
            Ask about plans, candidate moves, or your past blunders. Every reply is grounded in Stockfish’s live eval &amp; lines.
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`p-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'ml-6 font-medium'
                  : 'mr-2 v3-surface-subtle'
              }`}
              style={
                m.role === 'user'
                  ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-text)'}
                  : undefined
              }
            >
              <div>{m.text}</div>
              {m.recalled && m.recalled.length > 0 && (
                <div className="mt-2 pt-1.5 border-t flex flex-wrap gap-1" style={{borderColor: 'var(--v3-border-subtle)'}}>
                  {m.recalled.map((r, i) => (
                    <span
                      key={`${m.id}-rec-${i}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono v3-accent-soft"
                    >
                      <BookMarked className="w-2.5 h-2.5" />
                      <span className="truncate max-w-[140px]">{r.title}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        {busy && (
          <div className="p-2.5 rounded-2xl v3-surface-subtle text-xs inline-flex items-center gap-2" style={{color: 'var(--v3-muted)'}}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Thinking with Stockfish context…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Chat input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleAsk();
        }}
        className="flex items-center gap-1.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!isOnline || busy}
          placeholder="Ask your chess coach…"
          className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl text-xs v3-input"
        />
        <button
          type="submit"
          disabled={!isOnline || busy || !input.trim()}
          aria-label="Send question"
          className="min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center v3-primary-btn disabled:opacity-40 shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
