import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

import {
  LegalConsentSource,
  LegalDocument,
  LegalPlatform,
} from '../enums/legal.enums';

/**
 * Evidencia de que el usuario acepto una version de un documento legal.
 * Solo se inserta: una nueva aceptacion es una fila nueva, nunca un update.
 */
@Entity('legal_consents')
@Index('idx_lc_user_document_acceptedAt', ['userId', 'document', 'acceptedAt'])
@Check('chk_lc_document', `"document" IN ('TERMS', 'PRIVACY')`)
@Check(
  'chk_lc_source',
  `"source" IN ('REGISTER', 'SOCIAL_SIGNUP', 'RECONSENT')`,
)
@Check(
  'chk_lc_platform',
  `"platform" IS NULL OR "platform" IN ('ios', 'android', 'web')`,
)
export class LegalConsent {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'text' })
  document!: LegalDocument;

  @Column({ type: 'text' })
  version!: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'acceptedAt' })
  acceptedAt!: Date;

  @Column({ type: 'text', nullable: true })
  platform!: LegalPlatform | null;

  @Column({ type: 'text' })
  source!: LegalConsentSource;
}
