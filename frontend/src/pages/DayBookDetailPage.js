import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  ArrowLeft, Plus, Edit2, Trash2, CheckCircle, Lock, ShieldCheck,
  ChevronDown, ChevronRight, FileText, Download, AlertTriangle, XCircle
} from 'lucide-react';

function fmt(n) { return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n || 0); }
function StatusBadge({ status }) {
  if (status === 'GREEN') return <span className="status-green inline-flex items-center gap-1"><CheckCircle size={12} /> Green</span>;
  if (status === 'AMBER') return <span className="status-amber inline-flex items-center gap-1"><AlertTriangle size={12} /> Amber</span>;
  return <span className="status-red inline-flex items-center gap-1"><XCircle size={12} /> Red</span>;
}

// ============ EMI COLLECTION TAB ============
function EMICollectionsTab({ daybook, onRefresh }) {
  const { user } = useAuth();
  const [lines, setLines] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [form, setForm] = useState({ sr_no: 0, date: daybook?.date || '', day: '', ro_name: '', center_no: '', center_name: '', loan_id: '', client_name: '', receipt_no: '', expected_amount: 0, actual_amount: 0 });

  const canWrite = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';
  const load = useCallback(async () => {
    const res = await api.get(`/daybooks/${daybook.id}/collections/emi`);
    setLines(res.data);
  }, [daybook?.id]);
  useEffect(() => { if (daybook?.id) load(); }, [load, daybook?.id]);

  const handleSave = async () => {
    const payload = { ...form, sr_no: Number(form.sr_no), expected_amount: Number(form.expected_amount), actual_amount: Number(form.actual_amount) };
    if (editing) await api.put(`/collections/emi/${editing}`, payload);
    else await api.post(`/daybooks/${daybook.id}/collections/emi`, payload);
    setShowForm(false); setEditing(null); load(); onRefresh();
  };
  const handleDelete = async (id) => { if (window.confirm('Delete this record?')) { await api.delete(`/collections/emi/${id}`); load(); onRefresh(); } };
  const handleVerify = async (id) => { await api.post(`/collections/emi/${id}/verify`); load(); };
  const handleVerifyAll = async () => { await api.post(`/daybooks/${daybook.id}/collections/emi/verify-all`); load(); };
  const openEdit = (line) => { setForm(line); setEditing(line.id); setShowForm(true); };
  const openNew = () => { setForm({ sr_no: lines.length + 1, date: daybook?.date || '', day: '', ro_name: '', center_no: '', center_name: '', loan_id: '', client_name: '', receipt_no: '', expected_amount: 0, actual_amount: 0 }); setEditing(null); setShowForm(true); };

  // Group by RO Name for expandable view
  const grouped = lines.reduce((acc, l) => { const key = l.ro_name || 'Unassigned'; if (!acc[key]) acc[key] = []; acc[key].push(l); return acc; }, {});
  const totalExpected = lines.reduce((s, l) => s + (l.expected_amount || 0), 0);
  const totalActual = lines.reduce((s, l) => s + (l.actual_amount || 0), 0);

  return (
    <div data-testid="emi-collections-tab" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading font-semibold text-lg text-slate-800">EMI Collections</h3>
          <p className="text-xs text-slate-500 mt-0.5">Expected: Rs. <span className="font-mono-num">{fmt(totalExpected)}</span> | Actual: Rs. <span className="font-mono-num text-emerald-700 font-semibold">{fmt(totalActual)}</span></p>
        </div>
        <div className="flex gap-2">
          {canWrite && lines.some(l => l.status === 'DRAFT') && (
            <Button variant="outline" size="sm" onClick={handleVerifyAll} data-testid="verify-all-emi-btn" className="text-emerald-700 border-emerald-200 hover:bg-emerald-50 rounded-sm">
              <ShieldCheck size={14} className="mr-1" /> Verify All
            </Button>
          )}
          {canWrite && !daybook?.locked && (
            <Button size="sm" onClick={openNew} data-testid="add-emi-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">
              <Plus size={14} className="mr-1" /> Add
            </Button>
          )}
        </div>
      </div>

      {Object.entries(grouped).map(([roName, items]) => (
        <div key={roName} className="border rounded-sm overflow-hidden">
          <button
            onClick={() => setExpanded(e => ({ ...e, [roName]: !e[roName] }))}
            data-testid={`expand-ro-${roName}`}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              {expanded[roName] ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
              <span className="font-medium text-sm text-slate-700">{roName}</span>
              <Badge variant="secondary" className="text-xs">{items.length} records</Badge>
            </div>
            <span className="font-mono-num text-sm font-semibold text-emerald-700">Rs. {fmt(items.reduce((s, l) => s + (l.actual_amount || 0), 0))}</span>
          </button>
          {expanded[roName] && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50/50 border-t border-b">
                  <th className="py-2 px-3 text-left text-xs text-slate-500">Sr</th>
                  <th className="py-2 px-3 text-left text-xs text-slate-500">Center</th>
                  <th className="py-2 px-3 text-left text-xs text-slate-500">Loan ID</th>
                  <th className="py-2 px-3 text-left text-xs text-slate-500">Client</th>
                  <th className="py-2 px-3 text-left text-xs text-slate-500">Receipt</th>
                  <th className="py-2 px-3 text-right text-xs text-slate-500">Expected</th>
                  <th className="py-2 px-3 text-right text-xs text-slate-500">Actual</th>
                  <th className="py-2 px-3 text-center text-xs text-slate-500">Status</th>
                  {canWrite && <th className="py-2 px-3 text-center text-xs text-slate-500">Actions</th>}
                </tr></thead>
                <tbody>
                  {items.map(l => (
                    <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-2 px-3 text-slate-600">{l.sr_no}</td>
                      <td className="py-2 px-3 text-slate-600">{l.center_no} - {l.center_name}</td>
                      <td className="py-2 px-3 text-slate-600 font-mono-num">{l.loan_id}</td>
                      <td className="py-2 px-3 text-slate-700 font-medium">{l.client_name}</td>
                      <td className="py-2 px-3 text-slate-600 font-mono-num">{l.receipt_no}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-slate-600">{fmt(l.expected_amount)}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold text-emerald-700">{fmt(l.actual_amount)}</td>
                      <td className="py-2 px-3 text-center">
                        {l.status === 'VERIFIED' ? <span className="text-xs text-emerald-600 flex items-center justify-center gap-1"><Lock size={12} /> Verified</span> : <span className="text-xs text-amber-600">Draft</span>}
                      </td>
                      {canWrite && (
                        <td className="py-2 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {l.status !== 'VERIFIED' && (
                              <>
                                <Button variant="ghost" size="sm" onClick={() => openEdit(l)} data-testid={`edit-emi-${l.id}`} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                                <Button variant="ghost" size="sm" onClick={() => handleDelete(l.id)} data-testid={`delete-emi-${l.id}`} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>
                                <Button variant="ghost" size="sm" onClick={() => handleVerify(l.id)} data-testid={`verify-emi-${l.id}`} className="h-7 w-7 p-0 text-slate-500 hover:text-emerald-600"><CheckCircle size={13} /></Button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {lines.length === 0 && <p className="text-center py-8 text-slate-400 text-sm">No EMI collections yet</p>}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} EMI Collection</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            {[
              { key: 'sr_no', label: 'Sr. No.', type: 'number' },
              { key: 'date', label: 'Date', type: 'date' },
              { key: 'day', label: 'Day' },
              { key: 'ro_name', label: 'R.O. Name' },
              { key: 'center_no', label: 'Center No.' },
              { key: 'center_name', label: "Center's Name" },
              { key: 'loan_id', label: 'Loan ID' },
              { key: 'client_name', label: 'Client Name' },
              { key: 'receipt_no', label: 'Receipt No.' },
              { key: 'expected_amount', label: 'Expected (Rs.)', type: 'number' },
              { key: 'actual_amount', label: 'Actual Collected (Rs.)', type: 'number' },
            ].map(f => (
              <div key={f.key} className="space-y-1">
                <Label className="text-xs font-semibold text-slate-500 uppercase">{f.label}</Label>
                <Input type={f.type || 'text'} value={form[f.key] ?? ''} onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))} className="rounded-sm h-9" data-testid={`emi-field-${f.key}`} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-emi-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============ OTHER COLLECTION TAB ============
function OtherCollectionsTab({ daybook, onRefresh }) {
  const { user } = useAuth();
  const [lines, setLines] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ sr_no: 0, date: '', day: '', form: '', receipt_no: '', amount: 0 });
  const canWrite = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';

  const load = useCallback(async () => { const res = await api.get(`/daybooks/${daybook.id}/collections/other`); setLines(res.data); }, [daybook?.id]);
  useEffect(() => { if (daybook?.id) load(); }, [load, daybook?.id]);

  const handleSave = async () => {
    const payload = { ...form, sr_no: Number(form.sr_no), amount: Number(form.amount) };
    if (editing) await api.put(`/collections/other/${editing}`, payload);
    else await api.post(`/daybooks/${daybook.id}/collections/other`, payload);
    setShowForm(false); setEditing(null); load(); onRefresh();
  };
  const handleDelete = async (id) => { if (window.confirm('Delete?')) { await api.delete(`/collections/other/${id}`); load(); onRefresh(); } };
  const handleVerify = async (id) => { await api.post(`/collections/other/${id}/verify`); load(); };
  const handleVerifyAll = async () => { await api.post(`/daybooks/${daybook.id}/collections/other/verify-all`); load(); };
  const total = lines.reduce((s, l) => s + (l.amount || 0), 0);

  return (
    <div data-testid="other-collections-tab" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading font-semibold text-lg text-slate-800">Other Collections</h3>
          <p className="text-xs text-slate-500">Total: Rs. <span className="font-mono-num text-emerald-700 font-semibold">{fmt(total)}</span></p>
        </div>
        <div className="flex gap-2">
          {canWrite && lines.some(l => l.status === 'DRAFT') && (
            <Button variant="outline" size="sm" onClick={handleVerifyAll} data-testid="verify-all-other-btn" className="text-emerald-700 border-emerald-200 hover:bg-emerald-50 rounded-sm"><ShieldCheck size={14} className="mr-1" /> Verify All</Button>
          )}
          {canWrite && !daybook?.locked && (
            <Button size="sm" onClick={() => { setForm({ sr_no: lines.length + 1, date: daybook?.date || '', day: '', form: '', receipt_no: '', amount: 0 }); setEditing(null); setShowForm(true); }} data-testid="add-other-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm"><Plus size={14} className="mr-1" /> Add</Button>
          )}
        </div>
      </div>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Sr</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Date</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Form</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Receipt No</th>
            <th className="py-2.5 px-4 text-right text-xs text-slate-500 uppercase">Amount</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Status</th>
            {canWrite && <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Actions</th>}
          </tr></thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4">{l.sr_no}</td>
                <td className="py-2.5 px-4">{l.date}</td>
                <td className="py-2.5 px-4 font-medium">{l.form}</td>
                <td className="py-2.5 px-4 font-mono-num">{l.receipt_no}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-emerald-700">{fmt(l.amount)}</td>
                <td className="py-2.5 px-4 text-center">{l.status === 'VERIFIED' ? <span className="text-xs text-emerald-600"><Lock size={12} className="inline mr-1" />Verified</span> : <span className="text-xs text-amber-600">Draft</span>}</td>
                {canWrite && <td className="py-2.5 px-4 text-center">
                  {l.status !== 'VERIFIED' && <div className="flex justify-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setForm(l); setEditing(l.id); setShowForm(true); }} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(l.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleVerify(l.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-emerald-600"><CheckCircle size={13} /></Button>
                  </div>}
                </td>}
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-slate-400">No records</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} Other Collection</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            {[{ key: 'sr_no', label: 'Sr.No.', type: 'number' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'day', label: 'Day' }, { key: 'form', label: 'Form' }, { key: 'receipt_no', label: 'Receipt No.' }, { key: 'amount', label: 'Amount (Rs.)', type: 'number' }].map(f => (
              <div key={f.key} className="space-y-1">
                <Label className="text-xs font-semibold text-slate-500 uppercase">{f.label}</Label>
                <Input type={f.type || 'text'} value={form[f.key] ?? ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} className="rounded-sm h-9" data-testid={`other-field-${f.key}`} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-other-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============ DEPOSITS TAB ============
function DepositsTab({ daybook, onRefresh }) {
  const { user } = useAuth();
  const [lines, setLines] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ deposit_to: '', deposit_with: '', amount: 0, reference_no: '', remarks: '' });
  const canWrite = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';

  const load = useCallback(async () => { const res = await api.get(`/daybooks/${daybook.id}/deposits`); setLines(res.data); }, [daybook?.id]);
  useEffect(() => { if (daybook?.id) load(); }, [load, daybook?.id]);

  const handleSave = async () => {
    const payload = { ...form, amount: Number(form.amount) };
    if (editing) await api.put(`/deposits/${editing}`, payload);
    else await api.post(`/daybooks/${daybook.id}/deposits`, payload);
    setShowForm(false); setEditing(null); load(); onRefresh();
  };
  const handleDelete = async (id) => { if (window.confirm('Delete?')) { await api.delete(`/deposits/${id}`); load(); onRefresh(); } };
  const total = lines.reduce((s, l) => s + (l.amount || 0), 0);

  return (
    <div data-testid="deposits-tab" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading font-semibold text-lg text-slate-800">Deposits</h3>
          <p className="text-xs text-slate-500">Total: Rs. <span className="font-mono-num text-blue-700 font-semibold">{fmt(total)}</span></p>
        </div>
        {canWrite && !daybook?.locked && (
          <Button size="sm" onClick={() => { setForm({ deposit_to: '', deposit_with: '', amount: 0, reference_no: '', remarks: '' }); setEditing(null); setShowForm(true); }} data-testid="add-deposit-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm"><Plus size={14} className="mr-1" /> Add</Button>
        )}
      </div>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Deposit To</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Deposit With</th>
            <th className="py-2.5 px-4 text-right text-xs text-slate-500 uppercase">Amount</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Reference</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Remarks</th>
            {canWrite && <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Actions</th>}
          </tr></thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4 font-medium">{l.deposit_to}</td>
                <td className="py-2.5 px-4">{l.deposit_with}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-blue-700">{fmt(l.amount)}</td>
                <td className="py-2.5 px-4 font-mono-num text-slate-600">{l.reference_no}</td>
                <td className="py-2.5 px-4 text-slate-500">{l.remarks}</td>
                {canWrite && <td className="py-2.5 px-4 text-center">
                  <div className="flex justify-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setForm(l); setEditing(l.id); setShowForm(true); }} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(l.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>
                  </div>
                </td>}
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-slate-400">No deposits</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} Deposit</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            {[{ key: 'deposit_to', label: 'Deposit To' }, { key: 'deposit_with', label: 'Deposit With' }, { key: 'amount', label: 'Amount (Rs.)', type: 'number' }, { key: 'reference_no', label: 'Reference No.' }, { key: 'remarks', label: 'Remarks', span: true }].map(f => (
              <div key={f.key} className={`space-y-1 ${f.span ? 'col-span-2' : ''}`}>
                <Label className="text-xs font-semibold text-slate-500 uppercase">{f.label}</Label>
                <Input type={f.type || 'text'} value={form[f.key] ?? ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} className="rounded-sm h-9" data-testid={`deposit-field-${f.key}`} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-deposit-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============ OUTFLOWS TAB ============
function OutflowsTab({ daybook, onRefresh }) {
  const { user } = useAuth();
  const [lines, setLines] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ type: 'PAYMENT', voucher_no: '', payee: '', purpose_head: '', amount: 0, mode: 'Cash', remarks: '' });
  const canWrite = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';

  const load = useCallback(async () => { const res = await api.get(`/daybooks/${daybook.id}/outflows`); setLines(res.data); }, [daybook?.id]);
  useEffect(() => { if (daybook?.id) load(); }, [load, daybook?.id]);

  const handleSave = async () => {
    const payload = { ...form, amount: Number(form.amount) };
    if (editing) await api.put(`/outflows/${editing}`, payload);
    else await api.post(`/daybooks/${daybook.id}/outflows`, payload);
    setShowForm(false); setEditing(null); load(); onRefresh();
  };
  const handleDelete = async (id) => { if (window.confirm('Delete?')) { await api.delete(`/outflows/${id}`); load(); onRefresh(); } };
  const handleVerify = async (id) => { await api.post(`/outflows/${id}/verify`); load(); };
  const total = lines.reduce((s, l) => s + (l.amount || 0), 0);

  return (
    <div data-testid="outflows-tab" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading font-semibold text-lg text-slate-800">Payments / Withdrawals</h3>
          <p className="text-xs text-slate-500">Total: Rs. <span className="font-mono-num text-amber-700 font-semibold">{fmt(total)}</span></p>
        </div>
        {canWrite && !daybook?.locked && (
          <Button size="sm" onClick={() => { setForm({ type: 'PAYMENT', voucher_no: '', payee: '', purpose_head: '', amount: 0, mode: 'Cash', remarks: '' }); setEditing(null); setShowForm(true); }} data-testid="add-outflow-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm"><Plus size={14} className="mr-1" /> Add</Button>
        )}
      </div>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Type</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Voucher No</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Payee</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Purpose</th>
            <th className="py-2.5 px-4 text-right text-xs text-slate-500 uppercase">Amount</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Mode</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Status</th>
            {canWrite && <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Actions</th>}
          </tr></thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4"><Badge variant={l.type === 'PAYMENT' ? 'default' : 'secondary'} className="text-xs">{l.type}</Badge></td>
                <td className="py-2.5 px-4 font-mono-num">{l.voucher_no}</td>
                <td className="py-2.5 px-4 font-medium">{l.payee}</td>
                <td className="py-2.5 px-4">{l.purpose_head}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-amber-700">{fmt(l.amount)}</td>
                <td className="py-2.5 px-4 text-center text-xs">{l.mode}</td>
                <td className="py-2.5 px-4 text-center">{l.status === 'VERIFIED' ? <span className="text-xs text-emerald-600"><Lock size={12} className="inline" /> Verified</span> : <span className="text-xs text-amber-600">Draft</span>}</td>
                {canWrite && <td className="py-2.5 px-4 text-center">
                  {l.status !== 'VERIFIED' && <div className="flex justify-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setForm(l); setEditing(l.id); setShowForm(true); }} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(l.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleVerify(l.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-emerald-600"><CheckCircle size={13} /></Button>
                  </div>}
                </td>}
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={8} className="text-center py-8 text-slate-400">No payments/withdrawals</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} Payment / Withdrawal</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Type</Label>
              <Select value={form.type} onValueChange={v => setForm(p => ({ ...p, type: v }))}>
                <SelectTrigger className="rounded-sm h-9" data-testid="outflow-field-type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="PAYMENT">Payment</SelectItem><SelectItem value="WITHDRAWAL">Withdrawal</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Mode</Label>
              <Select value={form.mode} onValueChange={v => setForm(p => ({ ...p, mode: v }))}>
                <SelectTrigger className="rounded-sm h-9" data-testid="outflow-field-mode"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="Cash">Cash</SelectItem><SelectItem value="Bank">Bank</SelectItem><SelectItem value="UPI">UPI</SelectItem></SelectContent>
              </Select>
            </div>
            {[{ key: 'voucher_no', label: 'Voucher No.' }, { key: 'payee', label: 'Payee' }, { key: 'purpose_head', label: 'Purpose / Head' }, { key: 'amount', label: 'Amount (Rs.)', type: 'number' }, { key: 'remarks', label: 'Remarks', span: true }].map(f => (
              <div key={f.key} className={`space-y-1 ${f.span ? 'col-span-2' : ''}`}>
                <Label className="text-xs font-semibold text-slate-500 uppercase">{f.label}</Label>
                <Input type={f.type || 'text'} value={form[f.key] ?? ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} className="rounded-sm h-9" data-testid={`outflow-field-${f.key}`} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-outflow-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============ DENOMINATIONS TAB ============
function DenominationsTab({ daybook, onRefresh }) {
  const { user } = useAuth();
  const [denom, setDenom] = useState(null);
  const [counts, setCounts] = useState({ d1: 0, d2: 0, d5: 0, d10: 0, d20: 0, d50: 0, d100: 0, d200: 0, d500: 0, d2000: 0 });
  const canWrite = user?.role === 'ADMIN' || user?.role === 'BRANCH_USER';
  const notes = [{ key: 'd2000', val: 2000 }, { key: 'd500', val: 500 }, { key: 'd200', val: 200 }, { key: 'd100', val: 100 }, { key: 'd50', val: 50 }, { key: 'd20', val: 20 }, { key: 'd10', val: 10 }, { key: 'd5', val: 5 }, { key: 'd2', val: 2 }, { key: 'd1', val: 1 }];
  const total = notes.reduce((s, n) => s + (Number(counts[n.key]) || 0) * n.val, 0);

  useEffect(() => {
    if (daybook?.id) api.get(`/daybooks/${daybook.id}/denominations`).then(r => { if (r.data) { setDenom(r.data); const c = {}; notes.forEach(n => { c[n.key] = r.data[n.key] || 0; }); setCounts(c); } });
  }, [daybook?.id]); // eslint-disable-line

  const handleSave = async () => {
    const payload = {};
    notes.forEach(n => { payload[n.key] = Number(counts[n.key]) || 0; });
    await api.post(`/daybooks/${daybook.id}/denominations`, payload);
    onRefresh();
    const r = await api.get(`/daybooks/${daybook.id}/denominations`);
    if (r.data) setDenom(r.data);
  };

  return (
    <div data-testid="denominations-tab" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-heading font-semibold text-lg text-slate-800">Cash Denomination</h3>
        {canWrite && <Button onClick={handleSave} data-testid="save-denom-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save Denomination</Button>}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border shadow-sm">
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50 border-b">
                <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Note Value</th>
                <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Count</th>
                <th className="py-2.5 px-4 text-right text-xs text-slate-500 uppercase">Total</th>
              </tr></thead>
              <tbody>
                {notes.map(n => (
                  <tr key={n.key} className="border-b border-slate-100">
                    <td className="py-2 px-4 font-mono-num font-semibold text-slate-700">Rs. {n.val}</td>
                    <td className="py-2 px-4 text-center">
                      <Input type="number" min="0" value={counts[n.key]} onChange={e => setCounts(c => ({ ...c, [n.key]: e.target.value }))} className="w-20 h-8 text-center mx-auto rounded-sm font-mono-num" data-testid={`denom-${n.key}`} disabled={!canWrite} />
                    </td>
                    <td className="py-2 px-4 text-right font-mono-num text-slate-700">{fmt((Number(counts[n.key]) || 0) * n.val)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="py-3 px-4 text-slate-800" colSpan={2}>Grand Total</td>
                  <td className="py-3 px-4 text-right font-mono-num text-lg text-[#E91E63]" data-testid="denom-total">Rs. {fmt(total)}</td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card className="border shadow-sm">
          <CardHeader className="pb-3"><CardTitle className="text-base font-heading">Balance Comparison</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between items-center py-2 border-b border-slate-100">
              <span className="text-sm text-slate-600">System Closing Balance</span>
              <span className="font-mono-num font-semibold text-slate-800">Rs. {fmt(daybook?.system_closing)}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-slate-100">
              <span className="text-sm text-slate-600">Denomination Total (User)</span>
              <span className="font-mono-num font-semibold text-[#E91E63]">Rs. {fmt(total)}</span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-sm text-slate-600">Difference</span>
              <span className={`font-mono-num font-semibold ${Math.abs((daybook?.system_closing || 0) - total) > 0.01 ? 'text-rose-600' : 'text-emerald-600'}`}>
                Rs. {fmt((daybook?.system_closing || 0) - total)}
              </span>
            </div>
            {Math.abs((daybook?.system_closing || 0) - total) > 0.01 && total > 0 && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-2.5 rounded-sm flex items-center gap-2">
                <AlertTriangle size={16} /> Denomination total does not match system closing balance
              </div>
            )}
            {total === 0 && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-2.5 rounded-sm flex items-center gap-2">
                <XCircle size={16} /> Denomination entry is required
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ============ AUDIT TRAIL TAB ============
function AuditTrailTab({ daybook }) {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    if (daybook?.id) api.get(`/audit-logs/daybook/${daybook.id}`).then(r => setLogs(r.data)).catch(() => {});
  }, [daybook?.id]);

  return (
    <div data-testid="audit-trail-tab" className="space-y-4">
      <h3 className="font-heading font-semibold text-lg text-slate-800">Audit Trail</h3>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Timestamp</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">User</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Entity</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Action</th>
          </tr></thead>
          <tbody>
            {logs.map(l => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4 text-xs font-mono-num text-slate-500">{new Date(l.timestamp).toLocaleString()}</td>
                <td className="py-2.5 px-4 font-medium text-slate-700">{l.actor_name}</td>
                <td className="py-2.5 px-4 text-slate-600">{l.entity_type}</td>
                <td className="py-2.5 px-4"><Badge variant="outline" className="text-xs">{l.action}</Badge></td>
              </tr>
            ))}
            {logs.length === 0 && <tr><td colSpan={4} className="text-center py-8 text-slate-400">No audit records</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============ MAIN PAGE ============
export default function DayBookDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [daybook, setDaybook] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/daybooks/${id}`);
      setDaybook(res.data);
    } catch {
      navigate('/daybooks');
    }
    setLoading(false);
  }, [id, navigate]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>;
  if (!daybook) return null;

  const handleExport = async (format) => {
    const url = `${process.env.REACT_APP_BACKEND_URL}/api/reports/daybook/${id}/${format}`;
    const token = localStorage.getItem('token');
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const blob = await response.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `daybook_${daybook.date}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
    a.click();
  };

  return (
    <div data-testid="daybook-detail-page" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/daybooks')} data-testid="back-btn" className="rounded-sm text-slate-500 hover:text-slate-700">
            <ArrowLeft size={18} />
          </Button>
          <div>
            <h1 className="font-heading text-xl font-bold text-slate-900">{daybook.office_name}</h1>
            <p className="text-sm text-slate-500">{daybook.date} <StatusBadge status={daybook.status} /></p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => handleExport('excel')} data-testid="export-excel-btn" className="rounded-sm"><Download size={14} className="mr-1" /> Excel</Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('pdf')} data-testid="export-pdf-btn" className="rounded-sm"><FileText size={14} className="mr-1" /> PDF</Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 animate-stagger">
        {[
          { label: 'Opening', value: daybook.opening_balance, color: 'text-slate-800' },
          { label: 'Collections', value: daybook.system_collections, color: 'text-emerald-700' },
          { label: 'Deposits', value: daybook.system_deposits, color: 'text-blue-700' },
          { label: 'Payments', value: daybook.system_outflows, color: 'text-amber-700' },
          { label: 'Sys. Closing', value: daybook.system_closing, color: 'text-[#E91E63]' },
        ].map((c, i) => (
          <Card key={i} className="border shadow-sm">
            <CardContent className="p-3">
              <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">{c.label}</p>
              <p className={`font-mono-num text-lg font-bold ${c.color}`}>Rs. {fmt(c.value)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <Tabs defaultValue="emi" className="w-full">
        <TabsList className="w-full justify-start bg-white border-b rounded-none h-auto p-0 gap-0">
          {[
            { val: 'emi', label: 'EMI Collections' },
            { val: 'other', label: 'Other Collections' },
            { val: 'deposits', label: 'Deposits' },
            { val: 'outflows', label: 'Payments/Withdrawals' },
            { val: 'denominations', label: 'Denominations' },
            { val: 'audit', label: 'Audit Trail' },
          ].map(t => (
            <TabsTrigger key={t.val} value={t.val} data-testid={`tab-${t.val}`} className="rounded-none border-b-2 border-transparent data-[state=active]:border-[#E91E63] data-[state=active]:text-[#E91E63] data-[state=active]:shadow-none px-4 py-2.5 text-sm">
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="emi" className="mt-4"><EMICollectionsTab daybook={daybook} onRefresh={load} /></TabsContent>
        <TabsContent value="other" className="mt-4"><OtherCollectionsTab daybook={daybook} onRefresh={load} /></TabsContent>
        <TabsContent value="deposits" className="mt-4"><DepositsTab daybook={daybook} onRefresh={load} /></TabsContent>
        <TabsContent value="outflows" className="mt-4"><OutflowsTab daybook={daybook} onRefresh={load} /></TabsContent>
        <TabsContent value="denominations" className="mt-4"><DenominationsTab daybook={daybook} onRefresh={load} /></TabsContent>
        <TabsContent value="audit" className="mt-4"><AuditTrailTab daybook={daybook} /></TabsContent>
      </Tabs>
    </div>
  );
}
