import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard, BookOpen, Upload, FileText, Users, Settings,
  ChevronLeft, ChevronRight, LogOut, Menu
} from 'lucide-react';

const LOGO_URL = "https://customer-assets.emergentagent.com/job_cashflow-tracker-247/artifacts/ig9pu1ay_hd-logo.png";

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'HO', 'AUDITOR', 'BRANCH_USER'] },
  { path: '/daybooks', label: 'Day Books', icon: BookOpen, roles: ['ADMIN', 'HO', 'AUDITOR', 'BRANCH_USER'] },
  { path: '/import', label: 'Import Excel', icon: Upload, roles: ['ADMIN', 'BRANCH_USER'] },
  { path: '/reports', label: 'Reports', icon: FileText, roles: ['ADMIN', 'HO', 'AUDITOR', 'BRANCH_USER'] },
  { path: '/admin', label: 'Admin Panel', icon: Settings, roles: ['ADMIN'] },
  { path: '/admin/users', label: 'Users', icon: Users, roles: ['ADMIN', 'HO'] },
];

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const filteredNav = navItems.filter(item => item.roles.includes(user?.role));

  const handleLogout = () => { logout(); navigate('/login'); };

  const roleLabel = {
    ADMIN: 'Administrator',
    HO: 'Head Office',
    AUDITOR: 'Auditor',
    BRANCH_USER: 'Branch User'
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-white border-r border-slate-200 transition-all duration-200 ${collapsed ? 'w-16' : 'w-60'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        {/* Logo */}
        <div className={`flex items-center gap-3 px-4 py-4 border-b border-slate-200 ${collapsed ? 'justify-center' : ''}`}>
          <img src={LOGO_URL} alt="Digamber Finance" className={`${collapsed ? 'h-8 w-8' : 'h-9'} rounded-sm object-contain bg-slate-900 p-1`} />
          {!collapsed && <span className="font-heading font-bold text-sm text-slate-800 tracking-tight leading-tight">Digamber<br/><span className="text-[10px] font-medium text-slate-400 uppercase tracking-widest">Finance</span></span>}
        </div>

        {/* Nav */}
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          {filteredNav.map(item => {
            const Icon = item.icon;
            const active = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
            return (
              <Link
                key={item.path}
                to={item.path}
                data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-sm text-sm font-medium transition-colors ${active ? 'bg-pink-50 text-[#E91E63]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'} ${collapsed ? 'justify-center' : ''}`}
              >
                <Icon size={18} strokeWidth={1.5} />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Collapse button */}
        <div className="hidden lg:flex border-t border-slate-200 p-2">
          <button
            onClick={() => setCollapsed(!collapsed)}
            data-testid="sidebar-toggle"
            className="w-full flex items-center justify-center p-2 text-slate-400 hover:text-slate-600 rounded-sm hover:bg-slate-50 transition-colors"
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between px-4 lg:px-6 py-3 bg-white border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-1.5 rounded-sm hover:bg-slate-100" onClick={() => setMobileOpen(true)} data-testid="mobile-menu-btn">
              <Menu size={20} />
            </button>
            <div>
              <h1 className="font-heading font-semibold text-base text-slate-800">Branch Day Book</h1>
              <p className="text-xs text-slate-400">{roleLabel[user?.role] || user?.role}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-slate-700">{user?.name}</p>
              <p className="text-xs text-slate-400">{user?.email}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              data-testid="logout-btn"
              className="text-slate-500 hover:text-rose-600 hover:bg-rose-50"
            >
              <LogOut size={16} />
            </Button>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
