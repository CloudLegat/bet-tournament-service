import { Column, Entity, PrimaryColumn } from 'typeorm'

import { AbstractEntity } from '@/libs/typeorm/abstract-entity'

@Entity('tournaments')
export class TournamentEntity extends AbstractEntity {
  @PrimaryColumn({ length: 64, name: 'id', type: 'varchar' })
  public readonly id!: string

  @Column({ name: 'ends_at', type: 'timestamptz' })
  public readonly endsAt!: Date

  @Column({ name: 'finalization_note', nullable: true, type: 'text' })
  public readonly finalizationNote!: string | null

  @Column({ name: 'finalized_at', nullable: true, type: 'timestamptz' })
  public readonly finalizedAt!: Date | null

  @Column({ length: 128, name: 'finalized_by', nullable: true, type: 'varchar' })
  public readonly finalizedBy!: string | null

  @Column({ name: 'grace_seconds', type: 'integer' })
  public readonly graceSeconds!: number

  @Column({ length: 255, name: 'name', type: 'varchar' })
  public readonly name!: string

  @Column({ name: 'rates', type: 'jsonb' })
  public readonly rates!: Record<string, string>

  @Column({ name: 'starts_at', type: 'timestamptz' })
  public readonly startsAt!: Date

  @Column({ length: 16, name: 'status', type: 'varchar' })
  public readonly status!: 'active' | 'final'
}
