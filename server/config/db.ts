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
      const msg = err instanceof Error ? err.message : 'Unable to connect to MongoDB.';
      // Never log raw connection strings or credentials
      lastConnectionError = msg.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://***@');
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
  const msg = err instanceof Error ? err.message : String(err);
  lastConnectionError = msg.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://***@');
  console.error('[Traffic Pilot DB] MongoDB runtime error:', lastConnectionError);
});
