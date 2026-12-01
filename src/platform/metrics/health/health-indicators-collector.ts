import type { HealthCheckResult, HealthIndicatorResult } from '@nestjs/terminus'

import { Injectable, Optional } from '@nestjs/common'
import { HealthCheckService, HealthIndicatorService, TypeOrmHealthIndicator } from '@nestjs/terminus'
import { connect } from 'amqplib'
import { DataSource } from 'typeorm'

import { DatabaseModule } from '@/platform/database/database.module'
import { RabbitMQConsumerConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-consumer.config'

@Injectable()
export class HealthIndicatorsCollector {
  public constructor(
    @DatabaseModule.InjectDataSource() private readonly dataSource: DataSource,
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly indicator: HealthIndicatorService,
    @Optional() private readonly broker?: RabbitMQConsumerConfig,
  ) {}

  public async healthCheck(): Promise<HealthCheckResult> {
    return this.health.check([
      async () => this.db.pingCheck('db', { connection: this.dataSource, timeout: 1000 }),
      ...(this.broker === undefined ? [] : [async () => this.rabbitMQ(this.broker?.url ?? '')]),
    ])
  }

  private async rabbitMQ(url: string): Promise<HealthIndicatorResult> {
    const check = this.indicator.check('rabbitmq')

    try {
      const connection = await connect(url, { timeout: 1000 })
      await connection.close()

      return check.up()
    } catch {
      return check.down()
    }
  }
}
