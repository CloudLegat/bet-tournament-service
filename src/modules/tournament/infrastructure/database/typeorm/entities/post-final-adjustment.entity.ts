import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

@Entity('post_final_adjustments')
@Index('post_final_adjustments_open_indx', ['tournamentId', 'id'], { where: '"reviewed_at" IS NULL' })
export class PostFinalAdjustmentEntity {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS', name: 'id', type: 'bigint' })
  public readonly id!: string

  @Column({ name: 'applied_at', type: 'timestamptz' })
  public readonly appliedAt!: Date

  @Column({ length: 64, name: 'bet_id', type: 'varchar' })
  public readonly betId!: string

  @Column({ name: 'delta_micro_points', type: 'bigint' })
  public readonly deltaMicroPoints!: string

  @Column({ name: 'frozen_position', nullable: true, type: 'integer' })
  public readonly frozenPosition!: number | null

  @Column({ length: 64, name: 'player_id', type: 'varchar' })
  public readonly playerId!: string

  @Column({ name: 'review_note', nullable: true, type: 'text' })
  public readonly reviewNote!: string | null

  @Column({ name: 'reviewed_at', nullable: true, type: 'timestamptz' })
  public readonly reviewedAt!: Date | null

  @Column({ length: 128, name: 'reviewed_by', nullable: true, type: 'varchar' })
  public readonly reviewedBy!: string | null

  @Column({ length: 32, name: 'source', type: 'varchar' })
  public readonly source!: string

  @Column({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string
}
