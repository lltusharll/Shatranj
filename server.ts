import 'dotenv/config';
import express, {Request, Response} from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';
import {
  COACH_SYSTEM_INSTRUCTION,
  CoachContextPayload,
  buildCoachQuestionPrompt,
  buildExplainMovePrompt,
} from './src/chess/coachPrompts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Lazy singleton Gemini client — server-side only, never exposed to browser
let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.'),
      {statusCode: 503}
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  }
  return cachedAi;
}

function sendGeminiError(res: Response, err: unknown) {
  const anyErr = err as {status?: number; statusCode?: number; message?: string};
  const status = anyErr?.statusCode || anyErr?.status || 500;
  const rawMsg = anyErr?.message || 'Unexpected Gemini API error.';

  if (status === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
    res.status(status === 500 ? 403 : status).json({
      error: 'API key error. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'Rate limit reached on Gemini API. Wait a moment or upgrade your API key in Settings > Secrets.',
    });
    return;
  }
  res.status(status >= 400 && status < 600 ? status : 500).json({error: rawMsg});
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    res.json({ok: true, coachConfigured: hasKey});
  });

  // One-tap Stockfish-grounded move / position explanation
  app.post('/api/coach/explain-move', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      const context = (req.body?.context ?? {}) as CoachContextPayload;
      if (!context.fen && !context.lastMove?.san) {
        res.status(400).json({error: 'Missing position context.'});
        return;
      }

      const prompt = buildExplainMovePrompt(context);

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: COACH_SYSTEM_INSTRUCTION,
        generation_config: {thinking_level: 'low'},
        store: false,
      });

      res.json({reply: interaction.output_text?.trim() || 'No explanation returned.'});
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  // Multi-turn Stockfish-grounded Coach chat (stateless replay — safe for multi-user)
  app.post('/api/coach/ask', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      const question = String(req.body?.question ?? '').trim();
      if (!question) {
        res.status(400).json({error: 'Question cannot be empty.'});
        return;
      }
      const context = (req.body?.context ?? {}) as CoachContextPayload;
      const history = Array.isArray(req.body?.history)
        ? (req.body.history as Array<{role: 'user' | 'assistant'; text: string}>).slice(-8)
        : [];

      const prompt = buildCoachQuestionPrompt(question, context, history);

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: COACH_SYSTEM_INSTRUCTION,
        generation_config: {thinking_level: 'low'},
        store: false,
      });

      res.json({reply: interaction.output_text?.trim() || 'No reply returned.'});
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  // Embeddings endpoint for client-side IndexedDB semantic vector store (gemini-embedding-2)
  app.post('/api/coach/embed', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      const texts = req.body?.texts;
      if (!Array.isArray(texts) || texts.length === 0 || texts.length > 32) {
        res.status(400).json({error: 'Provide 1 to 32 text strings to embed.'});
        return;
      }
      const cleanTexts = texts.map((t) => String(t ?? '').slice(0, 1200));
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: cleanTexts,
      });
      const embeddings = (result.embeddings ?? []).map((e) => e.values ?? []);
      res.json({embeddings});
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shatranj server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
