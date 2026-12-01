export interface ZodErrorDetail {
  code: string
  expected?: string
  message: string
  path: (number | string)[]
}

interface ErrorMeta {
  reason: string
  validation_error?: ZodErrorDetail[]
}

export interface ApiSuccessResponse<T = unknown> {
  http_code: number
  meta: Record<string, never>
  payload: T
  status: 'success'
}

export interface ApiErrorResponse {
  http_code: number
  meta: ErrorMeta
  payload: []
  status: 'error'
}

export interface HttpFailure {
  description: string
  reason: HttpStatusReason
  status: number
  validation?: ZodErrorDetail[]
}

export const HttpStatusReason = {
  BAD_GATEWAY: 'BAD_GATEWAY',
  BAD_REQUEST: 'BAD_REQUEST',
  CONFLICT: 'CONFLICT',
  FORBIDDEN: 'FORBIDDEN',
  GATEWAY_TIMEOUT: 'GATEWAY_TIMEOUT',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  MALFORMED_JSON: 'MALFORMED_JSON',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  NOT_FOUND: 'NOT_FOUND',
  REACHED_YOUR_HOURLY_LIMIT: 'REACHED_YOUR_HOURLY_LIMIT',
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  RESOURCE_DOES_NOT_EXIST: 'RESOURCE_DOES_NOT_EXIST',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  UNPROCESSABLE_ENTITY: 'UNPROCESSABLE_ENTITY',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const

export type HttpStatusReason = typeof HttpStatusReason[keyof typeof HttpStatusReason]
