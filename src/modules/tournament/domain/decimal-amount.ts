export const DECIMAL_SCALE = 100_000_000n
const decimalAmountPattern = /^0*[0-9]{1,22}(?:\.[0-9]{1,8})?$/

export class DecimalAmount {
  private constructor(public readonly scaled: bigint) {}

  public static parse(value: string): DecimalAmount | undefined {
    if (!decimalAmountPattern.test(value)) return undefined

    const [whole = '', fraction = ''] = value.split('.')

    return new DecimalAmount(BigInt(whole) * DECIMAL_SCALE + BigInt(fraction.padEnd(8, '0')))
  }
  public toString(): string {
    return `${String(this.scaled / DECIMAL_SCALE)}.${String(this.scaled % DECIMAL_SCALE).padStart(8, '0')}`
  }
}
