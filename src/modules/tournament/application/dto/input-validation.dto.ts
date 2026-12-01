import { z } from 'zod'

import { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'
import { Timestamp } from '@/modules/tournament/domain/timestamp'

export const currencyCode = z.string().regex(/^[A-Z0-9]{3,10}$/)
export const eventId = z.string().min(1).max(64).refine((value) => !value.includes('\u0000') && value.isWellFormed())

export const identifierPattern = /^[A-Za-z0-9._:-]{1,64}$/
export const identifierSchema = z.string().regex(identifierPattern)

export const isoTimestamp = z.iso.datetime({ offset: true }).transform((value, ctx) => {
  const parsed = Timestamp.fromIso(value)
  if (parsed !== undefined) return parsed
  ctx.addIssue({ code: 'custom', message: 'Expected an ISO timestamp with a valid UTC offset' })

  return z.NEVER
})

export const decimalAmount = z.string().transform((value, ctx) => {
  const parsed = DecimalAmount.parse(value)
  if (parsed !== undefined) return parsed
  ctx.addIssue({ code: 'custom', message: 'Expected an unsigned decimal string with at most 22 integral and eight fractional digits' })

  return z.NEVER
})
