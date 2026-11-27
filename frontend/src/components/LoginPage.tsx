import { useState } from 'react';
import {
  Ambulance,
  Building2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  UserCheck,
} from 'lucide-react';
import {
  loginWithPassword,
  registerAccount,
  type UserRole,
  type UserSession,
} from '../lib/auth';
import { DEFAULT_HOSPITALS } from '../lib/ambulanceTwin';

interface LoginPageProps {
  onAuthSuccess: (user: UserSession) => void;
}

export default function LoginPage({ onAuthSuccess }: LoginPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<UserRole>('customer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hospitalId, setHospitalId] = useState<string>(DEFAULT_HOSPITALS[0].id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (authMode === 'login') {
        const user = await loginWithPassword(email.trim(), password);
        onAuthSuccess(user);
      } else {
        const selectedHosp = DEFAULT_HOSPITALS.find((h) => h.id === hospitalId);
        const user = await registerAccount({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          hospital_id: role === 'admin' ? (hospitalId === 'all' ? null : hospitalId) : null,
          hospital_name:
            role === 'admin'
              ? selectedHosp?.name || 'Central Hospital Command'
              : null,
        });
        onAuthSuccess(user);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setLoading(true);
    setError('');
    try {
      const user = await loginWithPassword(demoEmail, demoPassword);
      onAuthSuccess(user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Demo login failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen warm-bg flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="card rounded-3xl p-7 sm:p-9">
          {/* Logo & Brand */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="p-3 bg-white dark:bg-slate-800 rounded-2xl shadow-lg shadow-teal-100 dark:shadow-none border border-slate-100 dark:border-white/10 mb-3">
              <img src="/logo.png" alt="Clinivue" className="w-10 h-10 object-contain" />
            </div>
            <h1 className="text-2xl font-extrabold text-slate-800 dark:text-white">Clinivue Emergency & Care</h1>
            <p className="text-xs text-slate-400 dark:text-slate-400 mt-1">
              Sign in as a <span className="font-semibold text-teal-600 dark:text-teal-400">Customer</span> or{' '}
              <span className="font-semibold text-rose-600 dark:text-rose-400">Hospital Admin</span>
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setError('');
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-all ${
                authMode === 'login'
                  ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setError('');
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-all ${
                authMode === 'register'
                  ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {authMode === 'register' && (
              <>
                {/* Role Picker */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Account Role
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setRole('customer')}
                      className={`p-3 rounded-2xl border text-left transition-all ${
                        role === 'customer'
                          ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-400 dark:border-teal-500/50 text-teal-800 dark:text-teal-200'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <UserCheck size={16} className={role === 'customer' ? 'text-teal-600 dark:text-teal-400' : ''} />
                        <span className="text-xs font-bold">Customer</span>
                      </div>
                      <p className="text-[10px] mt-1 opacity-80">AI guide & request ambulance</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRole('admin')}
                      className={`p-3 rounded-2xl border text-left transition-all ${
                        role === 'admin'
                          ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-400 dark:border-rose-500/50 text-rose-800 dark:text-rose-200'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <Ambulance size={16} className={role === 'admin' ? 'text-rose-600 dark:text-rose-400' : ''} />
                        <span className="text-xs font-bold">Hospital Admin</span>
                      </div>
                      <p className="text-[10px] mt-1 opacity-80">Approve, dispatch & filter fraud</p>
                    </button>
                  </div>
                </div>

                {/* Full Name */}
                <div className="relative">
                  <UserIcon size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={role === 'admin' ? 'Dispatcher / Desk Name' : 'Full Name'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                {/* Hospital Assignment for Admin */}
                {role === 'admin' && (
                  <div className="relative">
                    <Building2 size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rose-400" />
                    <select
                      value={hospitalId}
                      onChange={(e) => setHospitalId(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                    >
                      {DEFAULT_HOSPITALS.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                      <option value="all">Central Hospital Command (All Hospitals)</option>
                    </select>
                  </div>
                )}
              </>
            )}

            {/* Email */}
            <div className="relative">
              <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>

            {/* Password */}
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>

            {error && (
              <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 rounded-xl px-3.5 py-2.5 border border-red-200 dark:border-red-500/20">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-sm shadow-sm transition-all disabled:opacity-60"
            >
              {loading
                ? 'Authenticating...'
                : authMode === 'login'
                ? 'Sign In'
                : `Register as ${role === 'admin' ? 'Hospital Admin' : 'Customer'}`}
            </button>
          </form>

          {/* Quick Mock / Demo Credentials */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1">
                <ShieldCheck size={12} className="text-teal-500" />
                <span>Quick Demo Sign-In</span>
              </span>
              <span className="text-[10px] text-slate-400">Open 2 tabs to test live sync</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoLogin('customer@clinivue.local', 'customer123')}
                className="p-2.5 rounded-xl bg-teal-50/80 dark:bg-teal-500/10 hover:bg-teal-100 dark:hover:bg-teal-500/20 border border-teal-200 dark:border-teal-500/30 text-left transition-colors disabled:opacity-60"
              >
                <p className="text-xs font-bold text-teal-800 dark:text-teal-300">Customer Demo</p>
                <p className="text-[10px] text-teal-600 dark:text-teal-400 truncate">customer@clinivue.local</p>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoLogin('hospital@clinivue.local', 'hospital123')}
                className="p-2.5 rounded-xl bg-rose-50/80 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 text-left transition-colors disabled:opacity-60"
              >
                <p className="text-xs font-bold text-rose-800 dark:text-rose-300">Hospital Admin Demo</p>
                <p className="text-[10px] text-rose-600 dark:text-rose-400 truncate">hospital@clinivue.local</p>
              </button>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 mt-4">
          ⚕️ Decision-support only · Not medical advice
        </p>
      </div>
    </div>
  );
}
