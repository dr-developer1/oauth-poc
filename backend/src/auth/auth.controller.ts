import { Controller, Get, Header, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('login')
  @Header('Cache-Control', 'no-store')
  async login(@Req() req: Request, @Res() res: Response) {
    res.redirect(302, await this.auth.startLogin(req.session));
  }

  @Get('callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async callback(@Req() req: Request, @Res() res: Response) {
    const queryStart = req.originalUrl.indexOf('?');
    const query = queryStart === -1 ? '' : req.originalUrl.slice(queryStart);
    await this.auth.completeLogin(req, query);
    res.redirect(302, '/');
  }
}
