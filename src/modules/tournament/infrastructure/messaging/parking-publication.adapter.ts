import type { Message } from 'amqplib'

import { Inject, Injectable } from '@nestjs/common'

import type { ParkingReason } from '@/modules/tournament/application/ports/tournament-metrics.port'

import { TOURNAMENT_PORT, type TournamentPort } from '@/modules/tournament/application/ports/tournament.port'
import { PARKING_EXCHANGE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { RABBITMQ_PUBLISHER_PORT, type RabbitMQPublisherPort } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

import { PARKED_AT_HEADER, parkingIdentity, sourceProperties } from './parking-messages'

@Injectable()
export class ParkingPublicationAdapter {
  public constructor(
    @Inject(RABBITMQ_PUBLISHER_PORT) private readonly publisher: RabbitMQPublisherPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
  ) {}

  public async park(message: Message, { error, reason, revision }: { error: string, reason: ParkingReason, revision: number | undefined }): Promise<string> {
    const { routingKey } = message.fields
    const tournamentId = this.tournament.tournament.id
    const properties = sourceProperties(message)
    const caseKey = parkingIdentity(message, [tournamentId, routingKey, reason, revision])
    await this.publisher.publish('parking', [{
      body: message.content,
      exchange: PARKING_EXCHANGE,
      options: {
        ...properties,
        headers: {
          ...properties.headers,
          [PARKED_AT_HEADER]: Math.floor(Date.now() / 1000),
          'x-original-routing-key': routingKey,
          'x-parking-case-id': caseKey,
          'x-parking-error': error,
          'x-parking-reason': reason,
          'x-parking-tournament-id': tournamentId,
          ...(revision === undefined ? {} : { 'x-parking-ledger-revision': revision }),
        },
      },
      routingKey,
    }])

    return caseKey
  }
}
