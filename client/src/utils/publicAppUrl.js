export function getPublicAppUrl() {
  const configuredUrl = import.meta.env.VITE_APP_URL?.trim();
  const currentUrl = window.location.origin;
  const candidate = configuredUrl || currentUrl;

  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('Set VITE_APP_URL to the public URL guests should open.');
  }

  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new Error('The public app URL must use HTTPS.');
  }

  const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(url.hostname);
  if (isLocal) {
    throw new Error('This QR would only open on this computer. Set VITE_APP_URL to your deployed app URL first.');
  }

  return url.origin;
}
