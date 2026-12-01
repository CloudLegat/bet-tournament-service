const MICROS_PER_MILLISECOND = 1_000n
const MICROS_PER_SECOND = 1_000_000n
const fraction = /\.(\d{1,6})\d*(?=Z|[+-])/u

function pad(value: bigint | number, width: number): string {
  return String(value).padStart(width, '0')
}

function isoYear(year: number): string {
  if (year >= 0 && year <= 9999) return pad(year, 4)

  return `${year < 0 ? '-' : '+'}${pad(Math.abs(year), 6)}`
}

export class Timestamp {
  public constructor(public readonly epochMicroseconds: bigint) {}

  public static fromDate(date: Date): Timestamp {
    return new Timestamp(BigInt(date.getTime()) * MICROS_PER_MILLISECOND)
  }

  public static fromIso(value: string): Timestamp | undefined {
    const milliseconds = Date.parse(value)
    if (!Number.isFinite(milliseconds)) return undefined
    const wholeSeconds = BigInt(Math.floor(milliseconds / 1000))
    const microseconds = BigInt((fraction.exec(value)?.[1] ?? '').padEnd(6, '0'))

    return new Timestamp(wholeSeconds * MICROS_PER_SECOND + microseconds)
  }

  public get epochMilliseconds(): number {
    const whole = this.epochMicroseconds / MICROS_PER_MILLISECOND
    const remainder = this.epochMicroseconds % MICROS_PER_MILLISECOND

    return Number(remainder < 0n ? whole - 1n : whole)
  }

  public equals(other: Timestamp): boolean {
    return this.epochMicroseconds === other.epochMicroseconds
  }

  public isBefore(other: Timestamp): boolean {
    return this.epochMicroseconds < other.epochMicroseconds
  }

  public plusSeconds(seconds: number): Timestamp {
    return new Timestamp(this.epochMicroseconds + BigInt(seconds) * MICROS_PER_SECOND)
  }

  public toISOString(): string {
    const date = new Date(this.epochMilliseconds)
    const day = [isoYear(date.getUTCFullYear()), pad(date.getUTCMonth() + 1, 2), pad(date.getUTCDate(), 2)].join('-')
    const time = [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()].map((value) => pad(value, 2)).join(':')
    const remainder = (this.epochMicroseconds % MICROS_PER_SECOND + MICROS_PER_SECOND) % MICROS_PER_SECOND

    return `${day}T${time}.${pad(remainder, 6)}Z`
  }
}
