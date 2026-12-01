import type { MicroserviceConfig } from './microservice-config'

export interface MicroserviceConfigProvider {
  createMicroserviceConfigs(): MicroserviceConfig[]
}
