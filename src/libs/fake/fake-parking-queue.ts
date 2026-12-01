import { Ok, type Result } from 'oxide.ts'

import type { ParkedEvent, ParkingDisposition, ParkingQueuePort, ParkingSelector, ParkingSummary } from '@/modules/tournament/application/ports/parking-queue.port'

export class FakeParkingQueue implements ParkingQueuePort {
  public readonly removed: string[] = []
  public readonly republished: string[] = []

  public constructor(public events: ParkedEvent[]) {}

  public async find(caseKey: string): Promise<ParkedEvent | undefined> {
    return Promise.resolve(this.events.find((event) => event.caseKey === caseKey))
  }

  public async process<E>(selector: ParkingSelector, decide: (event: ParkedEvent) => Promise<Result<ParkingDisposition, E>>): Promise<Result<number, E>> {
    let settled = 0
    for (const event of this.events.filter((item) => this.matches(selector, item))) {
      const disposition = await decide(event)
      if (disposition.isErr()) return disposition.map(() => settled)
      this.record(event, disposition.unwrap())
      settled++
    }

    return Ok(settled)
  }

  private matches(selector: ParkingSelector, event: ParkedEvent): boolean {
    return 'caseKey' in selector ? event.caseKey === selector.caseKey : event.reason === selector.reason
  }

  private record(event: ParkedEvent, disposition: ParkingDisposition): void {
    if (disposition === 'republish') this.republished.push(event.caseKey)
    else this.removed.push(event.caseKey)
  }

  public async summarize(): Promise<Record<string, ParkingSummary>> {
    return Promise.resolve({})
  }
}
