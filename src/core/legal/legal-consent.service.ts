import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { codedError } from '@/common/errors/coded-error';

import { AcceptLegalInput } from './dto/accept-legal.input';
import { LegalConsent } from './entities/legal-consent.entity';
import {
  LegalConsentSource,
  LegalDocument,
  LegalPlatform,
} from './enums/legal.enums';
import { LegalConsentRepository } from './legal-consent.repository';
import { LEGAL_ERROR_CODES } from './legal.errors';
import { LegalStatus } from './types/legal-status.type';
import { LegalVersions } from './types/legal-versions.type';

/** Versiones que dice haber aceptado el cliente; pueden faltar en socialLogin. */
export interface AcceptedLegalVersions {
  acceptedTermsVersion?: string | null;
  acceptedPrivacyVersion?: string | null;
}

/** Origen de la evidencia del alta y, si la app la informo, su plataforma. */
export interface SignupConsent {
  source: LegalConsentSource;
  platform?: LegalPlatform | null;
}

/**
 * Evidencia de aceptacion de terminos y privacidad. Las versiones vigentes
 * vienen del entorno (LEGAL_TERMS_VERSION, LEGAL_PRIVACY_VERSION).
 */
@Injectable()
export class LegalConsentService {
  constructor(
    private readonly config: ConfigService,
    private readonly consents: LegalConsentRepository,
  ) {}

  currentVersions(): LegalVersions {
    return {
      termsVersion: this.config.get<string>('LEGAL_TERMS_VERSION') as string,
      privacyVersion: this.config.get<string>(
        'LEGAL_PRIVACY_VERSION',
      ) as string,
    };
  }

  /**
   * Las dos versiones deben ser exactamente las vigentes. Si no, la app
   * mostro un texto viejo: LEGAL_VERSION_MISMATCH con las vigentes.
   */
  assertCurrent(accepted: AcceptedLegalVersions): void {
    const current = this.currentVersions();
    if (
      accepted.acceptedTermsVersion !== current.termsVersion ||
      accepted.acceptedPrivacyVersion !== current.privacyVersion
    ) {
      throw new BadRequestException(
        codedError(
          LEGAL_ERROR_CODES.VERSION_MISMATCH,
          'Las versiones aceptadas no son las vigentes',
          {
            currentTermsVersion: current.termsVersion,
            currentPrivacyVersion: current.privacyVersion,
          },
        ),
      );
    }
  }

  /** Alta por login social: sin las dos versiones no se crea la cuenta. */
  assertProvidedAndCurrent(accepted: AcceptedLegalVersions): void {
    if (!accepted.acceptedTermsVersion || !accepted.acceptedPrivacyVersion) {
      throw new BadRequestException(
        codedError(
          LEGAL_ERROR_CODES.CONSENT_REQUIRED,
          'Hay que aceptar los terminos y la politica de privacidad para crear la cuenta',
        ),
      );
    }
    this.assertCurrent(accepted);
  }

  /**
   * Evidencia del alta: las dos versiones vigentes, en la transaccion que crea
   * la cuenta. El llamador ya valido que el cliente acepto estas versiones.
   */
  recordSignup(
    userId: number,
    { source, platform = null }: SignupConsent,
    manager: EntityManager,
  ): Promise<void> {
    const current = this.currentVersions();
    return this.consents.insertMany(
      [
        buildConsentRow(
          userId,
          LegalDocument.TERMS,
          current.termsVersion,
          source,
          platform,
        ),
        buildConsentRow(
          userId,
          LegalDocument.PRIVACY,
          current.privacyVersion,
          source,
          platform,
        ),
      ],
      manager,
    );
  }

  async status(userId: number): Promise<LegalStatus> {
    const current = this.currentVersions();
    const latest = await this.consents.findLatestByUser(userId);
    const versionOf = (document: LegalDocument): string | null =>
      latest.find((row) => row.document === document)?.version ?? null;
    const acceptedTermsVersion = versionOf(LegalDocument.TERMS);
    const acceptedPrivacyVersion = versionOf(LegalDocument.PRIVACY);
    return {
      termsVersion: current.termsVersion,
      privacyVersion: current.privacyVersion,
      acceptedTermsVersion,
      acceptedPrivacyVersion,
      needsReconsent:
        acceptedTermsVersion !== current.termsVersion ||
        acceptedPrivacyVersion !== current.privacyVersion,
    };
  }

  /**
   * Nueva aceptacion (RECONSENT). Idempotente: solo escribe el documento cuya
   * ultima version aceptada no es ya la vigente.
   */
  async accept(userId: number, input: AcceptLegalInput): Promise<LegalStatus> {
    this.assertCurrent({
      acceptedTermsVersion: input.termsVersion,
      acceptedPrivacyVersion: input.privacyVersion,
    });
    const before = await this.status(userId);
    const rows: Partial<LegalConsent>[] = [];
    if (before.acceptedTermsVersion !== before.termsVersion) {
      rows.push(
        buildConsentRow(
          userId,
          LegalDocument.TERMS,
          before.termsVersion,
          LegalConsentSource.RECONSENT,
          input.platform,
        ),
      );
    }
    if (before.acceptedPrivacyVersion !== before.privacyVersion) {
      rows.push(
        buildConsentRow(
          userId,
          LegalDocument.PRIVACY,
          before.privacyVersion,
          LegalConsentSource.RECONSENT,
          input.platform,
        ),
      );
    }
    if (rows.length === 0) return before;
    await this.consents.insertMany(rows);
    return this.status(userId);
  }

  /** Borrado de cuenta: toda la evidencia del usuario, en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.consents.deleteAllByUser(userId, manager);
  }
}

const buildConsentRow = (
  userId: number,
  document: LegalDocument,
  version: string,
  source: LegalConsentSource,
  platform: LegalPlatform | null = null,
): Partial<LegalConsent> => ({
  uuid: uuidv4(),
  userId,
  document,
  version,
  source,
  platform,
});
