import { z } from 'zod'

import type { Timestamp } from '@/modules/tournament/domain/timestamp'

import { currencyCode, decimalAmount, eventId, identifierSchema, isoTimestamp } from '@/modules/tournament/application/dto/input-validation.dto'

export const betSettledSchema = z.strictObject({
  betId: eventId,
  currency: currencyCode,
  playerId: identifierSchema,
  settledAt: isoTimestamp,
  stake: decimalAmount,
  winAmount: decimalAmount,
})

export const betRollbackSchema = z.strictObject({
  betId: eventId,
  currency: currencyCode.optional(),
  playerId: identifierSchema,
  rolledBackAt: isoTimestamp.optional(),
  settledAt: isoTimestamp.optional(),
  stake: decimalAmount.optional(),
  winAmount: decimalAmount.optional(),
})

export type BetSettled = z.infer<typeof betSettledSchema>
export type BetRollbackPayload = z.infer<typeof betRollbackSchema>

export interface BetRollback {
  betId: string
  playerId: string
  rolledBackAt: Timestamp
}
