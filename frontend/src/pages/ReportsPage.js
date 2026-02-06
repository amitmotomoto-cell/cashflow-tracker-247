import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, FileText, FileSpreadsheet } from 'lucide-react';

export default function ReportsPage() {
  const { user } = useAuth();
  const [offices, setOffices] = useState([]);
  const [daybooks, setDaybooks] = useState([]);
  const [filters, setFilters] = useState({ office_id: user?.office_id || '', date_from: '', date_to: '' });
  const [selectedDaybook, setSelectedDaybook] = useState('');

  useEffect(() => {
    api.get('/offices').then(r => setOffices(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = {};
    if (filters.office_id) params.office_id = filters.office_id;
    if (filters.date_from) params.date_from = filters.date_from;
    if (filters.date_to) params.date_to = filters.date_to;
    api.get('/daybooks', { params }).then(r => setDaybooks(r.data)).catch(() => {});
  }, [filters]);

  const downloadFile = async (url, filename) => {
    const token = localStorage.getItem('token');
    const response = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api${url}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) { alert('Export failed'); return; }
    const blob = await response.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  return (
    <div data-testid="reports-page" className="space-y-6">
      <h1 className="font-heading text-2xl font-bold text-slate-900">Reports & Export</h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Individual Day Book Export */}
        <Card className="border shadow-sm">
          <CardHeader><CardTitle className="font-heading text-base flex items-center gap-2"><FileText size={18} /> Day Book Report</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-500">Export a single day book with all collections, deposits, payments, and denominations.</p>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-500 uppercase">Select Day Book</Label>
              <Select value={selectedDaybook} onValueChange={setSelectedDaybook}>
                <SelectTrigger className="rounded-sm" data-testid="report-select-daybook"><SelectValue placeholder="Select a day book" /></SelectTrigger>
                <SelectContent>
                  {daybooks.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.office_name} - {d.date}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => selectedDaybook && downloadFile(`/reports/daybook/${selectedDaybook}/excel`, 'daybook.xlsx')} disabled={!selectedDaybook} data-testid="export-db-excel" className="rounded-sm">
                <FileSpreadsheet size={14} className="mr-1" /> Excel
              </Button>
              <Button variant="outline" onClick={() => selectedDaybook && downloadFile(`/reports/daybook/${selectedDaybook}/pdf`, 'daybook.pdf')} disabled={!selectedDaybook} data-testid="export-db-pdf" className="rounded-sm">
                <FileText size={14} className="mr-1" /> PDF
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Consolidated Report */}
        <Card className="border shadow-sm">
          <CardHeader><CardTitle className="font-heading text-base flex items-center gap-2"><FileSpreadsheet size={18} /> Consolidated Report</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-500">Export consolidated report across branches for a date range.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {user?.role !== 'BRANCH_USER' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold text-slate-500 uppercase">Branch</Label>
                  <Select value={filters.office_id} onValueChange={v => setFilters(f => ({ ...f, office_id: v === 'all' ? '' : v }))}>
                    <SelectTrigger className="rounded-sm" data-testid="report-filter-office"><SelectValue placeholder="All Branches" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Branches</SelectItem>
                      {offices.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-500 uppercase">From</Label>
                <Input type="date" value={filters.date_from} onChange={e => setFilters(f => ({ ...f, date_from: e.target.value }))} className="rounded-sm" data-testid="report-date-from" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-500 uppercase">To</Label>
                <Input type="date" value={filters.date_to} onChange={e => setFilters(f => ({ ...f, date_to: e.target.value }))} className="rounded-sm" data-testid="report-date-to" />
              </div>
            </div>
            <Button variant="outline" onClick={() => {
              const params = new URLSearchParams();
              if (filters.office_id) params.set('office_id', filters.office_id);
              if (filters.date_from) params.set('date_from', filters.date_from);
              if (filters.date_to) params.set('date_to', filters.date_to);
              downloadFile(`/reports/consolidated/excel?${params.toString()}`, 'consolidated_report.xlsx');
            }} data-testid="export-consolidated" className="rounded-sm">
              <Download size={14} className="mr-1" /> Download Consolidated Excel
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
