import { Column, Entity, Index, PrimaryColumn } from 'typeorm'

@Entity('final_standings')
@Index('final_standings_tournament_id_player_id_uk', ['tournamentId', 'playerId'], { unique: true })
export class FinalStandingEntity {
  @PrimaryColumn({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string

  @PrimaryColumn({ name: 'position', type: 'integer' })
  public readonly position!: number

  @Column({ length: 64, name: 'player_id', type: 'varchar' })
  public readonly playerId!: string

  @Column({ name: 'points', type: 'bigint' })
  public readonly points!: string
}
