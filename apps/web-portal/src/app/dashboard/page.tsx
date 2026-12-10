'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import {
  Truck, Users, Package, MapPin, FileText, DollarSign,
  ShieldCheck, LogOut, Plus, RefreshCw, Navigation, Eye, X
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import dynamic from 'next/dynamic';
const LiveFleetMap = dynamic(() => import('@/components/LiveFleetMap'), { ssr: false });

type TabKey = 'loads' | 'gps' | 'fleet' | 'customers' | 'billing' | 'users';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('loads');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Core Data States
  const [loads, setLoads] = useState<any[]>([]);
  const [trucks, setTrucks] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [livePings, setLivePings] = useState<Record<string, any>>({});
  const socketRef = useRef<Socket | null>(null);
  const demoStepRef = useRef(0);
  const [autoSimulating, setAutoSimulating] = useState(false);
  const [selectedEpod, setSelectedEpod] = useState<any>(null);

  // Quick-Create Form States
  const [newTruck, setNewTruck] = useState({
    unitNumber: '', vin: '', licensePlate: '', make: '', model: '',
    year: 2025, vehicleType: 'SEMI_TRACTOR',
    insuranceExpiry: '2027-12-31', registrationExpiry: '2027-12-31',
  });
  const [newDriver, setNewDriver] = useState({
    userId: '', employeeCode: '', licenseNumber: '', licenseState: 'UP',
    licenseExpiry: '2029-12-31', payStructure: 'PER_KM', payRate: 18,
  });
  const [newCustomer, setNewCustomer] = useState({
    companyName: '', billingEmail: '', billingAddress: '',
    city: '', state: '', postalCode: '', paymentTerms: 30,
  });
  const [newLoad, setNewLoad] = useState({
    loadNumber: '',
    customerId: '', driverId: '', truckId: '',
    commodity: '', weight: 20000, estimatedDistance: 250,
    linehaulRate: 1200, scheduledPickupAt: '', scheduledDeliveryAt: '',
    pickupFacility: '', pickupCity: '', pickupState: '', pickupZip: '',
    dropFacility: '', dropCity: '', dropState: '', dropZip: '',
  });
  const [payrollPreview, setPayrollPreview] = useState<any>(null);

  const loadAllData = useCallback(async (currentUser: any) => {
    setLoading(true);
    setError('');
    try {
      const [loadsData, trucksData, driversData, customersData] = await Promise.all([
        apiFetch('/operations/loads'),
        apiFetch('/fleet/trucks'),
        apiFetch('/fleet/drivers'),
        apiFetch('/fleet/customers'),
      ]);
      setLoads(loadsData);
      setTrucks(trucksData);
      setDrivers(driversData);
      setCustomers(customersData);

      if (currentUser?.role === 'SUPER_ADMIN') {
        const uData = await apiFetch('/auth/users');
        setUsersList(uData);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const rawUser = sessionStorage.getItem('tms_user');
    const token = sessionStorage.getItem('tms_token');
    if (!rawUser || !token) {
      router.push('/login');
      return;
    }
    const parsedUser = JSON.parse(rawUser);
    setUser(parsedUser);
    setNewLoad((prev) => ({ ...prev, loadNumber: `LD-${Math.floor(10000 + Math.random() * 90000)}` }));
    loadAllData(parsedUser);

    const socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000');
    socketRef.current = socket;
    socket.on('connect', () => {
      socket.emit('join:dispatch_map');
    });
    socket.on('fleet:location_updated', (ping) => {
      setLivePings((prev) => ({ ...prev, [ping.driverId]: ping }));
    });

    return () => {
      socket.disconnect();
    };
  }, [router, loadAllData]);

  const handleSimulateDemoPing = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const demoDriverId = drivers[0]?.id || 'demo-truck-01';
    const step = demoStepRef.current++;
    const lat = Number((28.6692 + step * 0.0025).toFixed(6));
    const lng = Number((77.4538 + Math.sin(step * 0.4) * 0.003 + step * 0.002).toFixed(6));

    socket.emit('driver:location_ping', {
      driverId: demoDriverId,
      loadId: loads[0]?.id || null,
      latitude: lat,
      longitude: lng,
      speed: 48 + (step % 15),
      batteryPct: Math.max(20, 98 - (step % 40)),
      recordedAt: new Date().toISOString(),
    });
  }, [drivers, loads]);

  useEffect(() => {
    if (!autoSimulating) return;
    handleSimulateDemoPing();
    const timer = setInterval(handleSimulateDemoPing, 3000);
    return () => clearInterval(timer);
  }, [autoSimulating, handleSimulateDemoPing]);

  function handleLogout() {
    sessionStorage.removeItem('tms_token');
    sessionStorage.removeItem('tms_user');
    router.push('/login');
  }

  async function handleCreateTruck(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/fleet/trucks', {
        method: 'POST',
        body: JSON.stringify({ ...newTruck, year: Number(newTruck.year) }),
      });
      setNotice(`Truck ${newTruck.unitNumber} added.`);
      setNewTruck({ ...newTruck, unitNumber: '', vin: '', licensePlate: '', make: '', model: '' });
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateDriver(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/fleet/drivers', {
        method: 'POST',
        body: JSON.stringify({ ...newDriver, payRate: Number(newDriver.payRate) }),
      });
      setNotice(`Driver profile ${newDriver.employeeCode} created.`);
      setNewDriver({ ...newDriver, userId: '', employeeCode: '', licenseNumber: '' });
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/fleet/customers', {
        method: 'POST',
        body: JSON.stringify({ ...newCustomer, paymentTerms: Number(newCustomer.paymentTerms) }),
      });
      setNotice(`Customer ${newCustomer.companyName} added.`);
      setNewCustomer({
        companyName: '', billingEmail: '', billingAddress: '',
        city: '', state: '', postalCode: '', paymentTerms: 30,
      });
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateLoad(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        loadNumber: newLoad.loadNumber,
        customerId: newLoad.customerId,
        ...(newLoad.driverId && { driverId: newLoad.driverId }),
        ...(newLoad.truckId && { truckId: newLoad.truckId }),
        status: newLoad.driverId ? 'DISPATCHED' : 'DRAFT',
        commodity: newLoad.commodity,
        weight: Number(newLoad.weight),
        estimatedDistance: Number(newLoad.estimatedDistance),
        linehaulRate: Number(newLoad.linehaulRate),
        scheduledPickupAt: newLoad.scheduledPickupAt,
        scheduledDeliveryAt: newLoad.scheduledDeliveryAt,
        stops: [
          {
            sequenceOrder: 1,
            stopType: 'PICKUP',
            facilityName: newLoad.pickupFacility,
            address: newLoad.pickupFacility,
            city: newLoad.pickupCity,
            state: newLoad.pickupState,
            postalCode: newLoad.pickupZip,
            appointmentStart: newLoad.scheduledPickupAt,
          },
          {
            sequenceOrder: 2,
            stopType: 'DROP_OFF',
            facilityName: newLoad.dropFacility,
            address: newLoad.dropFacility,
            city: newLoad.dropCity,
            state: newLoad.dropState,
            postalCode: newLoad.dropZip,
            appointmentStart: newLoad.scheduledDeliveryAt,
          },
        ],
      };
      await apiFetch('/operations/loads', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(`Load ${newLoad.loadNumber} dispatched.`);
      setNewLoad({ ...newLoad, loadNumber: `LD-${Math.floor(10000 + Math.random() * 90000)}`, commodity: '' });
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleStatusChange(loadId: string, status: string) {
    try {
      await apiFetch(`/operations/loads/${loadId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Load status updated to ${status}`);
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleGenerateInvoice(loadId: string) {
    try {
      const inv = await apiFetch(`/operations/invoices/from-load/${loadId}`, { method: 'POST' });
      setNotice(`Generated Invoice ${inv.invoiceNumber} ($${inv.totalAmount})`);
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handlePreviewPayroll(driverId: string) {
    try {
      const data = await apiFetch(`/operations/payroll/preview/${driverId}`);
      setPayrollPreview(data);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleApproveUser(targetUserId: string, status: string, role?: string) {
    try {
      await apiFetch(`/auth/users/${targetUserId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(role && { role }) }),
      });
      setNotice(`User updated to ${role || status}`);
      loadAllData(user);
    } catch (err: any) {
      setError(err.message);
    }
  }

  if (!user) return null;

  const existingDriverUserIds = new Set(drivers.map((d) => d.userId));
  const eligibleDriverUsers = usersList.filter(
    (u) => u.status === 'ACTIVE' && u.role === 'DRIVER' && !existingDriverUserIds.has(u.id)
  );

  const navItems: { key: TabKey; label: string; icon: any }[] = [
    { key: 'loads', label: 'Dispatch & Loads', icon: Package },
    { key: 'gps', label: 'Live Fleet GPS', icon: Navigation },
    { key: 'fleet', label: 'Trucks & Drivers', icon: Truck },
    { key: 'customers', label: 'Customers', icon: Users },
    { key: 'billing', label: 'Invoicing & Payroll', icon: DollarSign },
    ...(user.role === 'SUPER_ADMIN'
      ? [{ key: 'users' as TabKey, label: 'User Approvals', icon: ShieldCheck }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between p-4">
        <div>
          <div className="px-2 py-3 border-b border-slate-800 mb-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              TMS Control Tower
            </span>
            <h1 className="text-lg font-bold text-white mt-0.5">Fleet & Dispatch</h1>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => { setActiveTab(item.key); setError(''); setNotice(''); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <div className="px-2 mb-3">
            <p className="text-sm font-medium text-white truncate">{user.fullName}</p>
            <p className="text-xs text-amber-400">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-8 overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="grid grid-cols-4 gap-4 flex-1 mr-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400">Active Loads</p>
              <p className="text-2xl font-bold text-white mt-1">{loads.length}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400">Fleet Trucks</p>
              <p className="text-2xl font-bold text-amber-400 mt-1">{trucks.length}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400">Registered Drivers</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">{drivers.length}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400">Live GPS Streams</p>
              <p className="text-2xl font-bold text-sky-400 mt-1">{Object.keys(livePings).length}</p>
            </div>
          </div>

          <button
            onClick={() => loadAllData(user)}
            className="p-3 bg-slate-900 border border-slate-800 rounded-xl hover:border-amber-500 text-slate-300"
            title="Refresh Data"
          >
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-950/70 border border-emerald-700 text-emerald-300 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/70 border border-red-700 text-red-300 text-sm">
            {error}
          </div>
        )}

        {/* TAB 1: DISPATCH & LOADS */}
        {activeTab === 'loads' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateLoad} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400" /> Dispatch New Load
              </h2>
              <div className="grid grid-cols-4 gap-3 text-sm">
                <input required placeholder="Load #" value={newLoad.loadNumber}
                  onChange={(e) => setNewLoad({ ...newLoad, loadNumber: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <select required value={newLoad.customerId}
                  onChange={(e) => setNewLoad({ ...newLoad, customerId: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg">
                  <option value="">Select Customer *</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
                </select>
                <select value={newLoad.driverId}
                  onChange={(e) => setNewLoad({ ...newLoad, driverId: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg">
                  <option value="">Assign Driver (Optional)</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} ({d.employeeCode})</option>)}
                </select>
                <select value={newLoad.truckId}
                  onChange={(e) => setNewLoad({ ...newLoad, truckId: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg">
                  <option value="">Assign Truck (Optional)</option>
                  {trucks.map((t) => <option key={t.id} value={t.id}>{t.unitNumber} - {t.licensePlate}</option>)}
                </select>

                <input required placeholder="Commodity (e.g. Electronics)" value={newLoad.commodity}
                  onChange={(e) => setNewLoad({ ...newLoad, commodity: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required type="number" placeholder="Linehaul Rate ($)" value={newLoad.linehaulRate}
                  onChange={(e) => setNewLoad({ ...newLoad, linehaulRate: Number(e.target.value) })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required type="datetime-local" title="Pickup Date/Time" value={newLoad.scheduledPickupAt}
                  onChange={(e) => setNewLoad({ ...newLoad, scheduledPickupAt: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required type="datetime-local" title="Delivery Date/Time" value={newLoad.scheduledDeliveryAt}
                  onChange={(e) => setNewLoad({ ...newLoad, scheduledDeliveryAt: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />

                <input required placeholder="Pickup Facility" value={newLoad.pickupFacility}
                  onChange={(e) => setNewLoad({ ...newLoad, pickupFacility: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Pickup City" value={newLoad.pickupCity}
                  onChange={(e) => setNewLoad({ ...newLoad, pickupCity: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Pickup State" value={newLoad.pickupState}
                  onChange={(e) => setNewLoad({ ...newLoad, pickupState: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Pickup Postal Code" value={newLoad.pickupZip}
                  onChange={(e) => setNewLoad({ ...newLoad, pickupZip: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />

                <input required placeholder="Drop-off Facility" value={newLoad.dropFacility}
                  onChange={(e) => setNewLoad({ ...newLoad, dropFacility: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Drop-off City" value={newLoad.dropCity}
                  onChange={(e) => setNewLoad({ ...newLoad, dropCity: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Drop-off State" value={newLoad.dropState}
                  onChange={(e) => setNewLoad({ ...newLoad, dropState: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Drop-off Postal Code" value={newLoad.dropZip}
                  onChange={(e) => setNewLoad({ ...newLoad, dropZip: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
              </div>
              <button type="submit" className="mt-4 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm">
                Create & Dispatch Load
              </button>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-800/70 text-slate-300 text-xs uppercase">
                  <tr>
                    <th className="p-3">Load #</th>
                    <th className="p-3">Customer</th>
                    <th className="p-3">Route</th>
                    <th className="p-3">Driver / Truck</th>
                    <th className="p-3">Rate</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {loads.map((load) => (
                    <tr key={load.id} className="hover:bg-slate-800/40">
                      <td className="p-3 font-semibold text-amber-400">{load.loadNumber}</td>
                      <td className="p-3">{load.customer?.companyName}</td>
                      <td className="p-3 text-xs text-slate-300">
                        {load.stops?.[0]?.city}, {load.stops?.[0]?.state} -&gt; {load.stops?.[1]?.city}, {load.stops?.[1]?.state}
                      </td>
                      <td className="p-3 text-xs">
                        {load.driver?.user?.fullName || 'Unassigned'}
                        {load.truck ? ` (${load.truck.unitNumber})` : ''}
                      </td>
                      <td className="p-3 font-medium">${Number(load.totalCustomerRate).toFixed(2)}</td>
                      <td className="p-3">
                        <span className="px-2 py-1 rounded text-xs font-medium bg-slate-800 border border-slate-700">
                          {load.status}
                        </span>
                      </td>
                      <td className="p-3 flex flex-wrap gap-2">
                        {load.epods?.length > 0 && (
                          <button
                            onClick={() => setSelectedEpod({ loadNumber: load.loadNumber, ...load.epods[0] })}
                            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded text-xs flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> View ePOD
                          </button>
                        )}
                        {load.status !== 'DELIVERED' && load.status !== 'INVOICED' && (
                          <button
                            onClick={() => handleStatusChange(load.id, 'DELIVERED')}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs"
                          >
                            Mark Delivered
                          </button>
                        )}
                        {load.status === 'DELIVERED' && (
                          <button
                            onClick={() => handleGenerateInvoice(load.id)}
                            className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs"
                          >
                            Generate Invoice
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {loads.length === 0 && (
                    <tr><td colSpan={7} className="p-6 text-center text-slate-500">No loads created yet. Add a Customer first, then dispatch a load above.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: LIVE FLEET GPS */}
        {activeTab === 'gps' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-sky-400" /> Live Fleet OpenStreetMap Telemetry
                </h2>
                <p className="text-xs text-slate-400">
                  Real-time Socket.io tracking with movement trails and click-to-focus truck markers.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSimulateDemoPing}
                  className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-xs transition"
                >
                  Simulate Demo Truck Ping
                </button>
                <button
                  onClick={() => setAutoSimulating((prev) => !prev)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                    autoSimulating
                      ? 'bg-red-950 border-red-700 text-red-300 hover:bg-red-900'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-sky-500'
                  }`}
                >
                  {autoSimulating ? 'Stop Auto-Drive' : 'Auto-Drive (3s)'}
                </button>
              </div>
            </div>
            <LiveFleetMap livePings={livePings} drivers={drivers} />
          </div>
        )}

        {/* TAB 3: FLEET & DRIVERS */}
        {activeTab === 'fleet' && (
          <div className="space-y-6">
            {/* Driver Onboarding Form */}
            <form onSubmit={handleCreateDriver} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h2 className="text-base font-semibold mb-1">Onboard Driver Profile</h2>
              <p className="text-xs text-slate-400 mb-4">
                Register a user account with role DRIVER (or promote a user to DRIVER in User Approvals), then link their CDL &amp; pay rate below.
              </p>
              <div className="grid grid-cols-3 gap-3 text-sm">
                <select required value={newDriver.userId}
                  onChange={(e) => setNewDriver({ ...newDriver, userId: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg">
                  <option value="">Select Approved Driver User *</option>
                  {eligibleDriverUsers.map((u) => (
                    <option key={u.id} value={u.id}>{u.fullName} ({u.email})</option>
                  ))}
                </select>
                <input required placeholder="Employee Code (e.g. DRV-001)" value={newDriver.employeeCode}
                  onChange={(e) => setNewDriver({ ...newDriver, employeeCode: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="License Number" value={newDriver.licenseNumber}
                  onChange={(e) => setNewDriver({ ...newDriver, licenseNumber: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="License State (e.g. UP)" value={newDriver.licenseState}
                  onChange={(e) => setNewDriver({ ...newDriver, licenseState: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <select value={newDriver.payStructure}
                  onChange={(e) => setNewDriver({ ...newDriver, payStructure: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg">
                  <option value="PER_KM">Per Km</option>
                  <option value="PER_MILE">Per Mile</option>
                  <option value="PERCENTAGE_OF_LOAD">Percentage of Load</option>
                  <option value="FLAT_PER_TRIP">Flat Per Trip</option>
                </select>
                <input required type="number" step="0.01" placeholder="Pay Rate ($)" value={newDriver.payRate}
                  onChange={(e) => setNewDriver({ ...newDriver, payRate: Number(e.target.value) })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
              </div>
              <button type="submit" className="mt-4 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-lg text-sm">
                Activate Driver Profile
              </button>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold mb-3">Active Drivers ({drivers.length})</h3>
              <div className="space-y-2 text-sm">
                {drivers.map((d) => (
                  <div key={d.id} className="flex justify-between p-3 bg-slate-800/60 rounded-lg">
                    <span>
                      <strong className="text-emerald-400">{d.employeeCode}</strong> - {d.user?.fullName} ({d.user?.email}) | License: {d.licenseNumber}
                    </span>
                    <span className="text-xs text-slate-300">{d.payStructure} @ ${Number(d.payRate).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Add Truck Form */}
            <form onSubmit={handleCreateTruck} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h2 className="text-base font-semibold mb-4">Add Fleet Truck</h2>
              <div className="grid grid-cols-3 gap-3 text-sm">
                <input required placeholder="Unit # (e.g. TRK-101)" value={newTruck.unitNumber}
                  onChange={(e) => setNewTruck({ ...newTruck, unitNumber: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="VIN" value={newTruck.vin}
                  onChange={(e) => setNewTruck({ ...newTruck, vin: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="License Plate" value={newTruck.licensePlate}
                  onChange={(e) => setNewTruck({ ...newTruck, licensePlate: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Make (e.g. Volvo)" value={newTruck.make}
                  onChange={(e) => setNewTruck({ ...newTruck, make: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Model (e.g. VNL 860)" value={newTruck.model}
                  onChange={(e) => setNewTruck({ ...newTruck, model: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required type="number" placeholder="Year" value={newTruck.year}
                  onChange={(e) => setNewTruck({ ...newTruck, year: Number(e.target.value) })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
              </div>
              <button type="submit" className="mt-4 px-4 py-2 bg-amber-500 text-slate-950 font-semibold rounded-lg text-sm">
                Register Truck
              </button>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold mb-3">Registered Trucks ({trucks.length})</h3>
              <div className="space-y-2 text-sm">
                {trucks.map((t) => (
                  <div key={t.id} className="flex justify-between p-3 bg-slate-800/60 rounded-lg">
                    <span><strong className="text-amber-400">{t.unitNumber}</strong> - {t.year} {t.make} {t.model} ({t.licensePlate})</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">{t.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CUSTOMERS */}
        {activeTab === 'customers' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateCustomer} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h2 className="text-base font-semibold mb-4">Add Shipper / Customer</h2>
              <div className="grid grid-cols-3 gap-3 text-sm">
                <input required placeholder="Company Name" value={newCustomer.companyName}
                  onChange={(e) => setNewCustomer({ ...newCustomer, companyName: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required type="email" placeholder="Billing Email" value={newCustomer.billingEmail}
                  onChange={(e) => setNewCustomer({ ...newCustomer, billingEmail: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Street Address" value={newCustomer.billingAddress}
                  onChange={(e) => setNewCustomer({ ...newCustomer, billingAddress: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="City" value={newCustomer.city}
                  onChange={(e) => setNewCustomer({ ...newCustomer, city: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="State" value={newCustomer.state}
                  onChange={(e) => setNewCustomer({ ...newCustomer, state: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
                <input required placeholder="Postal Code" value={newCustomer.postalCode}
                  onChange={(e) => setNewCustomer({ ...newCustomer, postalCode: e.target.value })}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg" />
              </div>
              <button type="submit" className="mt-4 px-4 py-2 bg-amber-500 text-slate-950 font-semibold rounded-lg text-sm">
                Save Customer
              </button>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold mb-3">Active Customers ({customers.length})</h3>
              <div className="space-y-2 text-sm">
                {customers.map((c) => (
                  <div key={c.id} className="flex justify-between p-3 bg-slate-800/60 rounded-lg">
                    <span><strong>{c.companyName}</strong> - {c.city}, {c.state}</span>
                    <span className="text-xs text-slate-400">Net {c.paymentTerms} Days | {c.billingEmail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: BILLING & PAYROLL */}
        {activeTab === 'billing' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-400" /> Driver Settlement &amp; Payroll Calculator
            </h2>
            <p className="text-xs text-slate-400">
              Select a driver to calculate gross settlement earnings across delivered loads.
            </p>
            <div className="flex gap-3">
              {drivers.map((d) => (
                <button
                  key={d.id}
                  onClick={() => handlePreviewPayroll(d.id)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs font-medium"
                >
                  Preview: {d.user?.fullName} ({d.employeeCode})
                </button>
              ))}
              {drivers.length === 0 && <p className="text-xs text-slate-500">No drivers registered yet.</p>}
            </div>

            {payrollPreview && (
              <div className="p-4 bg-slate-800 border border-slate-700 rounded-lg text-sm space-y-1">
                <p>Pay Structure: <strong>{payrollPreview.payStructure}</strong> @ ${payrollPreview.payRate}</p>
                <p>Completed Loads: <strong>{payrollPreview.loadsCompleted}</strong> ({payrollPreview.totalDistance} mi/km)</p>
                <p className="text-emerald-400 text-base font-bold">Gross Trip Pay: ${payrollPreview.grossTripPay}</p>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: ADMIN USER APPROVALS */}
        {activeTab === 'users' && user.role === 'SUPER_ADMIN' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-800/70 text-slate-300 text-xs uppercase">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Approval &amp; Role Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-medium">{u.fullName}</td>
                    <td className="p-3 text-slate-400">{u.email}</td>
                    <td className="p-3">{u.role}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-xs ${
                        u.status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'
                      }`}>
                        {u.status}
                      </span>
                    </td>
                    <td className="p-3 flex gap-2">
                      {u.status !== 'ACTIVE' && (
                        <button
                          onClick={() => handleApproveUser(u.id, 'ACTIVE')}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs"
                        >
                          Approve
                        </button>
                      )}
                      {u.role !== 'DRIVER' && u.id !== user.id && (
                        <button
                          onClick={() => handleApproveUser(u.id, 'ACTIVE', 'DRIVER')}
                          className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs"
                        >
                          Make Driver
                        </button>
                      )}
                      {u.status === 'ACTIVE' && u.id !== user.id && (
                        <button
                          onClick={() => handleApproveUser(u.id, 'SUSPENDED')}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs"
                        >
                          Suspend
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* ePOD Signature Modal */}
      {selectedEpod && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-amber-400">
                ePOD Proof - {selectedEpod.loadNumber}
              </h3>
              <button onClick={() => setSelectedEpod(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-sm space-y-1">
              <p><span className="text-slate-400">Recipient:</span> <strong>{selectedEpod.recipientName}</strong></p>
              <p><span className="text-slate-400">Signed At:</span> {new Date(selectedEpod.signedAt).toLocaleString()}</p>
              {selectedEpod.deliveryNotes && (
                <p><span className="text-slate-400">Notes:</span> {selectedEpod.deliveryNotes}</p>
              )}
            </div>
            {selectedEpod.signatureUrl?.startsWith('data:image') && (
              <div className="bg-white rounded-lg p-3">
                <img src={selectedEpod.signatureUrl} alt="Recipient Signature" className="max-h-40 mx-auto" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}



