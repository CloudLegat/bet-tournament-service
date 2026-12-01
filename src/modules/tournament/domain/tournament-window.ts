import type { Timestamp } from './timestamp'

export class TournamentWindow {
  private readonly finalAt: Timestamp

  public constructor(
    public readonly startsAt: Timestamp,
    public readonly endsAt: Timestamp,
    public readonly graceSeconds: number,
  ) {
    this.finalAt = endsAt.plusSeconds(graceSeconds)
  }

  public contains(settledAt: Timestamp): boolean {
    return !settledAt.isBefore(this.startsAt) && settledAt.isBefore(this.endsAt)
  }

  public isAfterGrace(now: Timestamp): boolean {
    return this.finalAt.isBefore(now)
  }
}
