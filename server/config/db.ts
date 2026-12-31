import mongoose from 'mongoose';
import { env } from './env.ts';

let connectPromise: Promise<boolean> | null = null;
let lastConnectionError: string | null = null;

export function isMongoConfigured(): boolean {
  return Boolean(env.mongodbUri);
}

export function isMongoConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getMongoError(): string | null {
  return lastConnectionError;
}

function sanitizeMongoError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unable to connect to MongoDB.');
  const masked = raw.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://***@');
  if (/bad auth|authentication failed/i.test(masked)) {
    return 'MongoDB authentication failed. Verify the database username, URL-encoded password (special characters like @ # : / ? % must be percent-encoded), and user access in MONGODB_URI under Settings > Secrets.';
  }
  return masked;
}

export async function connectMongoDB(): Promise<boolean> {
  if (!env.mongodbUri) {
    lastConnectionError = 'MONGODB_URI is not configured in environment variables.';
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    lastConnectionError = null;
    return true;
  }

  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    try {
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 20000,
        maxPoolSize: 10,
      });
      lastConnectionError = null;
      console.log('[Traffic Pilot DB] Connected to MongoDB.');
      return true;
    } catch (err) {
      // Never log raw connection strings or credentials
      lastConnectionError = sanitizeMongoError(err);
      console.error('[Traffic Pilot DB] MongoDB connection failed:', lastConnectionError);
      return false;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

mongoose.connection.on('disconnected', () => {
  if (env.mongodbUri) {
    console.warn('[Traffic Pilot DB] MongoDB disconnected.');
  }
});

mongoose.connection.on('error', (err) => {
  const msg = sanitizeMongoError(err);
  lastConnectionError = msg;
  // Avoid printing the exact same initial connection error twice
  if (!connectPromise) {
    console.error('[Traffic Pilot DB] MongoDB runtime error:', msg);
  }
});
