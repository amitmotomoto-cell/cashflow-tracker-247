import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Mail } from 'lucide-react';

const LOGO_URL = "https://customer-assets.emergentagent.com/job_cashflow-tracker-247/artifacts/4hdxkv33_hd-logo.png";
const BG_URL = "https://images.unsplash.com/photo-1747467327020-fb3a0225a70f?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200";

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.detail || 'Login failed');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Panel - Brand */}
      <div className="hidden lg:flex lg:w-[45%] relative overflow-hidden">
        <img src={BG_URL} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(233, 30, 99, 0.7))' }} />
        <div className="relative z-10 flex flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Logo" className="h-12 w-12 rounded-sm" />
            <div>
              <h2 className="font-heading font-bold text-xl">Digamber Finance</h2>
              <p className="text-white/60 text-xs tracking-wider uppercase">Branch Management System</p>
            </div>
          </div>
          <div>
            <h1 className="font-heading text-4xl font-bold leading-tight mb-4">Branch Day Book</h1>
            <p className="text-white/70 text-base leading-relaxed max-w-md">
              Monitor branch-wise daily cash book with real-time collections, deposits, payments and closing balance tracking.
            </p>
          </div>
          <p className="text-white/40 text-xs">Secure. Reliable. Auditable.</p>
        </div>
      </div>

      {/* Right Panel - Login Form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <img src={LOGO_URL} alt="Logo" className="h-10 w-10 rounded-sm bg-slate-900 p-0.5" />
            <span className="font-heading font-bold text-lg text-slate-800">Digamber Finance</span>
          </div>

          <div className="mb-8">
            <h2 className="font-heading text-2xl font-bold text-slate-900 mb-1">Welcome back</h2>
            <p className="text-sm text-slate-500">Sign in to your account to continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div data-testid="login-error" className="bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-2.5 rounded-sm">
                {error}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Email</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@digamber.com"
                  data-testid="login-email"
                  className="pl-10 h-11 rounded-sm border-slate-300 focus:border-[#E91E63] focus:ring-[#E91E63]"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  data-testid="login-password"
                  className="pl-10 h-11 rounded-sm border-slate-300 focus:border-[#E91E63] focus:ring-[#E91E63]"
                  required
                />
              </div>
            </div>
            <Button
              type="submit"
              disabled={loading}
              data-testid="login-submit-btn"
              className="w-full h-11 bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm font-medium shadow-md active:scale-[0.98] transition-transform"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-100">
            <p className="text-xs text-slate-400 mb-2">Demo Accounts:</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { label: 'Admin', email: 'admin@digamber.com', pw: 'admin123' },
                { label: 'Head Office', email: 'ho@digamber.com', pw: 'ho123' },
                { label: 'Branch 1', email: 'branch1@digamber.com', pw: 'branch123' },
                { label: 'Auditor', email: 'auditor@digamber.com', pw: 'auditor123' },
              ].map(d => (
                <button
                  key={d.email}
                  type="button"
                  onClick={() => { setEmail(d.email); setPassword(d.pw); }}
                  data-testid={`demo-${d.label.toLowerCase().replace(/\s+/g, '-')}`}
                  className="text-left px-3 py-2 border border-slate-200 rounded-sm hover:bg-slate-50 transition-colors"
                >
                  <span className="font-medium text-slate-700 block">{d.label}</span>
                  <span className="text-slate-400">{d.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
