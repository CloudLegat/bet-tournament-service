import { Column, Entity, Index, PrimaryColumn } from 'typeorm'

import type { BetScoreStatus } from '@/modules/tournament/domain/bet-score'

import { AbstractEntity } from '@/libs/typeorm/abstract-entity'

@Entity('bet_scores')
@Index('bet_scores_active_player_indx', { synchronize: false })
export class BetScoreEntity extends AbstractEntity {
  @PrimaryColumn({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string

  @PrimaryColumn({ length: 64, name: 'bet_id', type: 'varchar' })
  public readonly betId!: string

  @Column({ length: 10, name: 'currency', nullable: true, type: 'varchar' })
  public readonly currency!: string | null

  @Column({ name: 'last_rollback_at', nullable: true, type: 'timestamptz' })
  public readonly lastRollbackAt!: Date | null

  @Column({ default: 1, name: 'ledger_revision', type: 'integer' })
  public readonly ledgerRevision!: number

  @Column({ length: 64, name: 'player_id', type: 'varchar' })
  public readonly playerId!: string

  @Column({ default: 0, name: 'points', type: 'bigint' })
  public readonly points!: string

  @Column({ name: 'rate_used', nullable: true, precision: 30, scale: 8, type: 'numeric' })
  public readonly rateUsed!: string | null

  @Column({ name: 'rolled_back_at', nullable: true, type: 'timestamptz' })
  public readonly rolledBackAt!: Date | null

  @Column({ array: true, default: '{}', name: 'rollback_message_ids', type: 'text' })
  public readonly rollbackMessageIds!: string[]

  @Column({ name: 'settled_at', nullable: true, type: 'timestamptz' })
  public readonly settledAt!: Date | null

  @Column({ name: 'stake', nullable: true, precision: 30, scale: 8, type: 'numeric' })
  public readonly stake!: string | null

  @Column({ length: 32, name: 'status', type: 'varchar' })
  public readonly status!: BetScoreStatus

  @Column({ name: 'win_amount', nullable: true, precision: 30, scale: 8, type: 'numeric' })
  public readonly winAmount!: string | null
}
