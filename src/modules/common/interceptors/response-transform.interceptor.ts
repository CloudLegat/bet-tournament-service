import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common'
import type { Observable } from 'rxjs'

import { Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { map } from 'rxjs'

import type { ApiSuccessResponse } from '@/modules/common/interfaces/api-response.interface'

import { SKIP_RESPONSE_TRANSFORM_KEY } from '@/modules/common/decorators/skip-response-transform.decorator'

@Injectable()
export class ResponseTransformInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T> | T> {
  public constructor(private readonly reflector: Reflector) {}

  public intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T> | T> {
    const skipTransform = this.reflector.getAllAndOverride<boolean | undefined>(
      SKIP_RESPONSE_TRANSFORM_KEY,
      [context.getHandler(), context.getClass()],
    )

    if (skipTransform === true) {
      return next.handle()
    }

    const response = context.switchToHttp().getResponse<{ statusCode: number }>()

    return next.handle().pipe(map((payload) => ({ http_code: response.statusCode, meta: {}, payload, status: 'success' as const })))
  }
}
