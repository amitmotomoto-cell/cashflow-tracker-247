import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import {
  Wallet, ArrowDownCircle, ArrowUpCircle, Banknote,
  AlertTriangle, XCircle, CheckCircle, Eye
} from 'lucide-react';

function StatusBadge({ status }) {
  if (status === 'GREEN') return <span data-testid="status-green" className="status-green inline-flex items-center gap-1"><CheckCircle size={12} /> Green</span>;
  if (status === 'AMBER') return <span data-testid="status-amber" className="status-amber inline-flex items-center gap-1"><AlertTriangle size={12} /> Amber</span>;
  return <span data-testid="status-red" className="status-red inline-flex items-center gap-1"><XCircle size={12} /> Red</span>;
}

function fmt(n) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n || 0);
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [summary, setSummary] = useState({});
  const [rows, setRows] = useState([]);
  const [offices, setOffices] = useState([]);
  const [filters, setFilters] = useState({ office_id: '', date_from: '', date_to: '', status: '' });

  const load = useCallback(async () => {
    const params = {};
    if (filters.office_id) params.office_id = filters.office_id;
    if (filters.date_from) params.date_from = filters.date_from;
    if (filters.date_to) params.date_to = filters.date_to;
    if (filters.status) params.status = filters.status;
    const [sumRes, conRes] = await Promise.all([
      api.get('/dashboard/summary', { params }),
      api.get('/dashboard/consolidated', { params })
    ]);
    setSummary(sumRes.data);
    setRows(conRes.data);
  }, [filters]);

  useEffect(() => {
    api.get('/offices').then(r => setOffices(r.data)).catch(() => {});
    load();
  }, [load]);

  const tiles = [
    { label: 'Opening Balance', value: summary.total_opening, icon: Wallet, color: 'border-l-slate-400' },
    { label: 'Collections', value: summary.total_collections, icon: ArrowDownCircle, color: 'border-l-emerald-500' },
    { label: 'Deposits', value: summary.total_deposits, icon: ArrowUpCircle, color: 'border-l-blue-500' },
    { label: 'Payments / Withdrawals', value: summary.total_outflows, icon: Banknote, color: 'border-l-amber-500' },
    { label: 'Closing Balance', value: summary.total_closing, icon: Wallet, color: 'border-l-[#E91E63]' },
    { label: 'Issues (Amber/Red)', value: `${summary.amber_count || 0} / ${summary.red_count || 0}`, icon: AlertTriangle, color: 'border-l-rose-500', isText: true },
  ];

  return (
    <div data-testid="dashboard-page" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-heading text-2xl font-bold text-slate-900">Dashboard</h1>
        <div className="flex flex-wrap items-center gap-2">
          {user?.role !== 'BRANCH_USER' && (
            <Select value={filters.office_id} onValueChange={v => setFilters(f => ({ ...f, office_id: v === 'all' ? '' : v }))}>
              <SelectTrigger className="w-44 h-9 text-sm rounded-sm" data-testid="filter-office">
                <SelectValue placeholder="All Branches" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Branches</SelectItem>
                {offices.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Input type="date" value={filters.date_from} onChange={e => setFilters(f => ({ ...f, date_from: e.target.value }))} className="h-9 w-36 text-sm rounded-sm" data-testid="filter-date-from" />
          <Input type="date" value={filters.date_to} onChange={e => setFilters(f => ({ ...f, date_to: e.target.value }))} className="h-9 w-36 text-sm rounded-sm" data-testid="filter-date-to" />
          <Select value={filters.status} onValueChange={v => setFilters(f => ({ ...f, status: v === 'all' ? '' : v }))}>
            <SelectTrigger className="w-32 h-9 text-sm rounded-sm" data-testid="filter-status">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="GREEN">Green</SelectItem>
              <SelectItem value="AMBER">Amber</SelectItem>
              <SelectItem value="RED">Red</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Summary Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 animate-stagger">
        {tiles.map((tile, i) => {
          const Icon = tile.icon;
          return (
            <Card key={i} className={`border-l-4 ${tile.color} shadow-sm hover:shadow-md transition-shadow`} data-testid={`tile-${tile.label.toLowerCase().replace(/[\s\/]+/g, '-')}`}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{tile.label}</span>
                  <Icon size={16} className="text-slate-400" />
                </div>
                <p className={`font-mono-num text-xl font-bold ${tile.color.includes('E91E63') ? 'text-[#E91E63]' : 'text-slate-800'}`}>
                  {tile.isText ? tile.value : `Rs. ${fmt(tile.value)}`}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Consolidated Table */}
      <div className="border rounded-sm overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="consolidated-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Branch</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Opening</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Collections</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Deposits</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Payments</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Sys. Closing</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">User Closing</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Diff</th>
                <th className="text-center py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-center py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={11} className="text-center py-12 text-slate-400">No day books found</td></tr>
              )}
              {rows.map((r, i) => (
                <tr key={r.id} className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${i % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                  <td className="py-3 px-4 text-slate-700 font-medium">{r.office_name}</td>
                  <td className="py-3 px-4 text-slate-600">{r.date}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-slate-700">{fmt(r.opening_balance)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-700">{fmt(r.system_collections)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-blue-700">{fmt(r.system_deposits)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-700">{fmt(r.system_outflows)}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-800">{fmt(r.system_closing)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-slate-600">{fmt(r.user_closing)}</td>
                  <td className={`py-3 px-4 text-right font-mono-num ${r.diff_amount !== 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>{fmt(r.diff_amount)}</td>
                  <td className="py-3 px-4 text-center"><StatusBadge status={r.status} /></td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => navigate(`/daybooks/${r.id}`)}
                      data-testid={`view-daybook-${i}`}
                      className="inline-flex items-center p-1.5 text-[#E91E63] hover:bg-pink-50 rounded-sm transition-colors"
                    >
                      <Eye size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
