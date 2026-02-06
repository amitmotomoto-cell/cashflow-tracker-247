import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Mail, Eye, EyeOff } from 'lucide-react';

const LOGO_URL = "https://customer-assets.emergentagent.com/job_cashflow-tracker-247/artifacts/ig9pu1ay_hd-logo.png";

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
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
    <div className="min-h-screen flex relative overflow-hidden" style={{ background: 'linear-gradient(135deg, #0F172A 0%, #1a1040 40%, #0F172A 100%)' }}>
      {/* Background decorative elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* Subtle wave curves */}
        <svg className="absolute top-0 right-0 w-full h-full opacity-[0.06]" viewBox="0 0 1440 900" fill="none">
          <path d="M-100 600 Q 300 400 600 500 T 1200 400 T 1800 500" stroke="#E91E63" strokeWidth="2" fill="none" />
          <path d="M-100 650 Q 350 450 650 550 T 1250 450 T 1850 550" stroke="#E91E63" strokeWidth="1.5" fill="none" />
          <path d="M-100 700 Q 400 500 700 600 T 1300 500 T 1900 600" stroke="#E91E63" strokeWidth="1" fill="none" />
        </svg>
        {/* Dot pattern */}
        <div className="absolute top-0 right-0 w-1/3 h-full opacity-[0.04]" style={{
          backgroundImage: 'radial-gradient(circle, #E91E63 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />
        {/* Gradient orb */}
        <div className="absolute -top-40 -right-40 w-96 h-96 rounded-full opacity-[0.08]" style={{ background: 'radial-gradient(circle, #E91E63, transparent 70%)' }} />
        <div className="absolute -bottom-20 -left-20 w-72 h-72 rounded-full opacity-[0.05]" style={{ background: 'radial-gradient(circle, #E91E63, transparent 70%)' }} />
      </div>

      {/* Left Panel - Branding */}
      <div className="hidden lg:flex lg:w-[55%] relative z-10 flex-col justify-between p-12 xl:p-16">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <img src={LOGO_URL} alt="Digamber Finance" className="h-12 w-auto" />
        </div>

        {/* Hero text */}
        <div className="max-w-lg">
          <h1 className="font-heading text-5xl xl:text-6xl font-bold leading-[1.1] text-white mb-6">
            Branch<br />
            <span style={{ color: '#E91E63' }}>Day Book</span>
          </h1>
          <p className="text-slate-400 text-base leading-relaxed max-w-md">
            Monitor branch-wise daily cash book with real-time collections, deposits, payments and closing balance tracking.
          </p>
        </div>

        {/* Footer */}
        <div>
          <p className="text-slate-600 text-xs uppercase tracking-widest">Powered by</p>
          <p className="text-slate-500 text-sm font-medium mt-1">Digamber Finance</p>
        </div>
      </div>

      {/* Right Panel - Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8 relative z-10">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <img src={LOGO_URL} alt="Digamber Finance" className="h-10 w-auto" />
          </div>

          {/* Card */}
          <div className="bg-white rounded-lg shadow-2xl shadow-black/20 p-8 sm:p-10">
            {error && (
              <div data-testid="login-error" className="bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-2.5 rounded-sm mb-6">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-sm font-medium text-slate-700">
                  Username<span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@digamber.com"
                    data-testid="login-email"
                    className="h-12 rounded-sm border-slate-300 focus:border-[#E91E63] focus:ring-[#E91E63] text-base"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-sm font-medium text-slate-700">
                  Password<span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    data-testid="login-password"
                    className="h-12 rounded-sm border-slate-300 focus:border-[#E91E63] focus:ring-[#E91E63] pr-10 text-base"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    data-testid="toggle-password"
                  >
                    {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                data-testid="login-submit-btn"
                className="w-full h-12 text-base font-semibold rounded-sm shadow-lg active:scale-[0.98] transition-transform"
                style={{ background: '#0F172A', color: '#fff' }}
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>

            {/* Demo Accounts */}
            <div className="mt-8 pt-6 border-t border-slate-100">
              <p className="text-xs text-slate-400 mb-3 font-medium">Quick Login:</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Admin', email: 'admin@digamber.com', pw: 'admin123' },
                  { label: 'Head Office', email: 'ho@digamber.com', pw: 'ho123' },
                  { label: 'Branch User', email: 'branch1@digamber.com', pw: 'branch123' },
                  { label: 'Auditor', email: 'auditor@digamber.com', pw: 'auditor123' },
                ].map(d => (
                  <button
                    key={d.email}
                    type="button"
                    onClick={() => { setEmail(d.email); setPassword(d.pw); }}
                    data-testid={`demo-${d.label.toLowerCase().replace(/\s+/g, '-')}`}
                    className="text-left px-3 py-2 border border-slate-200 rounded-sm hover:bg-slate-50 hover:border-slate-300 transition-colors text-xs"
                  >
                    <span className="font-semibold text-slate-700 block">{d.label}</span>
                    <span className="text-slate-400 truncate block">{d.email}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
