export const POST_FINAL_ADJUSTMENTS_PORT = Symbol('POST_FINAL_ADJUSTMENTS_PORT')

export interface PostFinalAdjustment {
  appliedAt: string
  betId: string
  deltaPoints: string
  frozenPosition: number | null
  id: string
  playerId: string
  source: string
}

export interface AdjustmentReview {
  closedIds: string[]
  tournamentId: string
  unknownOrStaleIds: string[]
}

export interface PostFinalAdjustmentsPort {
  listOpen(tournamentId: string): Promise<PostFinalAdjustment[]>
  review(request: { adjustmentIds: string[], by: string, note: string, tournamentId: string }): Promise<AdjustmentReview>
}
