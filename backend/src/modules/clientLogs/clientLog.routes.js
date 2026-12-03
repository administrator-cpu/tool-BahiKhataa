import express from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import logger from '../../utils/logger.js';

// Browser errors (a crash on a page, a failed upload) are sent here so they land in
// logs/error.log next to the server errors. Works before login too (login page errors),
// so it is rate-limited and every field is size-capped.
const router = express.Router();

const clientLogLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many client log reports.' }
});

const cap = (value, max) => (value === undefined || value === null ? undefined : String(value).slice(0, max));

// Who reported it, if they are logged in; never rejects the report
const userIdFromRequest = (req) => {
  const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : req.cookies?.token;
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET)?.id || null;
  } catch {
    return null;
  }
};

router.post('/', clientLogLimiter, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const level = body.level === 'warn' ? 'warn' : 'error';

  let context;
  try {
    context = body.context ? JSON.parse(cap(JSON.stringify(body.context), 2000)) : undefined;
  } catch {
    context = cap(JSON.stringify(body.context), 2000); // cut mid-JSON: keep it as text
  }

  logger[level](`[client] ${cap(body.message, 500) || 'Unknown browser error'}`, {
    page: cap(body.page, 300),
    source: cap(body.source, 100),
    userId: userIdFromRequest(req),
    userAgent: cap(req.headers['user-agent'], 200),
    ...(context !== undefined && { context }),
    ...(body.stack && { stack: cap(body.stack, 4000) })
  });

  res.status(204).end();
});

export default router;
