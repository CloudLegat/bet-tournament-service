import { setTimeout } from 'node:timers/promises'

import { Injectable } from '@nestjs/common'
import { Err, Ok, type Result } from 'oxide.ts'
import { z } from 'zod'

import type { QueueStateError, QueueStatePort } from '@/modules/tournament/application/ports/queue-state.port'

import { FinalizationConsumerInactiveError } from '@/modules/tournament/application/errors/finalization-consumer-inactive.error'
import { FinalizationQueueNotEmptyError } from '@/modules/tournament/application/errors/finalization-queue-not-empty.error'
import { RabbitMQManagementConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-management.config'
import { BET_EVENTS_QUEUE, PARKING_QUEUE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { RabbitMQManagementHttpError } from '@/platform/messaging/rabbitmq/rabbitmq-management-http.error'

const STATISTICS_INTERVAL_MS = 5000

const queueState = z.object({
  consumers: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
  messages_unacknowledged: z.number().int().nonnegative(),
  state: z.literal('running'),
})

type QueueState = z.infer<typeof queueState>

@Injectable()
export class QueueStateAdapter implements QueueStatePort {
  public constructor(private readonly management: RabbitMQManagementConfig) {}

  public async requireDrained(): Promise<Result<void, QueueStateError>> {
    const [main, parking] = await Promise.all([this.getQueue(BET_EVENTS_QUEUE), this.getQueue(PARKING_QUEUE)])
    if (!this.isEmpty(main)) return Err(new FinalizationQueueNotEmptyError(BET_EVENTS_QUEUE))
    if (!this.isEmpty(parking)) return Err(new FinalizationQueueNotEmptyError(PARKING_QUEUE))
    if (main.consumers === 0) return Err(new FinalizationConsumerInactiveError())

    return Ok(undefined)
  }

  public async waitForStatisticsRefresh(): Promise<void> {
    await setTimeout(STATISTICS_INTERVAL_MS)
  }

  private isEmpty(state: QueueState): boolean {
    return state.messages === 0 && state.messages_unacknowledged === 0
  }

  private async getQueue(queue: string): Promise<QueueState> {
    const { password, url, username } = this.management.credentials()
    const response = await fetch(new URL(`/api/queues/%2F/${queue}`, url), {
      headers: { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` },
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) throw new RabbitMQManagementHttpError(response.status)

    return queueState.parse(await response.json())
  }
}
