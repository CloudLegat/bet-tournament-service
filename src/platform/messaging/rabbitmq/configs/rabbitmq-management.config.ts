import { Injectable } from '@nestjs/common'

import { RabbitMQManagementEnv } from './envs/rabbitmq.env'
import { RabbitMQManagementConfigurationError } from './rabbitmq-management-configuration.error'

@Injectable()
export class RabbitMQManagementConfig {
  public constructor(private readonly env: RabbitMQManagementEnv) {}

  public credentials(): { password: string, url: string, username: string } {
    const { RABBITMQ_MANAGEMENT_PASSWORD: password, RABBITMQ_MANAGEMENT_URL: url, RABBITMQ_MANAGEMENT_USERNAME: username } = this.env
    if (password === undefined || url === undefined || username === undefined) throw new RabbitMQManagementConfigurationError()

    return { password, url, username }
  }
}
