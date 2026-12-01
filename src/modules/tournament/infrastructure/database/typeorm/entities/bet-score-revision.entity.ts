import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm'

@Entity('bet_score_revisions')
export class BetScoreRevisionEntity {
  @PrimaryColumn({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string

  @PrimaryColumn({ length: 64, name: 'bet_id', type: 'varchar' })
  public readonly betId!: string

  @PrimaryColumn({ name: 'revision', type: 'integer' })
  public readonly revision!: number

  @Column({ length: 64, name: 'case_key', type: 'varchar' })
  public readonly caseKey!: string

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  public readonly createdAt!: Date

  @Column({ length: 10, name: 'currency', nullable: true, type: 'varchar' })
  public readonly currency!: string | null

  @Column({ length: 128, name: 'decided_by', type: 'varchar' })
  public readonly decidedBy!: string

  @Column({ name: 'note', type: 'text' })
  public readonly note!: string

  @Column({ length: 64, name: 'player_id', type: 'varchar' })
  public readonly playerId!: string

  @Column({ name: 'points', type: 'bigint' })
  public readonly points!: string

  @Column({ name: 'rate_used', nullable: true, precision: 30, scale: 8, type: 'numeric' })
  public readonly rateUsed!: string | null

  @Column({ name: 'win_amount', nullable: true, precision: 30, scale: 8, type: 'numeric' })
  public readonly winAmount!: string | null
}
