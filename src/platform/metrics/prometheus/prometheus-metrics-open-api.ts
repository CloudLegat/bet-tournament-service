import type { OpenAPIObject } from '@nestjs/swagger'

export function documentPrometheusEndpoints(document: OpenAPIObject, port: number): void {
  document.paths['/metrics'] = {
    get: {
      description: 'Exposes process and tournament metrics on the dedicated Prometheus listener of the web or consumer process. The port is controlled by METRICS_PORT.',
      operationId: 'getPrometheusMetrics',
      responses: {
        200: {
          content: {
            'text/plain': {
              schema: {
                description: 'Metrics in the Prometheus text exposition format.',
                example: '# HELP process_cpu_seconds_total Total user and system CPU time spent in seconds.\n# TYPE process_cpu_seconds_total counter\nprocess_cpu_seconds_total 0.5\n',
                nullable: false,
                type: 'string',
              },
            },
          },
          description: 'Metrics scrape succeeded.',
        },
        500: { description: 'Metrics collection failed. The response body is empty.' },
      },
      servers: [{
        description: 'Dedicated metrics listener.',
        url: 'http://{host}:{port}',
        variables: {
          host: { default: 'web', description: 'Host of the web or consumer process.' },
          port: { default: String(port), description: 'Exposed metrics port.' },
        },
      }],
      summary: 'Scrape Prometheus metrics',
      tags: ['Monitoring'],
    },
  }
  document.paths['/ready'] = {
    get: {
      description: 'Checks the consumer subscription channel and a round-trip to writable PostgreSQL. The response body is empty.',
      operationId: 'getConsumerReadiness',
      responses: {
        200: { description: 'The consumer has an open subscription channel and PostgreSQL is writable.' },
        503: { description: 'The subscription or writable database is unavailable.' },
      },
      servers: [{
        description: 'Consumer metrics listener.',
        url: 'http://{host}:{port}',
        variables: {
          host: { default: 'consumer', description: 'Host of the consumer process.' },
          port: { default: String(port), description: 'Consumer metrics port.' },
        },
      }],
      summary: 'Check consumer readiness',
      tags: ['Monitoring'],
    },
  }
}
