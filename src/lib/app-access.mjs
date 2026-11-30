import { createHash, timingSafeEqual } from 'node:crypto';

const localHost = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
const sha256 = text => createHash('sha256').update(text).digest();

export class AccessError extends Error {
  constructor(message, status, challenge = false) {
    super(message);
    this.status = status;
    this.challenge = challenge;
  }
}

function ownerOrigin(env) {
  try {
    const configured = env.POLYBOT_PUBLIC_ORIGIN || (env.RENDER === 'true' ? env.RENDER_EXTERNAL_URL : undefined);
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.origin !== configured) throw new Error();
    return url;
  } catch {
    throw new AccessError('Owner access is not configured.', 503);
  }
}

export function authorizeRequest(request, { sameOrigin = false, env = process.env } = {}) {
  const host = request.headers.get('host') || new URL(request.url).host;
  const mode = env.POLYBOT_ACCESS_MODE || 'local';
  let expectedOrigin;
  if (mode === 'local') {
    if (!localHost.test(host)) throw new AccessError('Polybot is available on this computer only.', 403);
    expectedOrigin = 'http://' + host;
  } else if (mode === 'owner') {
    const origin = ownerOrigin(env);
    if (origin.host !== host) throw new AccessError('Use the configured Polybot address.', 403);
    expectedOrigin = origin.origin;
    const owner = env.POLYBOT_OWNER_USER;
    const expectedHash = env.POLYBOT_OWNER_PASSWORD_SHA256;
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(owner || '') || !/^[a-f0-9]{64}$/.test(expectedHash || '')) {
      throw new AccessError('Owner sign-in is not configured.', 503);
    }
    const match = /^Basic ([a-zA-Z0-9+/]{1,256}={0,2})$/i.exec(request.headers.get('authorization') || '');
    const credentials = match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
    const colon = credentials.indexOf(':');
    const user = colon < 0 ? '' : credentials.slice(0, colon);
    const password = colon < 0 ? '' : credentials.slice(colon + 1);
    const matchesUser = timingSafeEqual(sha256(user), sha256(owner));
    const matchesPassword = timingSafeEqual(sha256(password), Buffer.from(expectedHash, 'hex'));
    if (!matchesUser || !matchesPassword) throw new AccessError('Owner sign-in required.', 401, true);
  } else {
    throw new AccessError('Polybot access mode is not configured.', 503);
  }
  const origin = request.headers.get('origin');
  if ((sameOrigin && !origin) || (origin && origin !== expectedOrigin) || request.headers.get('sec-fetch-site') === 'cross-site' && sameOrigin) {
    throw new AccessError('Submit requests from the Polybot workspace.', 403);
  }
}

export function accessResponse(error) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (error.challenge) headers['WWW-Authenticate'] = 'Basic realm="Polybot owner", charset="UTF-8"';
  return Response.json({ error: error.message }, { status: error.status, headers });
}
