import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { LegalConsent } from './entities/legal-consent.entity';
import { LegalDocument } from './enums/legal.enums';

/** Ultima version aceptada de un documento. */
export interface LatestConsentRow {
  document: LegalDocument;
  version: string;
}

@Injectable()
export class LegalConsentRepository {
  constructor(
    @InjectRepository(LegalConsent)
    private readonly repo: Repository<LegalConsent>,
  ) {}

  /**
   * Ultima version aceptada por documento. Dos filas de la misma transaccion
   * comparten `acceptedAt` (now() es el inicio de la transaccion): desempata
   * el id.
   */
  findLatestByUser(userId: number): Promise<LatestConsentRow[]> {
    return this.repo
      .createQueryBuilder('lc')
      .select('lc.document', 'document')
      .addSelect('lc.version', 'version')
      .distinctOn(['lc.document'])
      .where('lc.userId = :userId', { userId })
      .orderBy('lc.document')
      .addOrderBy('lc.acceptedAt', 'DESC')
      .addOrderBy('lc.id', 'DESC')
      .getRawMany<LatestConsentRow>();
  }

  /** Solo insercion: la evidencia no se edita. */
  async insertMany(
    rows: Partial<LegalConsent>[],
    manager?: EntityManager,
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.repoFor(manager).insert(rows);
  }

  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await this.repoFor(manager).delete({ userId });
  }

  private repoFor(manager?: EntityManager): Repository<LegalConsent> {
    return manager ? manager.getRepository(LegalConsent) : this.repo;
  }
}
