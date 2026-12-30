import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './server/config/env.ts';
import { connectMongoDB } from './server/config/db.ts';
import { originProtection } from './server/middleware/trial.ts';
import apiRoutes from './server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  if (!env.trialSecretConfigured) {
    console.warn(
      '[Traffic Pilot] TRIAL_SECRET is not set. Set TRIAL_SECRET so anonymous trial hashes remain consistent across server restarts.'
    );
  }

  if (env.mongodbUri) {
    await connectMongoDB();
  } else {
    console.warn('[Traffic Pilot] MONGODB_URI is not set. Audits and trial tracking require MONGODB_URI.');
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(originProtection);

  app.use('/api', apiRoutes);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api')) {
        return next(err);
      }
      console.error('[Traffic Pilot Server] Unhandled API error:', err);
      const isJsonSyntax =
        err instanceof SyntaxError &&
        typeof (err as { status?: number }).status === 'number' &&
        (err as { status?: number }).status === 400;
      return res.status(isJsonSyntax ? 400 : 500).json({
        error: isJsonSyntax
          ? 'We could not process that request. Please refresh the page and try again.'
          : 'Something went wrong on our end. Please try again in a moment.',
      });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[Traffic Pilot] Server listening on http://0.0.0.0:${env.port}`);
  });
}

startServer().catch((err) => {
  console.error('[Traffic Pilot] Fatal startup error:', err);
  process.exit(1);
});
