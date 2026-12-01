const connectionCode = /^(08\w{3}|57P0\w|25006|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EPIPE|EAI_AGAIN)$/
const connectionMessage = /connection terminated|timeout exceeded when trying to connect|server closed the connection unexpectedly/i

export function isDatabaseConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code: unknown = Reflect.get(error, 'code')

  return (typeof code === 'string' && connectionCode.test(code)) || connectionMessage.test(error.message)
}
