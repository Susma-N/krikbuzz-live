import { EventEmitter } from 'node:events';
import type { RealtimeServerEvent } from '../../lib/types.js';

/**
 * In-process realtime event bus bridging Next.js API routes, the ball simulator,
 * and the Socket.IO / raw WebSocket transport layer.
 *
 * Uses globalThis so Next.js dev route handlers and custom server share one bus.
 * Designed so Redis pub/sub can be plugged in when REDIS_URL is configured for
 * multi-instance horizontal scaling.
 */
class RealtimeBus extends EventEmitter {
  private clientCounter = 0;

  publish(matchId: string, event: RealtimeServerEvent): void {
    this.emit(`match:${matchId}`, event);
    this.emit('any', { matchId, event });
  }

  subscribe(matchId: string, handler: (event: RealtimeServerEvent) => void): () => void {
    const channel = `match:${matchId}`;
    this.on(channel, handler);
    return () => {
      this.off(channel, handler);
    };
  }

  incrementClients(): void {
    this.clientCounter += 1;
  }

  decrementClients(): void {
    this.clientCounter = Math.max(0, this.clientCounter - 1);
  }

  getClientCount(): number {
    return this.clientCounter;
  }
}

const globalForBus = globalThis as unknown as {
  __krikbuzzBus?: RealtimeBus;
};

export function getRealtimeBus(): RealtimeBus {
  if (!globalForBus.__krikbuzzBus) {
    globalForBus.__krikbuzzBus = new RealtimeBus();
    globalForBus.__krikbuzzBus.setMaxListeners(500);
  }
  return globalForBus.__krikbuzzBus;
}
