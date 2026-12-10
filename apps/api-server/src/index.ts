import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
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

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: (process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : ['http://localhost:3000', 'http://127.0.0.1:3000']),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json());

async function ensureSuperAdmin() {
  try {
    const email = 'admin@tms.local';
    const passwordHash = await bcrypt.hash((process.env.SUPER_ADMIN_PASSWORD || 'Admin@1234'), 10);
    await prisma.user.upsert({
      where: { email },
      update: { status: 'ACTIVE', role: 'SUPER_ADMIN' },
      create: {
        email,
        phone: '9999999999',
        passwordHash,
        fullName: 'Rakesh Kumar (Super Admin)',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });
    console.log('Super Admin ready -> Email: admin@tms.local | Password: Admin@1234');
  } catch (err) {
    console.error('Failed to bootstrap Super Admin:', err);
  }
}

app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'TMS API Server is running. Check /api/health' });
});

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

app.use('/api/auth', authRoutes);
app.use('/api/fleet', fleetRoutes);
app.use('/api/operations', operationsRoutes);

registerGpsGateway(io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, async () => {
  await ensureSuperAdmin();
  console.log(`TMS API & GPS WebSocket server running on http://localhost:${PORT}`);
});

