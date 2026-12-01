import { Column, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'

@Entity('player_scores')
@Index('player_scores_leaderboard_indx', ['tournamentId', 'points', 'reachedAt', 'playerId'], { where: '"points" > 0' })
export class PlayerScoreEntity {
  @PrimaryColumn({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string

  @PrimaryColumn({ length: 64, name: 'player_id', type: 'varchar' })
  public readonly playerId!: string

  @Column({ name: 'points', type: 'bigint' })
  public readonly points!: string

  @Column({ name: 'reached_at', nullable: true, type: 'timestamptz' })
  public readonly reachedAt!: Date | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  public readonly updatedAt!: Date
}
