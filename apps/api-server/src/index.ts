import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { prisma } from './lib/prisma';
import { registerGpsGateway } from './sockets/gpsGateway';
import authRoutes from './routes/auth';
import fleetRoutes from './routes/fleet';
import operationsRoutes from './routes/operations';

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check & DB connectivity test
app.get('/api/health', async (_req, res) => {
  const [trucks, drivers, loads] = await Promise.all([
    prisma.truck.count(),
    prisma.driver.count(),
    prisma.load.count(),
  ]);
  res.json({
    status: 'ok',
    service: 'tms-api-server',
    database: 'connected',
    stats: { trucks, drivers, loads },
  });
});

// Mount REST API Modules
app.use('/api/auth', authRoutes);
app.use('/api/fleet', fleetRoutes);
app.use('/api/operations', operationsRoutes);

// Mount Real-Time GPS Socket.io Gateway
registerGpsGateway(io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`TMS API & GPS WebSocket server running on http://localhost:${PORT}`);
});
