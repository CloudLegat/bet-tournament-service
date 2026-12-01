import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Injectable } from '@nestjs/common'
import { PinoLogger } from 'nestjs-pino'

import { ApiHttpException, errorEnvelope } from '@/modules/common/exceptions/api-http.exception'
import { type ApiErrorResponse, HttpStatusReason } from '@/modules/common/interfaces/api-response.interface'
import { serializeLogError } from '@/platform/logging/serialize-log-error'

interface HttpRequest {
  id: string
  method: string
  url: string
}

interface HttpReply {
  status(code: number): { send(body: unknown): unknown }
}

const reasonMap: Record<number, HttpStatusReason> = {
  [HttpStatus.BAD_GATEWAY]: HttpStatusReason.BAD_GATEWAY,
  [HttpStatus.BAD_REQUEST]: HttpStatusReason.BAD_REQUEST,
  [HttpStatus.CONFLICT]: HttpStatusReason.CONFLICT,
  [HttpStatus.FORBIDDEN]: HttpStatusReason.FORBIDDEN,
  [HttpStatus.GATEWAY_TIMEOUT]: HttpStatusReason.GATEWAY_TIMEOUT,
  [HttpStatus.INTERNAL_SERVER_ERROR]: HttpStatusReason.INTERNAL_SERVER_ERROR,
  [HttpStatus.METHOD_NOT_ALLOWED]: HttpStatusReason.METHOD_NOT_ALLOWED,
  [HttpStatus.NOT_FOUND]: HttpStatusReason.NOT_FOUND,
  [HttpStatus.REQUEST_TIMEOUT]: HttpStatusReason.REQUEST_TIMEOUT,
  [HttpStatus.SERVICE_UNAVAILABLE]: HttpStatusReason.SERVICE_UNAVAILABLE,
  [HttpStatus.TOO_MANY_REQUESTS]: HttpStatusReason.REACHED_YOUR_HOURLY_LIMIT,
  [HttpStatus.UNAUTHORIZED]: HttpStatusReason.UNAUTHORIZED,
  [HttpStatus.UNPROCESSABLE_ENTITY]: HttpStatusReason.UNPROCESSABLE_ENTITY,
}

function isMalformedJson(exception: HttpException): boolean {
  return exception.getStatus() === 400 && /is not valid JSON|in JSON at position/.test(exception.message)
}

@Catch()
@Injectable()
export class GlobalExceptionFilter implements ExceptionFilter {
  public constructor(private readonly logger: PinoLogger) {}

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp()
    const request = ctx.getRequest<HttpRequest>()
    const response = ctx.getResponse<HttpReply>()
    const errorResponse = this.buildErrorResponse(exception)
    const logContext = {
      exception: serializeLogError(exception),
      http_code: errorResponse.http_code,
      method: request.method,
      reason: errorResponse.meta.reason,
      req_id: request.id,
      url: request.url.split('?')[0],
    }

    if (errorResponse.http_code < 500) this.logger.warn(logContext, 'Exception caught')
    else this.logger.error(logContext, 'Exception caught')
    response.status(errorResponse.http_code).send(errorResponse)
  }

  private buildErrorResponse(exception: unknown): ApiErrorResponse {
    if (exception instanceof ApiHttpException) return errorEnvelope(exception.failure)
    if (!(exception instanceof HttpException)) return this.envelope(HttpStatus.INTERNAL_SERVER_ERROR, HttpStatusReason.INTERNAL_SERVER_ERROR)
    const status = exception.getStatus()

    return this.envelope(status, isMalformedJson(exception) ? HttpStatusReason.MALFORMED_JSON : reasonMap[status] ?? HttpStatusReason.INTERNAL_SERVER_ERROR)
  }

  private envelope(status: number, reason: HttpStatusReason): ApiErrorResponse {
    return { http_code: status, meta: { reason }, payload: [], status: 'error' }
  }
}
