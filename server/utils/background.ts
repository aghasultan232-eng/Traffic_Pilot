import { waitUntil } from '@vercel/functions';

export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL);
}

/**
 * Keeps async background jobs (audits & competitor discovery) alive on Vercel
 * serverless functions via Fluid Compute waitUntil() without blocking HTTP responses.
 * Outside Vercel, runs the promise safely in-process.
 */
export function scheduleBackgroundTask(label: string, promise: Promise<unknown>): void {
  const safePromise = promise.catch((err) => {
    console.error(`[Traffic Pilot] ${label} error:`, err);
  });

  if (isVercelRuntime()) {
    try {
      waitUntil(safePromise);
      return;
    } catch (err) {
      console.warn(`[Traffic Pilot] waitUntil unavailable for ${label}:`, err);
    }
  }

  void safePromise;
}
