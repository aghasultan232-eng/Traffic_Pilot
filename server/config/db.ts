import mongoose from 'mongoose';
import { env } from './env.ts';

let connected = false;
let lastError: string | null = null;
let connectingPromise: Promise<boolean> | null = null;
let lastAttemptAt = 0;

export async function connectDatabase(): Promise<boolean> {
  if (!env.mongodbUri) {
    connected = false;
    lastError = 'MONGODB_URI is not configured in environment variables.';
    console.warn('[Traffic Pilot DB] MONGODB_URI not configured. Persistence routes will return 503.');
    return false;
  }

  if (connected && mongoose.connection.readyState === 1) {
    return true;
  }

  if (connectingPromise) {
    return connectingPromise;
  }

  lastAttemptAt = Date.now();
  connectingPromise = (async () => {
    try {
      mongoose.set('strictQuery', true);
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 8000,
        maxPoolSize: 10,
        family: 4,
      });
      connected = true;
      lastError = null;
      console.log('[Traffic Pilot DB] Connected to MongoDB Atlas.');

      if (mongoose.connection.listenerCount('disconnected') === 0) {
        mongoose.connection.on('disconnected', () => {
          connected = false;
        });
      }
      if (mongoose.connection.listenerCount('reconnected') === 0) {
        mongoose.connection.on('reconnected', () => {
          connected = true;
          lastError = null;
        });
      }

      return true;
    } catch (err) {
      connected = false;
      const rawMsg = err instanceof Error ? err.message : 'Failed to connect to MongoDB Atlas';
      if (
        rawMsg.toLowerCase().includes('whitelist') ||
        rawMsg.toLowerCase().includes('could not connect to any servers')
      ) {
        lastError =
          'MongoDB Atlas rejected the connection. Add 0.0.0.0/0 (Allow Access from Anywhere) in MongoDB Atlas Network Access for hosted Cloud Run IPs, then retry.';
      } else {
        lastError = rawMsg;
      }
      console.warn('[Traffic Pilot DB] Connection pending:', lastError);
      return false;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

export async function ensureDatabaseConnected(force = false): Promise<boolean> {
  if (isDbConnected()) return true;
  if (!env.mongodbUri) return false;
  if (!force && Date.now() - lastAttemptAt < 10_000) {
    return false;
  }
  return connectDatabase();
}

export function isDbConnected(): boolean {
  return connected && mongoose.connection.readyState === 1;
}

export function getDbError(): string | null {
  return lastError;
}
