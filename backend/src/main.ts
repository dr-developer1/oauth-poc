import { NestFactory } from '@nestjs/core';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import session from 'express-session';
import { AppModule } from './app.module.js';
import { env } from './auth/oidc.provider.js';

loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)));
const app = await NestFactory.create(AppModule);
app.use(session({
  name: 'poc.sid',
  secret: env('SESSION_SECRET'),
  resave: false,
  saveUninitialized: false,
  // Secure is off only for this localhost HTTP demo. The cookie holds only a session ID.
  cookie: { httpOnly: true, sameSite: 'lax', path: '/', secure: false },
}));
await app.listen(3000, 'localhost');
