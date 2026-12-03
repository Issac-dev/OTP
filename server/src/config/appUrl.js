export function getAppUrl(requestOrigin) {
  const configuredUrl = process.env.CLIENT_URL?.trim();
  const vercelHost = process.env.VERCEL_URL?.trim();
  const isProduction = process.env.NODE_ENV === 'production';
  const isLocal = (url) => /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(url.hostname);
  const candidates = [
    configuredUrl,
    vercelHost ? `https://${vercelHost.replace(/^https?:\/\//i, '')}` : null,
    isProduction ? null : requestOrigin?.trim()
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (
        ['https:', 'http:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        (!isProduction || (url.protocol === 'https:' && !isLocal(url)))
      ) {
        return url.origin;
      }
    } catch {
      // Try the next configured deployment URL.
    }
  }

  throw new Error('Set CLIENT_URL to the deployed HTTPS app URL (or configure VERCEL_URL).');
}
