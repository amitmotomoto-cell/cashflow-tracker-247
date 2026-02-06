import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Upload, FileSpreadsheet, CheckCircle, XCircle, ArrowRight, AlertTriangle } from 'lucide-react';

export default function ImportWizardPage() {
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [offices, setOffices] = useState([]);
  const [officeId, setOfficeId] = useState(user?.office_id || '');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [voucherType, setVoucherType] = useState('emi');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => { api.get('/offices').then(r => setOffices(r.data)).catch(() => {}); }, []);

  const handleUpload = async () => {
    if (!file || !officeId || !date) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await api.post(`/import/upload?voucher_type=${voucherType}&office_id=${officeId}&date=${date}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview(res.data);
      setStep(2);
    } catch (err) {
      alert(err.response?.data?.detail || 'Upload failed');
    }
    setUploading(false);
  };

  const handleConfirm = async () => {
    if (!preview?.id) return;
    setConfirming(true);
    try {
      const res = await api.post(`/import/confirm/${preview.id}`);
      setResult(res.data);
      setStep(3);
    } catch (err) {
      alert(err.response?.data?.detail || 'Import failed');
    }
    setConfirming(false);
  };

  return (
    <div data-testid="import-wizard-page" className="space-y-6 max-w-4xl mx-auto">
      <h1 className="font-heading text-2xl font-bold text-slate-900">Import Excel</h1>

      {/* Step indicator */}
      <div className="flex items-center gap-3">
        {[
          { n: 1, label: 'Upload' },
          { n: 2, label: 'Preview' },
          { n: 3, label: 'Complete' },
        ].map((s, i) => (
          <div key={s.n} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold ${step >= s.n ? 'bg-[#E91E63] text-white' : 'bg-slate-200 text-slate-500'}`}>{s.n}</div>
            <span className={`text-sm ${step >= s.n ? 'text-slate-800 font-medium' : 'text-slate-400'}`}>{s.label}</span>
            {i < 2 && <ArrowRight size={16} className="text-slate-300 mx-2" />}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 1 && (
        <Card className="border shadow-sm">
          <CardHeader><CardTitle className="font-heading text-base">Upload Collection Vouchers</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-500 uppercase">Voucher Type</Label>
                <Select value={voucherType} onValueChange={setVoucherType}>
                  <SelectTrigger className="rounded-sm" data-testid="import-voucher-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emi">EMI Collection</SelectItem>
                    <SelectItem value="other">Other Collection</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {user?.role !== 'BRANCH_USER' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-500 uppercase">Branch</Label>
                  <Select value={officeId} onValueChange={setOfficeId}>
                    <SelectTrigger className="rounded-sm" data-testid="import-office"><SelectValue placeholder="Select branch" /></SelectTrigger>
                    <SelectContent>{offices.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-500 uppercase">Date</Label>
                <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded-sm" data-testid="import-date" />
              </div>
            </div>
            <div className="border-2 border-dashed border-slate-300 rounded-sm p-8 text-center hover:border-[#E91E63] transition-colors">
              <FileSpreadsheet size={40} className="mx-auto text-slate-400 mb-3" />
              <p className="text-sm text-slate-600 mb-2">Select an Excel file (.xlsx)</p>
              <Input type="file" accept=".xlsx,.xls" onChange={e => setFile(e.target.files[0])} className="max-w-xs mx-auto" data-testid="import-file-input" />
              {file && <p className="text-sm text-emerald-600 mt-2 flex items-center justify-center gap-1"><CheckCircle size={14} /> {file.name}</p>}
            </div>
            <div className="bg-slate-50 border rounded-sm p-4 text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">Expected Excel Format:</p>
              {voucherType === 'emi' ? (
                <p>Columns: S.R.No. | Date | Day | R.O. Name | Center No. | Center's Name | Loan ID | Client Name | Receipt No. | Expected (Rs.) | Actual (Rs.)</p>
              ) : (
                <p>Columns: S.R.No. | Date | Day | Form | Receipt No. | Amount in Rs.</p>
              )}
            </div>
            <Button onClick={handleUpload} disabled={!file || uploading} data-testid="upload-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">
              <Upload size={16} className="mr-2" /> {uploading ? 'Uploading...' : 'Upload & Preview'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Preview */}
      {step === 2 && preview && (
        <Card className="border shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="font-heading text-base">Preview Import</CardTitle>
              <div className="flex gap-3 text-sm">
                <span className="text-emerald-600 font-medium">{preview.success_rows} valid</span>
                <span className="text-rose-600 font-medium">{preview.failed_rows} errors</span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="border rounded-sm overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50"><tr className="border-b">
                  <th className="py-2 px-3 text-left text-slate-500">Row</th>
                  <th className="py-2 px-3 text-left text-slate-500">Status</th>
                  {voucherType === 'emi' ? (
                    <>
                      <th className="py-2 px-3 text-left text-slate-500">Client</th>
                      <th className="py-2 px-3 text-left text-slate-500">Receipt</th>
                      <th className="py-2 px-3 text-right text-slate-500">Expected</th>
                      <th className="py-2 px-3 text-right text-slate-500">Actual</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2 px-3 text-left text-slate-500">Form</th>
                      <th className="py-2 px-3 text-left text-slate-500">Receipt</th>
                      <th className="py-2 px-3 text-right text-slate-500">Amount</th>
                    </>
                  )}
                  <th className="py-2 px-3 text-left text-slate-500">Errors</th>
                </tr></thead>
                <tbody>
                  {(preview.rows || []).map((r, i) => (
                    <tr key={i} className={`border-b ${r.valid ? '' : 'bg-rose-50'}`}>
                      <td className="py-2 px-3">{r.row_num}</td>
                      <td className="py-2 px-3">{r.valid ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-rose-500" />}</td>
                      {voucherType === 'emi' ? (
                        <>
                          <td className="py-2 px-3">{r.data?.client_name}</td>
                          <td className="py-2 px-3 font-mono-num">{r.data?.receipt_no}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{r.data?.expected_amount}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{r.data?.actual_amount}</td>
                        </>
                      ) : (
                        <>
                          <td className="py-2 px-3">{r.data?.form}</td>
                          <td className="py-2 px-3 font-mono-num">{r.data?.receipt_no}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{r.data?.amount}</td>
                        </>
                      )}
                      <td className="py-2 px-3 text-rose-600">{r.errors?.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-3 mt-4">
              <Button variant="outline" onClick={() => { setStep(1); setPreview(null); }} className="rounded-sm">Back</Button>
              <Button onClick={handleConfirm} disabled={confirming || preview.success_rows === 0} data-testid="confirm-import-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">
                {confirming ? 'Importing...' : `Confirm Import (${preview.success_rows} rows)`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Complete */}
      {step === 3 && result && (
        <Card className="border shadow-sm">
          <CardContent className="p-8 text-center">
            <CheckCircle size={48} className="mx-auto text-emerald-500 mb-4" />
            <h2 className="font-heading text-xl font-bold text-slate-800 mb-2">Import Successful</h2>
            <p className="text-slate-600 mb-4">{result.message}</p>
            <div className="flex justify-center gap-3">
              <Button variant="outline" onClick={() => { setStep(1); setPreview(null); setResult(null); setFile(null); }} className="rounded-sm">Import More</Button>
              {result.daybook_id && <Button onClick={() => window.location.href = `/daybooks/${result.daybook_id}`} data-testid="goto-daybook-btn" className="bg-[#E91E63] hover:bg-[#D81B60] text-white rounded-sm">View Day Book</Button>}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
