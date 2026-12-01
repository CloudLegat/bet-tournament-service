import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

@Entity('parking_decisions')
@Index('parking_decisions_tournament_id_case_key_uk', ['tournamentId', 'caseKey'], { unique: true })
export class ParkingDecisionEntity {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS', name: 'id', type: 'bigint' })
  public readonly id!: string

  @Column({ length: 16, name: 'action', type: 'varchar' })
  public readonly action!: 'discard' | 'resettle'

  @Column({ length: 64, name: 'bet_id', nullable: true, type: 'varchar' })
  public readonly betId!: string | null

  @Column({ length: 64, name: 'case_key', type: 'varchar' })
  public readonly caseKey!: string

  @Column({ name: 'decided_at', type: 'timestamptz' })
  public readonly decidedAt!: Date

  @Column({ length: 128, name: 'decided_by', nullable: true, type: 'varchar' })
  public readonly decidedBy!: string | null

  @Column({ name: 'message_id', nullable: true, type: 'text' })
  public readonly messageId!: string | null

  @Column({ name: 'note', type: 'text' })
  public readonly note!: string

  @Column({ length: 32, name: 'reason', type: 'varchar' })
  public readonly reason!: string

  @Column({ length: 64, name: 'tournament_id', type: 'varchar' })
  public readonly tournamentId!: string
}
