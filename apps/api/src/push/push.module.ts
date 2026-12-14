import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { PrismaModule } from '../database/prisma.module';
import { FirebasePushService } from './firebase-push.service';

@Module({
  imports: [PrismaModule, CryptoModule],
  providers: [FirebasePushService],
  exports: [FirebasePushService],
})
export class PushModule {}
