import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';

const derive = promisify(scrypt);
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const email = z.email().max(254).transform((value) => value.toLowerCase());
export const password = z.string().min(12, 'Use at least 12 characters.').max(128);
export const id = z.uuid();
export const line = (max) => z.string().trim().min(1).max(max);
export const optionalText = (max) => z.string().trim().max(max).default('');

export async function hashPassword(value) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(value, salt, 64, { N: 32768, maxmem: 64 * 1024 ** 2 });
  return salt + ':' + key.toString('hex');
}

const dummy = '0'.repeat(32) + ':' + '0'.repeat(128);
export async function verifyPassword(value, saved = dummy) {
  const [salt, hex] = saved.split(':');
  const key = await derive(value, salt, 64, { N: 32768, maxmem: 64 * 1024 ** 2 });
  return timingSafeEqual(key, Buffer.from(hex, 'hex'));
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this action.');
    next();
  };
}

export async function audit(db, actor, action, subject) {
  await db.query('INSERT INTO audit_events(actor_id, action, subject_id) VALUES($1,$2,$3)', [actor, action, subject]);
}
