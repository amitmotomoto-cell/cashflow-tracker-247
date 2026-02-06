import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Plus, Eye, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';

function StatusBadge({ status }) {
  if (status === 'GREEN') return <span className="status-green inline-flex items-center gap-1"><CheckCircle size={12} /> Green</span>;
  if (status === 'AMBER') return <span className="status-amber inline-flex items-center gap-1"><AlertTriangle size={12} /> Amber</span>;
  return <span className="status-red inline-flex items-center gap-1"><XCircle size={12} /> Red</span>;
}

function fmt(n) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n || 0);
}

export default function DayBookListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [daybooks, setDaybooks] = useState([]);
  const [offices, setOffices] = useState([]);
  const [filters, setFilters] = useState({ office_id: '', date_from: '', date_to: '', status: '' });
  const [showCreate, setShowCreate] = useState(false);
  const [newDb, setNewDb] = useState({ office_id: '', date: new Date().toISOString().split('T')[0], opening_balance: 0 });

  const load = useCallback(async () => {
    const params = {};
    if (filters.office_id) params.office_id = filters.office_id;
    if (filters.date_from) params.date_from = filters.date_from;
    if (filters.date_to) params.date_to = filters.date_to;
    if (filters.status) params.status = filters.status;
    const res = await api.get('/daybooks', { params });
    setDaybooks(res.data);
  }, [filters]);

  useEffect(() => {
    api.get('/offices').then(r => setOffices(r.data)).catch(() => {});
    load();
  }, [load]);

  const handleCreate = async () => {
    const officeId = user?.role === 'BRANCH_USER' ? user.office_id : newDb.office_id;
    if (!officeId) return;
    try {
      const res = await api.post('/daybooks', { office_id: officeId, date: newDb.date, opening_balance: Number(newDb.opening_balance) || 0 });
      setShowCreate(false);
      navigate(`/daybooks/${res.data.id}`);
    } catch (err) {
      alert(err.response?.data?.detail || 'Error creating day book');
    }
  };

  const canCreate = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';

  return (
    <div data-testid="daybook-list-page" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-heading text-2xl font-bold text-slate-900">Day Books</h1>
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
          {canCreate && (
            <Button onClick={() => setShowCreate(true)} data-testid="create-daybook-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm h-9">
              <Plus size={16} className="mr-1" /> New Day Book
            </Button>
          )}
        </div>
      </div>

      <div className="border rounded-sm overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="daybook-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Branch</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Opening</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Collections</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Deposits</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Payments</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Closing</th>
                <th className="text-center py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-center py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Locked</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {daybooks.length === 0 && (
                <tr><td colSpan={10} className="text-center py-12 text-slate-400">No day books found. Create one to get started.</td></tr>
              )}
              {daybooks.map((d, i) => (
                <tr key={d.id} className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${i % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                  <td className="py-3 px-4 font-medium text-slate-700">{d.office_name || d.office_code}</td>
                  <td className="py-3 px-4 text-slate-600">{d.date}</td>
                  <td className="py-3 px-4 text-right font-mono-num">{fmt(d.opening_balance)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-700">{fmt(d.system_collections)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-blue-700">{fmt(d.system_deposits)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-700">{fmt(d.system_outflows)}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold">{fmt(d.system_closing)}</td>
                  <td className="py-3 px-4 text-center"><StatusBadge status={d.status} /></td>
                  <td className="py-3 px-4 text-center">{d.locked ? <span className="text-xs text-slate-400">Locked</span> : <span className="text-xs text-emerald-500">Open</span>}</td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => navigate(`/daybooks/${d.id}`)}
                      data-testid={`view-db-${i}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-[#E91E63] hover:bg-pink-50 rounded-sm transition-colors"
                    >
                      <Eye size={15} /> View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Create New Day Book</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {user?.role !== 'BRANCH_USER' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-500 uppercase">Branch</Label>
                <Select value={newDb.office_id} onValueChange={v => setNewDb(d => ({ ...d, office_id: v }))}>
                  <SelectTrigger className="rounded-sm" data-testid="create-db-office">
                    <SelectValue placeholder="Select branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {offices.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Date</Label>
              <Input type="date" value={newDb.date} onChange={e => setNewDb(d => ({ ...d, date: e.target.value }))} className="rounded-sm" data-testid="create-db-date" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Opening Balance (Rs.)</Label>
              <Input type="number" value={newDb.opening_balance} onChange={e => setNewDb(d => ({ ...d, opening_balance: e.target.value }))} className="rounded-sm font-mono-num" data-testid="create-db-opening" placeholder="Auto-detected from previous day" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleCreate} data-testid="create-db-submit" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
