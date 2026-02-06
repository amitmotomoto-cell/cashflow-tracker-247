import { useState, useEffect } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Edit2, Trash2, RotateCcw, Building2, Users as UsersIcon } from 'lucide-react';

function OfficesPanel() {
  const [offices, setOffices] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', code: '', city: '', state: '' });

  const load = async () => { const r = await api.get('/offices/all'); setOffices(r.data); };
  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    if (editing) await api.put(`/offices/${editing}`, form);
    else await api.post('/offices', form);
    setShowForm(false); setEditing(null); load();
  };
  const handleDelete = async (id) => { if (window.confirm('Deactivate?')) { await api.delete(`/offices/${id}`); load(); } };

  return (
    <div data-testid="offices-panel" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-heading font-semibold text-lg text-slate-800">Offices / Branches</h3>
        <Button size="sm" onClick={() => { setForm({ name: '', code: '', city: '', state: '' }); setEditing(null); setShowForm(true); }} data-testid="add-office-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm"><Plus size={14} className="mr-1" /> Add Office</Button>
      </div>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Name</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Code</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">City</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">State</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Status</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Actions</th>
          </tr></thead>
          <tbody>
            {offices.map(o => (
              <tr key={o.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4 font-medium">{o.name}</td>
                <td className="py-2.5 px-4 font-mono-num">{o.code}</td>
                <td className="py-2.5 px-4">{o.city}</td>
                <td className="py-2.5 px-4">{o.state}</td>
                <td className="py-2.5 px-4 text-center">{o.is_active ? <Badge className="bg-emerald-100 text-emerald-700 text-xs">Active</Badge> : <Badge variant="secondary" className="text-xs">Inactive</Badge>}</td>
                <td className="py-2.5 px-4 text-center">
                  <div className="flex justify-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setForm(o); setEditing(o.id); setShowForm(true); }} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                    {o.is_active && <Button variant="ghost" size="sm" onClick={() => handleDelete(o.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} Office</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            {[{ key: 'name', label: 'Office Name' }, { key: 'code', label: 'Code' }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' }].map(f => (
              <div key={f.key} className="space-y-1">
                <Label className="text-xs font-semibold text-slate-500 uppercase">{f.label}</Label>
                <Input value={form[f.key] ?? ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} className="rounded-sm" data-testid={`office-field-${f.key}`} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-office-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UsersPanel() {
  const [users, setUsers] = useState([]);
  const [offices, setOffices] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', role: 'BRANCH_USER', office_id: '' });

  const load = async () => {
    const [ur, or] = await Promise.all([api.get('/users'), api.get('/offices')]);
    setUsers(ur.data); setOffices(or.data);
  };
  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    if (editing) await api.put(`/users/${editing}`, { name: form.name, phone: form.phone, role: form.role, office_id: form.office_id || null });
    else await api.post('/users', { ...form, office_id: form.office_id || null });
    setShowForm(false); setEditing(null); load();
  };
  const handleDelete = async (id) => { if (window.confirm('Deactivate?')) { await api.delete(`/users/${id}`); load(); } };
  const handleReset = async (id) => { if (window.confirm('Reset password to "password123"?')) { await api.put(`/users/${id}/reset-password`); alert('Password reset to: password123'); } };

  return (
    <div data-testid="users-panel" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-heading font-semibold text-lg text-slate-800">Users</h3>
        <Button size="sm" onClick={() => { setForm({ name: '', email: '', phone: '', password: '', role: 'BRANCH_USER', office_id: '' }); setEditing(null); setShowForm(true); }} data-testid="add-user-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm"><Plus size={14} className="mr-1" /> Add User</Button>
      </div>
      <div className="border rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 border-b">
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Name</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Email</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Role</th>
            <th className="py-2.5 px-4 text-left text-xs text-slate-500 uppercase">Office</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Status</th>
            <th className="py-2.5 px-4 text-center text-xs text-slate-500 uppercase">Actions</th>
          </tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="py-2.5 px-4 font-medium">{u.name}</td>
                <td className="py-2.5 px-4 text-slate-600">{u.email}</td>
                <td className="py-2.5 px-4"><Badge variant="outline" className="text-xs">{u.role}</Badge></td>
                <td className="py-2.5 px-4 text-slate-600">{u.office_name || '-'}</td>
                <td className="py-2.5 px-4 text-center">{u.is_active ? <Badge className="bg-emerald-100 text-emerald-700 text-xs">Active</Badge> : <Badge variant="secondary" className="text-xs">Inactive</Badge>}</td>
                <td className="py-2.5 px-4 text-center">
                  <div className="flex justify-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setForm({ ...u, password: '' }); setEditing(u.id); setShowForm(true); }} className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"><Edit2 size={13} /></Button>
                    <Button variant="ghost" size="sm" onClick={() => handleReset(u.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-amber-600" title="Reset Password"><RotateCcw size={13} /></Button>
                    {u.is_active && <Button variant="ghost" size="sm" onClick={() => handleDelete(u.id)} className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"><Trash2 size={13} /></Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="font-heading">{editing ? 'Edit' : 'Add'} User</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1"><Label className="text-xs font-semibold text-slate-500 uppercase">Name</Label><Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="rounded-sm" data-testid="user-field-name" /></div>
            {!editing && <div className="space-y-1"><Label className="text-xs font-semibold text-slate-500 uppercase">Email</Label><Input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} className="rounded-sm" data-testid="user-field-email" /></div>}
            <div className="space-y-1"><Label className="text-xs font-semibold text-slate-500 uppercase">Phone</Label><Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} className="rounded-sm" data-testid="user-field-phone" /></div>
            {!editing && <div className="space-y-1"><Label className="text-xs font-semibold text-slate-500 uppercase">Password</Label><Input type="password" value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))} className="rounded-sm" data-testid="user-field-password" /></div>}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Role</Label>
              <Select value={form.role} onValueChange={v => setForm(p => ({ ...p, role: v }))}>
                <SelectTrigger className="rounded-sm" data-testid="user-field-role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="HO">Head Office</SelectItem>
                  <SelectItem value="AUDITOR">Auditor</SelectItem>
                  <SelectItem value="BRANCH_USER">Branch User</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Office (for Branch User)</Label>
              <Select value={form.office_id || 'none'} onValueChange={v => setForm(p => ({ ...p, office_id: v === 'none' ? '' : v }))}>
                <SelectTrigger className="rounded-sm" data-testid="user-field-office"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {offices.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} className="rounded-sm">Cancel</Button>
            <Button onClick={handleSave} data-testid="save-user-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminPage() {
  const { user } = useAuth();
  if (user?.role !== 'ADMIN' && user?.role !== 'HO') return <p className="text-center py-12 text-slate-500">Access denied</p>;

  return (
    <div data-testid="admin-page" className="space-y-6">
      <h1 className="font-heading text-2xl font-bold text-slate-900">Admin Panel</h1>
      <Tabs defaultValue="offices">
        <TabsList className="bg-white border-b rounded-none h-auto p-0 gap-0">
          <TabsTrigger value="offices" data-testid="tab-offices" className="rounded-none border-b-2 border-transparent data-[state=active]:border-[#E91E63] data-[state=active]:text-[#E91E63] data-[state=active]:shadow-none px-4 py-2.5 text-sm flex items-center gap-2">
            <Building2 size={15} /> Offices
          </TabsTrigger>
          <TabsTrigger value="users" data-testid="tab-users" className="rounded-none border-b-2 border-transparent data-[state=active]:border-[#E91E63] data-[state=active]:text-[#E91E63] data-[state=active]:shadow-none px-4 py-2.5 text-sm flex items-center gap-2">
            <UsersIcon size={15} /> Users
          </TabsTrigger>
        </TabsList>
        <TabsContent value="offices" className="mt-4"><OfficesPanel /></TabsContent>
        <TabsContent value="users" className="mt-4"><UsersPanel /></TabsContent>
      </Tabs>
    </div>
  );
}
