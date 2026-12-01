export const BETS_EXCHANGE = 'bets'
export const BET_EVENTS_QUEUE = 'tournament.bet-events'
export const PARKING_EXCHANGE = 'tournament.dlx'
export const PARKING_QUEUE = 'tournament.bet-events.parking'
export const TOURNAMENT_EVENTS_EXCHANGE = 'tournament.events'
export const UNKNOWN_BET_EVENT = 'unknown'

export const RabbitMQQueueOptions = {
  arguments: {
    'x-dead-letter-exchange': PARKING_EXCHANGE,
    'x-dead-letter-strategy': 'at-least-once',
    'x-delivery-limit': 5,
    'x-queue-type': 'quorum',
  },
  autoDelete: false,
  durable: true,
} as const
