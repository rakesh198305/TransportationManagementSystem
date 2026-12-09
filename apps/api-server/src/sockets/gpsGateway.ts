import { Server, Socket } from 'socket.io';
import { prisma } from '../lib/prisma';

interface GpsPingPayload {
  driverId: string;
  truckId?: string;
  loadId?: string;
  latitude: number;
  longitude: number;
  speed?: number;
  heading?: number;
  accuracy?: number;
  batteryPct?: number;
  recordedAt?: string;
}

export function registerGpsGateway(io: Server) {
  io.on('connection', (socket: Socket) => {
    // Dispatchers join the live fleet tracking room
    socket.on('join:dispatch_map', () => {
      socket.join('dispatch_map');
    });

    // Driver app emits live location pings
    socket.on('driver:location_ping', async (payload: GpsPingPayload) => {
      try {
        const recordedAt = payload.recordedAt ? new Date(payload.recordedAt) : new Date();

        // 1. Update driver's latest coordinates for fast map lookups
        await prisma.driver.update({
          where: { id: payload.driverId },
          data: {
            lastKnownLat: payload.latitude,
            lastKnownLng: payload.longitude,
            lastLocationAt: recordedAt,
          },
        });

        // 2. Append breadcrumb to historical GpsLog
        await prisma.gpsLog.create({
          data: {
            driverId: payload.driverId,
            truckId: payload.truckId,
            loadId: payload.loadId,
            latitude: payload.latitude,
            longitude: payload.longitude,
            speed: payload.speed,
            heading: payload.heading,
            accuracy: payload.accuracy,
            batteryPct: payload.batteryPct,
            recordedAt,
          },
        });

        // 3. Broadcast live position to all connected dispatchers
        io.to('dispatch_map').emit('fleet:location_updated', {
          ...payload,
          recordedAt: recordedAt.toISOString(),
        });
      } catch (err) {
        console.error('GPS ping ingestion error:', err);
      }
    });
  });
}
