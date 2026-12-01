import type { Result } from 'oxide.ts'

import type { FinalizationConsumerInactiveError } from '@/modules/tournament/application/errors/finalization-consumer-inactive.error'
import type { FinalizationQueueNotEmptyError } from '@/modules/tournament/application/errors/finalization-queue-not-empty.error'

export const QUEUE_STATE_PORT = Symbol('QUEUE_STATE_PORT')

export type QueueStateError = FinalizationConsumerInactiveError | FinalizationQueueNotEmptyError

export interface QueueStatePort {
  requireDrained(): Promise<Result<void, QueueStateError>>
  waitForStatisticsRefresh(): Promise<void>
}
