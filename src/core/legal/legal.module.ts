import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LegalConsent } from './entities/legal-consent.entity';
import { LegalConsentRepository } from './legal-consent.repository';
import { LegalConsentService } from './legal-consent.service';
import { LegalResolver } from './legal.resolver';

@Module({
  imports: [TypeOrmModule.forFeature([LegalConsent])],
  providers: [LegalConsentService, LegalConsentRepository, LegalResolver],
  exports: [LegalConsentService],
})
export class LegalModule {}
