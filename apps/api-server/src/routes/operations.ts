import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// --- LOADS & DISPATCH ---
router.get('/loads', async (req: AuthRequest, res) => {
  const where = req.user?.role === 'DRIVER'
    ? { driver: { userId: req.user.id } }
    : {};

  const loads = await prisma.load.findMany({
    where,
    include: {
      customer: { select: { companyName: true } },
      driver: { include: { user: { select: { fullName: true, phone: true } } } },
      truck: { select: { unitNumber: true, licensePlate: true } },
      stops: { orderBy: { sequenceOrder: 'asc' } },
      epods: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(loads);
});

router.post('/loads', authorizeRoles('SUPER_ADMIN', 'DISPATCHER'), async (req: AuthRequest, res) => {
  try {
    const { stops = [], ...loadData } = req.body;
    const totalCustomerRate =
      Number(loadData.linehaulRate || 0) +
      Number(loadData.fuelSurcharge || 0) +
      Number(loadData.accessorialCharges || 0);

    const load = await prisma.load.create({
      data: {
        ...loadData,
        dispatcherId: req.user!.id,
        totalCustomerRate,
        scheduledPickupAt: new Date(loadData.scheduledPickupAt),
        scheduledDeliveryAt: new Date(loadData.scheduledDeliveryAt),
        stops: {
          create: stops.map((s: any, idx: number) => ({
            ...s,
            sequenceOrder: s.sequenceOrder ?? idx + 1,
            appointmentStart: new Date(s.appointmentStart),
            ...(s.appointmentEnd && { appointmentEnd: new Date(s.appointmentEnd) }),
          })),
        },
      },
      include: { stops: true },
    });

    res.status(201).json(load);
  } catch (err) {
    res.status(400).json({ error: 'Failed to create load', details: String(err) });
  }
});

// Update Load Status (Used by both Dispatcher & Driver Mobile App)
router.patch('/loads/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const now = new Date();
    const updated = await prisma.load.update({
      where: { id: req.params.id },
      data: {
        status,
        ...(status === 'AT_PICKUP' && { actualPickupAt: now }),
        ...(status === 'DELIVERED' && { actualDeliveryAt: now }),
      },
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: 'Failed to update load status', details: String(err) });
  }
});

// --- ELECTRONIC PROOF OF DELIVERY (ePOD) ---
router.post('/loads/:id/epod', async (req, res) => {
  try {
    const { driverId, recipientName, signatureUrl, photoUrls, deliveryNotes, latitude, longitude, signedAt } = req.body;

    const epod = await prisma.epod.create({
      data: {
        loadId: req.params.id,
        driverId,
        recipientName,
        signatureUrl,
        photoUrls: photoUrls || [],
        deliveryNotes,
        latitude,
        longitude,
        signedAt: signedAt ? new Date(signedAt) : new Date(),
      },
    });

    await prisma.load.update({
      where: { id: req.params.id },
      data: { status: 'DELIVERED', actualDeliveryAt: new Date() },
    });

    res.status(201).json(epod);
  } catch (err) {
    res.status(400).json({ error: 'Failed to submit ePOD', details: String(err) });
  }
});

// --- INVOICING (Auto-generate draft invoice from delivered load) ---
router.post('/invoices/from-load/:loadId', authorizeRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req, res) => {
  try {
    const load = await prisma.load.findUnique({
      where: { id: req.params.loadId },
      include: { customer: true },
    });
    if (!load) return res.status(404).json({ error: 'Load not found' });

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + load.customer.paymentTerms);

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber: `INV-${Date.now()}`,
        customerId: load.customerId,
        dueDate,
        subtotal: load.totalCustomerRate,
        totalAmount: load.totalCustomerRate,
        items: {
          create: [
            {
              loadId: load.id,
              description: `Freight Transport - Load ${load.loadNumber} (${load.commodity})`,
              quantity: 1,
              unitPrice: load.totalCustomerRate,
              totalPrice: load.totalCustomerRate,
            },
          ],
        },
      },
      include: { items: true },
    });

    await prisma.load.update({ where: { id: load.id }, data: { status: 'INVOICED' } });
    res.status(201).json(invoice);
  } catch (err) {
    res.status(400).json({ error: 'Failed to generate invoice', details: String(err) });
  }
});

// --- DRIVER PAYROLL SETTLEMENT PREVIEW ---
router.get('/payroll/preview/:driverId', authorizeRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req, res) => {
  try {
    const { start, end } = req.query;
    const driver = await prisma.driver.findUnique({ where: { id: req.params.driverId } });
    if (!driver) return res.status(404).json({ error: 'Driver not found' });

    const loads = await prisma.load.findMany({
      where: {
        driverId: driver.id,
        status: { in: ['DELIVERED', 'POD_VERIFIED', 'INVOICED'] },
        ...(start && end && {
          actualDeliveryAt: { gte: new Date(String(start)), lte: new Date(String(end)) },
        }),
      },
    });

    const totalDistance = loads.reduce((sum, l) => sum + (l.actualDistance ?? l.estimatedDistance), 0);
    const totalRevenue = loads.reduce((sum, l) => sum + Number(l.linehaulRate), 0);
    const rate = Number(driver.payRate);

    let grossTripPay = 0;
    if (driver.payStructure === 'PER_MILE' || driver.payStructure === 'PER_KM') {
      grossTripPay = totalDistance * rate;
    } else if (driver.payStructure === 'PERCENTAGE_OF_LOAD') {
      grossTripPay = totalRevenue * (rate / 100);
    } else if (driver.payStructure === 'FLAT_PER_TRIP') {
      grossTripPay = loads.length * rate;
    }

    res.json({
      driverId: driver.id,
      payStructure: driver.payStructure,
      payRate: rate,
      loadsCompleted: loads.length,
      totalDistance,
      grossTripPay: Number(grossTripPay.toFixed(2)),
    });
  } catch (err) {
    res.status(400).json({ error: 'Failed to calculate payroll preview', details: String(err) });
  }
});

export default router;
