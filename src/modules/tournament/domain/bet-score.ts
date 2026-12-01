import { Points } from './points'

export type BetScoreStatus = 'ignored_out_of_window' | 'rolled_back' | 'settled'

export class BetScore {
  private constructor(
    public readonly status: BetScoreStatus,
    public readonly points: Points,
  ) {}

  public static settled(points: Points): BetScore {
    return new BetScore('settled', points)
  }

  public static ignored(): BetScore {
    return new BetScore('ignored_out_of_window', Points.zero)
  }

  public static tombstone(): BetScore {
    return new BetScore('rolled_back', Points.zero)
  }
}
