import { HttpException, HttpStatus } from '@nestjs/common'

import { type ApiErrorResponse, type HttpFailure, HttpStatusReason } from '@/modules/common/interfaces/api-response.interface'

export const serviceUnavailableFailure: HttpFailure = {
  description: 'PostgreSQL is unavailable.',
  reason: HttpStatusReason.SERVICE_UNAVAILABLE,
  status: HttpStatus.SERVICE_UNAVAILABLE,
}

export const internalFailure: HttpFailure = {
  description: 'An unexpected server error occurred.',
  reason: HttpStatusReason.INTERNAL_SERVER_ERROR,
  status: HttpStatus.INTERNAL_SERVER_ERROR,
}

export class ApiHttpException extends HttpException {
  public constructor(public readonly failure: HttpFailure, options?: { cause?: unknown }) {
    super(failure.description, failure.status, options)
  }
}

export function errorEnvelope(failure: HttpFailure): ApiErrorResponse {
  return {
    http_code: failure.status,
    meta: {
      reason: failure.reason,
      ...(failure.validation === undefined ? {} : { validation_error: failure.validation }),
    },
    payload: [],
    status: 'error',
  }
}
