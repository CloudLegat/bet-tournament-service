import type { IncomingMessage } from 'node:http'

import { randomUUID } from 'node:crypto'

export function requestId(request: IncomingMessage): string {
  const header = request.headers['x-request-id']
  if (typeof header === 'string' && header.length > 0) return header

  return typeof request.id === 'string' && request.id.length > 0 ? request.id : randomUUID()
}
