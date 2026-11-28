import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { SessionModule } from './session/session.module.js';

@Module({ imports: [AuthModule, SessionModule] })
export class AppModule {}
