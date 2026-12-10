'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('DISPATCHER');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');

    try {
      if (isRegister) {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, fullName, role }),
        });
        setMessage(res.message);
        setIsRegister(false);
      } else {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        sessionStorage.setItem('tms_token', res.token);
        sessionStorage.setItem('tms_user', JSON.stringify(res.user));
        router.push('/dashboard');
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-8 shadow-2xl">
        <div className="mb-6">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            Enterprise Fleet Operations
          </span>
          <h1 className="text-2xl font-bold mt-1">
            {isRegister ? 'Request Portal Access' : 'TMS Command Center'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {isRegister
              ? 'New Dispatcher, Fleet Manager, and Accountant accounts require Super Admin approval.'
              : 'Sign in to manage dispatch, live GPS tracking, ePODs, and billing.'}
          </p>
        </div>

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-950/70 border border-emerald-700 text-emerald-300 text-sm">
            {message}
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/70 border border-red-700 text-red-300 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm focus:outline-none focus:border-amber-500"
                  placeholder="Rakesh Kumar"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Operational Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm focus:outline-none focus:border-amber-500"
                >
                  <option value="DISPATCHER">Dispatcher</option>
                  <option value="FLEET_MANAGER">Fleet Manager</option>
                  <option value="ACCOUNTANT">Accountant</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm focus:outline-none focus:border-amber-500"
              placeholder="ops@company.com"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm focus:outline-none focus:border-amber-500"
              placeholder="********"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm transition"
          >
            {isRegister ? 'Submit Registration' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError('');
              setMessage('');
            }}
            className="text-xs text-slate-400 hover:text-amber-400 transition"
          >
            {isRegister ? 'Already approved? Sign in' : 'Need an account? Register for approval'}
          </button>
        </div>
      </div>
    </div>
  );
}
