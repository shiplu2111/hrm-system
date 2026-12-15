import io from 'socket.io-client';
import type { InAppNotificationRecord } from '@hrm/shared-types';
import { getTenantAccessToken } from '@/lib/tenant-api-client';

interface RealtimeSocket {
  connected: boolean;
  connect: () => void;
  disconnect: () => void;
  on: (event: string, cb: (payload: InAppNotificationRecord) => void) => void;
  removeAllListeners: () => void;
}

type RealtimeNotificationListener = (
  notification: InAppNotificationRecord,
) => void;

const connectSocket = io as unknown as (
  uri: string,
  opts: Record<string, unknown>,
) => RealtimeSocket;

let socket: RealtimeSocket | null = null;
let activeToken: string | null = null;
const listeners = new Set<RealtimeNotificationListener>();

function ensureSocketConnected(): void {
  if (typeof window === 'undefined') return;
  const token = getTenantAccessToken();
  if (!token) {
    disconnectSocket();
    return;
  }

  if (socket && activeToken === token) {
    if (!socket.connected) {
      socket.connect();
    }
    return;
  }

  disconnectSocket();
  activeToken = token;

  // Connect to NestJS /realtime namespace on same origin (proxied via Vite / Nginx to API).
  socket = connectSocket('/realtime', {
    path: '/socket.io',
    auth: { token },
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 15000,
  });

  socket.on('notification', (payload: InAppNotificationRecord) => {
    if (!payload || typeof payload !== 'object' || !payload.id) return;
    for (const cb of listeners) {
      try {
        cb(payload);
      } catch {
        // Isolate listener failures
      }
    }
  });
}

function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  activeToken = null;
}

export function subscribeRealtimeNotifications(
  listener: RealtimeNotificationListener,
): () => void {
  listeners.add(listener);
  ensureSocketConnected();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      disconnectSocket();
    }
  };
}
