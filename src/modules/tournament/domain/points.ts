const MAX_BIGINT = 9_223_372_036_854_775_807n

export class Points {
  public static readonly zero = new Points(0n)

  private constructor(public readonly micro: bigint) {}

  public static fromMicro(micro: bigint): Points | undefined {
    if (micro < 0n || micro > MAX_BIGINT) return undefined

    return new Points(micro)
  }

  public static format(micro: bigint): string {
    const cents = micro / 10_000n

    return `${String(cents / 100n)}.${String(cents % 100n).padStart(2, '0')}`
  }
}
