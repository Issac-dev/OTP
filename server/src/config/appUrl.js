export function getAppUrl(requestOrigin) {
  const configuredUrl = process.env.CLIENT_URL?.trim();
  const vercelHost = process.env.VERCEL_URL?.trim();
  const candidate = configuredUrl ||
    (vercelHost ? `https://${vercelHost.replace(/^https?:\/\//i, '')}` : requestOrigin?.trim());

  if (!candidate) {
    throw new Error('Set CLIENT_URL or VERCEL_URL to the deployed app URL.');
  }

  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('The deployed app URL must be a valid absolute URL.');
  }

  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('The deployed app URL must use HTTP or HTTPS.');
  }

  if (process.env.NODE_ENV === 'production' &&
      (url.protocol !== 'https:' || /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(url.hostname))) {
    throw new Error('Production Paystack callbacks require the deployed HTTPS app URL.');
  }

  return url.origin;
}
