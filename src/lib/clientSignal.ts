// Generates a privacy-conscious SHA-256 hash of non-sensitive browser traits
// (never stored in localStorage/cookies, so clearing ordinary browser data does
// not reset it) to reinforce the server-side HttpOnly cookie and hashed IP checks.
// Note: Without accounts, a visitor on a completely different device and network
// cannot be reliably identified.
export async function getClientSignal(): Promise<string> {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const canvasSig = (() => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 120;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial, sans-serif';
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, 0, 120, 24);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('tp-browser-id', 4, 4);
        return canvas.toDataURL().slice(-64);
      } catch {
        return '';
      }
    })();

    const parts = [
      String(screen.width || 0),
      String(screen.height || 0),
      String(screen.colorDepth || 0),
      String(window.devicePixelRatio || 1),
      String(Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
      String(navigator.language || ''),
      String(navigator.hardwareConcurrency || 0),
      String(nav.deviceMemory || 0),
      canvasSig,
    ].join('|');

    if (window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(parts);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 48);
    }
    return parts.slice(0, 120);
  } catch {
    return '';
  }
}
