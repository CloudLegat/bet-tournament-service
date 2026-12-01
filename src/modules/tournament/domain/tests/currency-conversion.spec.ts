import { describe, expect, it } from 'vitest'

import { convertToPoints } from '@/modules/tournament/domain/currency-conversion'
import { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'
import { Points } from '@/modules/tournament/domain/points'

function amount(value: string): DecimalAmount {
  const result = DecimalAmount.parse(value)
  if (result === undefined) throw new Error(`Invalid fixture amount: ${value}`)

  return result
}

describe('Currency conversion', () => {
  it('parses decimal strings up to 22 integral and eight fractional digits', () => {
    expect(amount('0.00001234').scaled).toBe(1234n)
    expect(DecimalAmount.parse('1.000000001')).toBeUndefined()
    expect(DecimalAmount.parse('10000000000000000000000')).toBeUndefined()
    expect(amount('09999999999999999999999.12345678').toString()).toBe('9999999999999999999999.12345678')
  })

  it('converts wins to micropoints without floating point', () => {
    expect(convertToPoints(amount('0.00001234'), amount('50000.12345678'))?.micro).toBe(617_001n)
    expect(convertToPoints(amount('0.47651'), amount('1'))?.micro).toBe(476_510n)
    expect(convertToPoints(amount('0'), amount('1'))?.micro).toBe(0n)
  })

  it('floors only the displayed cents', () => {
    expect(Points.format(617_001n)).toBe('0.61')
    expect(Points.format(476_510n)).toBe('0.47')
  })
})
