import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

import { currencyCode, identifierSchema, isoTimestamp } from '@/modules/tournament/application/dto/input-validation.dto'
import { DECIMAL_SCALE, DecimalAmount } from '@/modules/tournament/domain/decimal-amount'

const rate = z.string().transform((value, ctx) => {
  const amount = DecimalAmount.parse(value)
  if (amount !== undefined && amount.scaled > 0n) return amount
  ctx.addIssue({ code: 'custom', message: 'Rates must be positive decimals with at most 22 integral and eight fractional digits' })

  return z.NEVER
})

const rates = z.string().transform((value, ctx): unknown => {
  try {
    return JSON.parse(value) as unknown
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Expected a JSON object of currency rates' })

    return z.NEVER
  }
}).pipe(z.record(currencyCode, rate).refine((parsed) => parsed['USD']?.scaled === DECIMAL_SCALE, {
  error: 'USD rate must be exactly 1',
  path: ['USD'],
}))

export class TournamentEnv extends createZodDto(z.object({
  TOURNAMENT_ENDS_AT: isoTimestamp,
  TOURNAMENT_GRACE_SECONDS: z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(31_536_000)),
  TOURNAMENT_ID: identifierSchema,
  TOURNAMENT_NAME: z.string().trim().min(1).max(255),
  TOURNAMENT_RATES: rates,
  TOURNAMENT_STARTS_AT: isoTimestamp,
}).refine((env) => env.TOURNAMENT_STARTS_AT.isBefore(env.TOURNAMENT_ENDS_AT), {
  error: 'Tournament endsAt must be after startsAt',
  path: ['TOURNAMENT_ENDS_AT'],
})) {}
