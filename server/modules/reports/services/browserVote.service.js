import crypto from 'node:crypto';

const COOKIE_NAME = 'mw_vote';
const MAX_AGE = 365 * 24 * 60 * 60 * 1000;

export function browserVoter(req, res, secret) {
  if (!secret) throw new Error('vote_identity_secret_not_configured');
  const sign = id => crypto.createHmac('sha256', secret).update(`vote:${id}`).digest('hex');
  const cookie = (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  const match = /^([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(cookie || '');
  let id;
  if (match && crypto.timingSafeEqual(Buffer.from(match[2], 'hex'), Buffer.from(sign(match[1]), 'hex'))) {
    id = match[1];
  } else {
    id = crypto.randomBytes(32).toString('hex');
    res.cookie(COOKIE_NAME, `${id}.${sign(id)}`, {
      httpOnly: true, secure: req.secure, sameSite: 'lax', path: '/api/reports', maxAge: MAX_AGE,
    });
  }
  return sign(id);
}
