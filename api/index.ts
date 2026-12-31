import express from 'express';
import cookieParser from 'cookie-parser';
import { originProtection } from '../server/middleware/trial.ts';
import apiRoutes from '../server/routes/api.ts';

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
    console.error('[Traffic Pilot API] Unhandled error:', err);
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

export default app;
