import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth';

const router = Router();

// Register new staff user (always PENDING_APPROVAL until Super Admin approves)
router.post('/register', async (req, res) => {
  try {
    const { email, phone, password, fullName, role } = req.body;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(400).json({ error: 'Email already registered' });

    const allowedRoles = ['DISPATCHER', 'FLEET_MANAGER', 'ACCOUNTANT', 'DRIVER'];
    const assignedRole = allowedRoles.includes(role) ? role : 'DISPATCHER';

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        phone: phone || `999${Math.floor(1000000 + Math.random() * 9000000)}`,
        passwordHash,
        fullName,
        role: assignedRole as any,
        status: 'PENDING_APPROVAL',
      },
      select: { id: true, email: true, fullName: true, role: true, status: true },
    });

    res.status(201).json({
      message: 'Registration submitted. Awaiting Super Admin approval.',
      user,
    });
  } catch (err: any) {
    console.error('Register error:', err);
    res.status(500).json({ error: err?.message || 'Registration failed' });
  }
});

// Login (blocks unapproved/suspended users)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({
      where: { email },
      include: { driverProfile: true },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: `Account is ${user.status}. Awaiting Super Admin approval.` });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        driverId: user.driverProfile?.id || null,
      },
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: err?.message || 'Login failed' });
  }
});

// Super Admin: List all users & approve/suspend accounts
router.get('/users', authenticate, authorizeRoles('SUPER_ADMIN'), async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, phone: true, fullName: true, role: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(users);
});

router.patch('/users/:id/status', authenticate, authorizeRoles('SUPER_ADMIN'), async (req: AuthRequest, res) => {
  const { status, role } = req.body;
  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: { ...(status && { status }), ...(role && { role }) },
    select: { id: true, email: true, fullName: true, role: true, status: true },
  });
  res.json(updated);
});

export default router;
