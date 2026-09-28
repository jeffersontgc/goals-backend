import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

/**
 * Dinero LIBRE con el que el usuario empieza (sin lo apartado para metas). Una
 * fila por usuario; sin fila = aun no configurado. Suma al balance disponible.
 */
@Entity('finance_opening_balance')
@Check('chk_fob_amount_non_negative', '"amount" >= 0')
export class FinanceOpeningBalance {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int', unique: true })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
