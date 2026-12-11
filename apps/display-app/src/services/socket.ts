import { io, type Socket } from 'socket.io-client';

const WS_URL =
  import.meta.env.VITE_WS_URL ||
  (import.meta.env.PROD
    ? typeof window !== 'undefined'
      ? window.location.origin
      : ''
    : 'http://localhost:4000');

export function createDisplaySocket(deviceToken: string): Socket {
  return io(`${WS_URL}/realtime`, {
    auth: { token: deviceToken },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 30000,
    randomizationFactor: 0.5,
  });
}
