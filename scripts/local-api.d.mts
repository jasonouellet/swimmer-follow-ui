import type { IncomingMessage, ServerResponse } from 'node:http'

export function createLocalApi(options: { directory: string }): (request: IncomingMessage, response: ServerResponse, next: () => void) => Promise<void>
