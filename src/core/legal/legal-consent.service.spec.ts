import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { EntityManager } from 'typeorm';

import {
  LegalConsentSource,
  LegalDocument,
  LegalPlatform,
} from './enums/legal.enums';
import {
  LatestConsentRow,
  LegalConsentRepository,
} from './legal-consent.repository';
import { LegalConsentService } from './legal-consent.service';

const TERMS_VERSION = '2026-10-01';
const PRIVACY_VERSION = '2026-10-15';
const USER_ID = 42;

describe('LegalConsentService', () => {
  let service: LegalConsentService;

  const consents = {
    findLatestByUser: jest.fn<Promise<LatestConsentRow[]>, [number]>(),
    insertMany: jest.fn(),
    deleteAllByUser: jest.fn(),
  };
  const envMap: Record<string, string> = {
    LEGAL_TERMS_VERSION: TERMS_VERSION,
    LEGAL_PRIVACY_VERSION: PRIVACY_VERSION,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        LegalConsentService,
        { provide: LegalConsentRepository, useValue: consents },
        {
          provide: ConfigService,
          useValue: { get: (key: string) => envMap[key] },
        },
      ],
    }).compile();
    service = moduleRef.get(LegalConsentService);
  });

  const codeOf = (fn: () => void): string | undefined => {
    try {
      fn();
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return ((error as BadRequestException).getResponse() as { code: string })
        .code;
    }
    return undefined;
  };

  it('expone las versiones vigentes del entorno', () => {
    expect(service.currentVersions()).toEqual({
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
    });
  });

  describe('assertCurrent', () => {
    it('acepta exactamente las versiones vigentes', () => {
      expect(
        codeOf(() =>
          service.assertCurrent({
            acceptedTermsVersion: TERMS_VERSION,
            acceptedPrivacyVersion: PRIVACY_VERSION,
          }),
        ),
      ).toBeUndefined();
    });

    it.each([
      [
        {
          acceptedTermsVersion: '2026-09-01',
          acceptedPrivacyVersion: PRIVACY_VERSION,
        },
      ],
      [
        {
          acceptedTermsVersion: TERMS_VERSION,
          acceptedPrivacyVersion: TERMS_VERSION,
        },
      ],
      [{ acceptedTermsVersion: TERMS_VERSION }],
    ])('rechaza con LEGAL_VERSION_MISMATCH %j', (accepted) => {
      expect(codeOf(() => service.assertCurrent(accepted))).toBe(
        'LEGAL_VERSION_MISMATCH',
      );
    });
  });

  describe('assertProvidedAndCurrent (alta social)', () => {
    it.each([
      [{}],
      [{ acceptedTermsVersion: TERMS_VERSION }],
      [{ acceptedPrivacyVersion: PRIVACY_VERSION }],
      [{ acceptedTermsVersion: '', acceptedPrivacyVersion: '' }],
    ])('sin las dos versiones es LEGAL_CONSENT_REQUIRED %j', (accepted) => {
      expect(codeOf(() => service.assertProvidedAndCurrent(accepted))).toBe(
        'LEGAL_CONSENT_REQUIRED',
      );
    });

    it('con las dos pero viejas es LEGAL_VERSION_MISMATCH', () => {
      expect(
        codeOf(() =>
          service.assertProvidedAndCurrent({
            acceptedTermsVersion: '2020-01-01',
            acceptedPrivacyVersion: '2020-01-01',
          }),
        ),
      ).toBe('LEGAL_VERSION_MISMATCH');
    });
  });

  describe('recordSignup', () => {
    const manager = {} as EntityManager;

    it('escribe TERMS y PRIVACY vigentes con la plataforma del alta', async () => {
      await service.recordSignup(
        USER_ID,
        {
          source: LegalConsentSource.SOCIAL_SIGNUP,
          platform: LegalPlatform.ANDROID,
        },
        manager,
      );

      expect(consents.insertMany).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            userId: USER_ID,
            document: LegalDocument.TERMS,
            version: TERMS_VERSION,
            source: LegalConsentSource.SOCIAL_SIGNUP,
            platform: LegalPlatform.ANDROID,
          }),
          expect.objectContaining({
            userId: USER_ID,
            document: LegalDocument.PRIVACY,
            version: PRIVACY_VERSION,
            source: LegalConsentSource.SOCIAL_SIGNUP,
            platform: LegalPlatform.ANDROID,
          }),
        ],
        manager,
      );
    });

    it('sin plataforma deja la columna en null', async () => {
      await service.recordSignup(
        USER_ID,
        { source: LegalConsentSource.REGISTER },
        manager,
      );

      const [rows] = consents.insertMany.mock.calls[0] as [
        Array<{ platform: LegalPlatform | null }>,
      ];
      expect(rows.map((row) => row.platform)).toEqual([null, null]);
    });
  });

  describe('status', () => {
    it('sin aceptaciones pide reconsentir', async () => {
      consents.findLatestByUser.mockResolvedValue([]);

      await expect(service.status(USER_ID)).resolves.toEqual({
        termsVersion: TERMS_VERSION,
        privacyVersion: PRIVACY_VERSION,
        acceptedTermsVersion: null,
        acceptedPrivacyVersion: null,
        needsReconsent: true,
      });
    });

    it('pide reconsentir si solo una de las dos esta al dia', async () => {
      consents.findLatestByUser.mockResolvedValue([
        { document: LegalDocument.TERMS, version: TERMS_VERSION },
        { document: LegalDocument.PRIVACY, version: '2026-01-01' },
      ]);

      const status = await service.status(USER_ID);

      expect(status.acceptedPrivacyVersion).toBe('2026-01-01');
      expect(status.needsReconsent).toBe(true);
    });
  });

  describe('accept (RECONSENT)', () => {
    const input = {
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
      platform: LegalPlatform.IOS,
    };

    it('escribe solo el documento desactualizado, como RECONSENT con su plataforma', async () => {
      consents.findLatestByUser
        .mockResolvedValueOnce([
          { document: LegalDocument.TERMS, version: TERMS_VERSION },
          { document: LegalDocument.PRIVACY, version: '2026-01-01' },
        ])
        .mockResolvedValueOnce([
          { document: LegalDocument.TERMS, version: TERMS_VERSION },
          { document: LegalDocument.PRIVACY, version: PRIVACY_VERSION },
        ]);

      const status = await service.accept(USER_ID, input);

      expect(consents.insertMany).toHaveBeenCalledTimes(1);
      expect(consents.insertMany).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: USER_ID,
          document: 'PRIVACY',
          version: PRIVACY_VERSION,
          source: LegalConsentSource.RECONSENT,
          platform: LegalPlatform.IOS,
        }),
      ]);
      expect(status.needsReconsent).toBe(false);
    });

    it('es idempotente: si ya acepto lo vigente no escribe nada', async () => {
      consents.findLatestByUser.mockResolvedValue([
        { document: LegalDocument.TERMS, version: TERMS_VERSION },
        { document: LegalDocument.PRIVACY, version: PRIVACY_VERSION },
      ]);

      const status = await service.accept(USER_ID, input);

      expect(consents.insertMany).not.toHaveBeenCalled();
      expect(status.needsReconsent).toBe(false);
    });

    it('rechaza versiones que no son las vigentes sin escribir', async () => {
      await expect(
        service.accept(USER_ID, { ...input, termsVersion: '2020-01-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(consents.findLatestByUser).not.toHaveBeenCalled();
      expect(consents.insertMany).not.toHaveBeenCalled();
    });
  });
});
