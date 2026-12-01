export class ReviewAdjustmentsCommand {
  public constructor(
    public readonly by: string,
    public readonly note: string,
    public readonly adjustmentIds: string[],
    public readonly tournamentId?: string,
  ) {}
}
