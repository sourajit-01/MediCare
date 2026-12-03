import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { digest, email, hashPassword, HttpError, line, optionalText, password, token, verifyPassword } from './security.js';
import { demoLogin, demoPassword } from './seed.js';

const prod = process.env.NODE_ENV === 'production';
const cookie = prod ? '__Host-medicare_session' : 'medicare_session';
const cookieOpts = { httpOnly: true, secure: prod, sameSite: 'lax', path: '/' };
const sessionAge = 8 * 60 * 60 * 1000;

export const publicColumns = 'u.id,u.email,u.name,u.role,u.active,u.phone,d.specialty,d.bio,d.clinic,d.verified';
export const accountQuery = `SELECT ${publicColumns} FROM users u LEFT JOIN doctors d ON d.user_id=u.id`;

async function startSession(db, res, userId) {
  const value = token();
  await db.query('DELETE FROM sessions WHERE user_id=$1 AND expires_at<=now()', [userId]);
  await db.query('INSERT INTO sessions VALUES($1,$2,$3)', [digest(value), userId, new Date(Date.now() + sessionAge).toISOString()]);
  res.cookie(cookie, value, { ...cookieOpts, maxAge: sessionAge });
  return (await db.query(accountQuery + ' WHERE u.id=$1', [userId])).rows[0];
}

export function authRoutes({ db, demo, origin }) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 18, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
  const mail = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;

  async function login(res, address, secret) {
    const { rows: [user] } = await db.query('SELECT id,password_hash,active FROM users WHERE email=$1', [address]);
    if (!(await verifyPassword(secret,user?.password_hash)) || !user?.active) throw new HttpError(401, 'The email or password is incorrect.');
    res.json(await startSession(db,res,user.id));
  }

  router.post('/login', limiter, async (req,res) => {
    const body = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body);
    await login(res,body.email,body.password);
  });
  router.post('/demo', limiter, async (req,res) => {
    if (!demo) throw new HttpError(404, 'Demo access is unavailable.');
    const { role } = z.object({ role:z.enum(['patient','doctor','admin']) }).parse(req.body);
    await login(res,demoLogin[role],demoPassword);
  });
  router.post('/register', limiter, async (req,res) => {
    const input = z.object({ name:line(100), email, password, role:z.enum(['patient','doctor']), specialty:optionalText(80) }).parse(req.body);
    if (input.role === 'doctor' && !input.specialty) throw new HttpError(400, 'Enter your specialization.');
    const hash = await hashPassword(input.password);
    const user = await db.transaction(async (tx) => {
      const { rows: [created] } = await tx.query('INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id', [input.name,input.email,hash,input.role]);
      if (input.role === 'doctor') await tx.query('INSERT INTO doctors(user_id,specialty) VALUES($1,$2)', [created.id,input.specialty]);
      return created;
    });
    res.status(201).json(await startSession(db,res,user.id));
  });
  router.post('/forgot', limiter, async (req,res) => {
    const input = z.object({ email }).parse(req.body);
    if (!mail || !process.env.EMAIL_FROM) throw new HttpError(503, 'Password reset email is unavailable. Contact your administrator.');
    const { rows: [user] } = await db.query('SELECT id,email FROM users WHERE email=$1 AND active', [input.email]);
    if (user) {
      const value = token();
      await db.query('INSERT INTO reset_tokens VALUES($1,$2,now()+interval \'30 minutes\')', [digest(value),user.id]);
      const url = new URL('/', origin);
      url.hash = 'reset=' + encodeURIComponent(value);
      // Deliver independently to keep the response consistent across addresses.
      void mail.sendMail({ from:process.env.EMAIL_FROM, to:user.email, subject:'Reset your MediCare AI password', text:'Use this link within 30 minutes to reset your password.\n\n' + url.href })
        .catch(() => console.error('A password reset email could not be sent.'));
    }
    res.json({ message:'If the email belongs to an active account, a reset link will be sent.' });
  });
  router.post('/reset', limiter, async (req,res) => {
    const input = z.object({ token:z.string().regex(/^[\w-]{43}$/), password }).parse(req.body);
    const hash = await hashPassword(input.password);
    await db.transaction(async (tx) => {
      const { rows:[candidate] } = await tx.query('SELECT user_id FROM reset_tokens WHERE token_hash=$1 AND expires_at>now()', [digest(input.token)]);
      if (!candidate) throw new HttpError(400, 'This reset link is invalid or expired.');
      const { rows:[user] } = await tx.query('SELECT id FROM users WHERE id=$1 AND active FOR UPDATE', [candidate.user_id]);
      const { rowCount } = await tx.query('DELETE FROM reset_tokens WHERE token_hash=$1 AND expires_at>now()', [digest(input.token)]);
      if (!user || !rowCount) throw new HttpError(400, 'This reset link is invalid or expired.');
      await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1', [user.id,hash]);
      await tx.query('DELETE FROM reset_tokens WHERE user_id=$1', [user.id]);
      await tx.query('DELETE FROM sessions WHERE user_id=$1', [user.id]);
    });
    res.clearCookie(cookie, cookieOpts).json({ message:'Password updated. Sign in with your new password.' });
  });
  router.post('/logout', async (req,res) => {
    const value = req.cookies[cookie];
    if (value) await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(value)]);
    res.clearCookie(cookie,cookieOpts).status(204).end();
  });
  return router;
}

export function authenticate(db) {
  return async (req,res,next) => {
    const value = req.cookies[cookie];
    if (!value) throw new HttpError(401, 'Sign in to continue.');
    const user = (await db.query(accountQuery + ' JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active', [digest(value)])).rows[0];
    if (!user) throw new HttpError(401, 'Your session has expired. Sign in again.');
    req.user = user;
    next();
  };
}
