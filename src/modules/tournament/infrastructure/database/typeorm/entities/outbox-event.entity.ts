import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

import { AbstractEntity } from '@/libs/typeorm/abstract-entity'

@Entity('outbox_events')
@Index('outbox_events_pending_sequence_indx', ['sequence'], { where: 'published_at IS NULL' })
export class OutboxEventEntity extends AbstractEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  public readonly id!: string

  @Column({ length: 100, name: 'event_type', type: 'varchar' })
  public readonly eventType!: string

  @Column({ length: 255, name: 'exchange_name', type: 'varchar' })
  public readonly exchangeName!: string

  @Column({ name: 'payload', type: 'jsonb' })
  public readonly payload!: object

  @Column({ name: 'published_at', nullable: true, type: 'timestamptz' })
  public readonly publishedAt!: Date | null

  @Column({ insert: false, name: 'sequence', type: 'bigint', update: false })
  public readonly sequence!: string
}
