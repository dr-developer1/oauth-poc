import { Controller, Get, Header, Logger, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

@Controller()
export class SessionController {
  private readonly logger = new Logger('AuthController');

  @Get('api/me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request) {
    const user = req.session.user;
    this.logger.log(`8. /api/me answered (${user ? 200 : 401})`);
    if (!user) throw new UnauthorizedException();
    // Return only the profile fields the frontend needs, never session tokens.
    const { name, email, sub } = user;
    return { name, email, sub };
  }
}
