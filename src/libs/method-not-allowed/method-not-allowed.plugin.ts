import { PathnameStore } from '@lunjs/pathname-store'
import { HttpStatus } from '@nestjs/common'

import { HttpStatusReason } from '@/modules/common/interfaces/api-response.interface'

interface RouteMatch { box: { store: string[] }, found: boolean }

interface RouteHooks {
  addHook(name: 'onRequest', hook: (request: { method: string, url: string }, reply: { header(name: string, value: string): unknown, status(code: number): { send(body: unknown): unknown } }) => Promise<void>): unknown
  addHook(name: 'onRoute', hook: (route: { method: string | string[], url: string }) => void): unknown
}

export function registerMethodNotAllowedHandler(fastifyInstance: RouteHooks): void {
  const routeStore = new PathnameStore()

  fastifyInstance.addHook('onRoute', (routeOptions) => {
    const { method, url } = routeOptions
    const methods = Array.isArray(method) ? method : [method]
    const existing = routeStore.find(url) as RouteMatch
    const currentMethods = existing.found ? existing.box.store : []
    routeStore.add(url, [...new Set([...currentMethods, ...methods])])
  })

  fastifyInstance.addHook('onRequest', async (request, reply) => {
    const match = routeStore.find(request.url.split('?')[0] ?? '') as RouteMatch
    if (!match.found || match.box.store.includes(request.method)) return

    reply.header('Allow', match.box.store.join(', '))
    await reply.status(HttpStatus.METHOD_NOT_ALLOWED).send({
      http_code: HttpStatus.METHOD_NOT_ALLOWED,
      meta: { reason: HttpStatusReason.METHOD_NOT_ALLOWED },
      payload: [],
      status: 'error',
    })
  })
}
