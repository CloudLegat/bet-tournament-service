export const DATABASE_AVAILABILITY_PORT = Symbol('DATABASE_AVAILABILITY_PORT')

export interface DatabaseAvailabilityPort {
  isAvailable(): Promise<boolean>
}
