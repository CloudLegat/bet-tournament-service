import type { ParkingSelector } from '@/modules/tournament/application/ports/parking-queue.port'

export class RedriveParkingCommand {
  public constructor(public readonly selector: ParkingSelector) {}
}
