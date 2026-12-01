import type { Type } from '@nestjs/common'
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger'

import { applyDecorators, HttpStatus } from '@nestjs/common'
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger'

import type { HttpFailure, ZodErrorDetail } from '@/modules/common/interfaces/api-response.interface'

import { errorEnvelope } from '@/modules/common/exceptions/api-http.exception'

const envelopeFields = ['status', 'http_code', 'meta', 'payload']

function statusFields(status: 'error' | 'success', code: number): Record<string, SchemaObject> {
  return {
    http_code: { description: 'HTTP status code.', example: code, format: 'int32', nullable: false, type: 'integer' },
    status: { description: 'Request outcome.', enum: [status], example: status, nullable: false, type: 'string' },
  }
}

export const ApiStandardResponse = (
  model: Type,
  options: { description: string, example: object, status?: number },
): ReturnType<typeof applyDecorators> => {
  const status = options.status ?? HttpStatus.OK

  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      description: options.description,
      schema: {
        description: 'Successful response envelope.',
        example: { http_code: status, meta: {}, payload: options.example, status: 'success' },
        nullable: false,
        properties: {
          ...statusFields('success', status),
          meta: { additionalProperties: false, description: 'Response metadata. Empty for this operation.', example: {}, nullable: false, type: 'object' },
          payload: { allOf: [{ $ref: getSchemaPath(model) }], description: options.description, example: options.example, nullable: false },
        },
        required: envelopeFields,
        type: 'object',
      },
      status,
    }),
  )
}

function validationSchema(issue: ZodErrorDetail): SchemaObject {
  return {
    description: 'Input validation failures.',
    example: [issue],
    items: {
      description: 'Validation failure for one input field.',
      example: issue,
      nullable: false,
      properties: {
        code: { description: 'Validation rule that failed.', example: issue.code, nullable: false, type: 'string' },
        expected: { description: 'Required input pattern.', example: issue.expected, format: 'regex', nullable: false, type: 'string' },
        message: { description: 'Human-readable validation error.', example: issue.message, nullable: false, type: 'string' },
        path: {
          description: 'Input location and field name.',
          example: issue.path,
          items: { description: 'Segment of the input path.', example: issue.path[0], nullable: false, type: 'string' },
          nullable: false,
          type: 'array',
        },
      },
      required: ['code', 'expected', 'message', 'path'],
      type: 'object',
    },
    nullable: false,
    type: 'array',
  }
}

function errorMetadata(failure: HttpFailure): SchemaObject {
  const issue = failure.validation?.[0]

  return {
    description: 'Failure reason and any field-specific validation errors.',
    example: errorEnvelope(failure).meta,
    nullable: false,
    properties: {
      reason: { description: failure.description, enum: [failure.reason], example: failure.reason, nullable: false, type: 'string' },
      ...(issue === undefined ? {} : { validation_error: validationSchema(issue) }),
    },
    required: issue === undefined ? ['reason'] : ['reason', 'validation_error'],
    type: 'object',
  }
}

function errorSchema(failure: HttpFailure): SchemaObject {
  return {
    description: 'Error response envelope.',
    example: errorEnvelope(failure),
    nullable: false,
    properties: {
      ...statusFields('error', failure.status),
      meta: errorMetadata(failure),
      payload: {
        description: 'Empty array on failure.',
        example: [],
        items: { description: 'No items are returned.', example: null, nullable: true, type: 'object' },
        maxItems: 0,
        nullable: false,
        type: 'array',
      },
    },
    required: envelopeFields,
    type: 'object',
  }
}

const ApiStandardErrorResponse = (failures: HttpFailure[]): ReturnType<typeof applyDecorators> => {
  const [first] = failures
  if (first === undefined) return applyDecorators()

  return applyDecorators(ApiResponse({
    content: {
      'application/json': {
        examples: Object.fromEntries(failures.map((failure) => [
          failure.description.replaceAll(/\W+/g, '_').replaceAll(/^_|_$/g, '').toLowerCase(),
          { summary: failure.description, value: errorEnvelope(failure) },
        ])),
        schema: errorSchema(first),
      },
    },
    description: failures.map((failure) => failure.description).join(' '),
    status: first.status,
  }))
}

export const ApiStandardErrorResponses = (...failures: HttpFailure[]): ReturnType<typeof applyDecorators> => {
  const byStatus = Map.groupBy(failures, (failure) => failure.status)

  return applyDecorators(...[...byStatus.values()].map((group) => ApiStandardErrorResponse(group)))
}

export function addResponseSchemaExamples(document: OpenAPIObject): void {
  for (const schema of Object.values(document.components?.schemas ?? {})) {
    if ('$ref' in schema) continue
    const examples = Object.entries(schema.properties ?? {})
      .flatMap(([key, property]) => 'example' in property ? [[key, property.example as unknown] as const] : [])
    schema.example = Object.fromEntries<unknown>(examples)
    schema.nullable = false
  }
}
