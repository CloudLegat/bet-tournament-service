import { setTimeout } from 'node:timers/promises'

import type { DatabaseAvailabilityPort } from '@/modules/tournament/application/ports/database-availability.port'

export async function waitForDatabase(database: DatabaseAvailabilityPort, signal: AbortSignal): Promise<void> {
  for (let delay = 1000; !signal.aborted; delay = Math.min(delay * 2, 30_000)) {
    await setTimeout(delay, undefined, { signal })
    if (await database.isAvailable()) return
  }
}
