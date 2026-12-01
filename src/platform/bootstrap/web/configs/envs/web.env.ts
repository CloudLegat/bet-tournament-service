import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

export class WebEnv extends createZodDto(
  z.object({
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  }),
) {}
