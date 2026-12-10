import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, authorizeRoles } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// --- TRUCKS ---
router.get('/trucks', async (_req, res) => {
  const trucks = await prisma.truck.findMany({
    include: { assignedDriver: { include: { user: { select: { fullName: true, phone: true } } } } },
    orderBy: { unitNumber: 'asc' },
  });
  res.json(trucks);
});

router.post('/trucks', authorizeRoles('SUPER_ADMIN', 'FLEET_MANAGER'), async (req, res) => {
  try {
    const truck = await prisma.truck.create({
      data: {
        ...req.body,
        insuranceExpiry: new Date(req.body.insuranceExpiry),
        registrationExpiry: new Date(req.body.registrationExpiry),
      },
    });
    res.status(201).json(truck);
  } catch (err) {
    res.status(400).json({ error: 'Failed to create truck', details: String(err) });
  }
});

// --- DRIVERS ---
router.get('/drivers', async (_req, res) => {
  const drivers = await prisma.driver.findMany({
    include: {
      user: { select: { id: true, fullName: true, email: true, phone: true, status: true } },
      assignedTruck: { select: { id: true, unitNumber: true, licensePlate: true } },
    },
    orderBy: { employeeCode: 'asc' },
  });
  res.json(drivers);
});

router.post('/drivers', authorizeRoles('SUPER_ADMIN', 'FLEET_MANAGER'), async (req, res) => {
  try {
    const driver = await prisma.driver.create({
      data: {
        ...req.body,
        licenseExpiry: new Date(req.body.licenseExpiry),
        ...(req.body.medicalCertExpiry && { medicalCertExpiry: new Date(req.body.medicalCertExpiry) }),
      },
    });
    res.status(201).json(driver);
  } catch (err) {
    res.status(400).json({ error: 'Failed to create driver profile', details: String(err) });
  }
});

// --- CUSTOMERS ---
router.get('/customers', async (_req, res) => {
  const customers = await prisma.customer.findMany({ orderBy: { companyName: 'asc' } });
  res.json(customers);
});

router.post('/customers', authorizeRoles('SUPER_ADMIN', 'DISPATCHER', 'ACCOUNTANT'), async (req, res) => {
  try {
    const customer = await prisma.customer.create({ data: req.body });
    res.status(201).json(customer);
  } catch (err) {
    res.status(400).json({ error: 'Failed to create customer', details: String(err) });
  }
});

export default router;


