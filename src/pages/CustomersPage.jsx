import { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Search, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api';
import { formatMoney, getId } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

const blankCustomer = {
  type: 'person', firstName: '', lastName: '', companyName: '', phone: '',
  mobile: '', email: '', nationalId: '', province: '', city: '', address: '',
  postalCode: '', creditLimitMinor: '0', notes: '',
};

export default function CustomersPage() {
  const { can } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blankCustomer);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get(`/customers?limit=100&search=${encodeURIComponent(search)}`);
      setRows(result.items || []);
      setError('');
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [search]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null); setForm(blankCustomer); setError(''); setSuccess(''); setModalOpen(true);
  }
  function openEdit(row) {
    setEditing(row);
    setForm({ ...blankCustomer, ...row, creditLimitMinor: String(row.creditLimitMinor || 0) });
    setError(''); setSuccess(''); setModalOpen(true);
  }
  function change(name, value) { setForm((current) => ({ ...current, [name]: value })); }

  async function save(event) {
    event.preventDefault(); setSaving(true); setError('');
    const allowed = ['type','firstName','lastName','companyName','phone','mobile','email','nationalId','economicCode','registrationNo','province','city','address','postalCode','creditLimitMinor','notes'];
    const payload = Object.fromEntries(allowed.map((key) => [key, form[key]]).filter(([, value]) => value !== undefined && value !== ''));
    payload.creditLimitMinor = Number(payload.creditLimitMinor || 0);
    if (payload.type === 'person') delete payload.companyName;
    else { delete payload.firstName; delete payload.lastName; }
    try {
      if (editing) await api.patch(`/customers/${getId(editing)}`, payload);
      else await api.post('/customers', payload);
      setModalOpen(false); setSuccess(editing ? 'اطلاعات مشتری ویرایش شد.' : 'مشتری جدید ثبت شد.');
      await load();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function archive(row) {
    if (!window.confirm(`مشتری «${row.displayName}» غیرفعال شود؟`)) return;
    try {
      await api.delete(`/customers/${getId(row)}`);
      setSuccess('مشتری غیرفعال شد.'); await load();
    } catch (err) { setError(err.message); }
  }

  const columns = [
    { key: 'displayName', label: 'نام مشتری', render: (row) => <div className="person-cell"><span className="person-avatar">{(row.displayName || '?').slice(0,1)}</span><div><strong>{row.displayName}</strong><small>{row.type === 'company' ? 'شخص حقوقی' : 'شخص حقیقی'}</small></div></div> },
    { key: 'phone', label: 'شماره تماس', render: (row) => row.mobile || row.phone || '—' },
    { key: 'city', label: 'شهر', render: (row) => row.city || '—' },
    { key: 'credit', label: 'سقف اعتبار', render: (row) => formatMoney(row.creditLimitMinor) },
    { key: 'actions', label: 'عملیات', render: (row) => can('customers.write') ? <div className="row-actions"><button className="icon-button" title="ویرایش" onClick={() => openEdit(row)}><Edit3 size={16} /></button><button className="icon-button danger-hover" title="غیرفعال‌سازی" onClick={() => archive(row)}><Trash2 size={16} /></button></div> : '—' },
  ];

  return <>
    <PageHeader eyebrow="مدیریت ارتباط با مشتری" title="مشتریان" description="اطلاعات مشتریان حقیقی و حقوقی، نشانی و سقف اعتبار را مدیریت کنید." actions={can('customers.write') ? <button className="button button-primary" onClick={openCreate}><Plus size={17} /> مشتری جدید</button> : null} />
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="section-intro"><div className="section-icon"><Users size={20} /></div><div><strong>دفتر اطلاعات مشتریان</strong><span>اطلاعات این بخش مستقیماً از پایگاه داده اختصاصی کسب‌وکار خوانده می‌شود.</span></div></div>
    <DataTable columns={columns} rows={rows} loading={loading} search={search} onSearch={setSearch} empty="مشتری‌ای با این مشخصات پیدا نشد." />
    <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'ویرایش مشتری' : 'ثبت مشتری جدید'} description="اطلاعات پایه را وارد کنید. فیلدهای ستاره‌دار الزامی هستند." size="large">
      <form onSubmit={save} className="form-layout">
        <FormField label="نوع مشتری" name="type" value={form.type} onChange={(v) => change('type',v)} options={[{value:'person',label:'شخص حقیقی'},{value:'company',label:'شخص حقوقی'}]} required />
        {form.type === 'person' ? <>
          <FormField label="نام" name="firstName" value={form.firstName} onChange={(v)=>change('firstName',v)} />
          <FormField label="نام خانوادگی" name="lastName" value={form.lastName} onChange={(v)=>change('lastName',v)} />
        </> : <FormField label="نام شرکت" name="companyName" value={form.companyName} onChange={(v)=>change('companyName',v)} required />}
        <FormField label="تلفن ثابت" name="phone" value={form.phone} onChange={(v)=>change('phone',v)} />
        <FormField label="موبایل" name="mobile" value={form.mobile} onChange={(v)=>change('mobile',v)} />
        <FormField label="ایمیل" name="email" type="email" value={form.email} onChange={(v)=>change('email',v)} />
        <FormField label="کد ملی" name="nationalId" value={form.nationalId} onChange={(v)=>change('nationalId',v)} />
        <FormField label="استان" name="province" value={form.province} onChange={(v)=>change('province',v)} />
        <FormField label="شهر" name="city" value={form.city} onChange={(v)=>change('city',v)} />
        <FormField label="کد پستی" name="postalCode" value={form.postalCode} onChange={(v)=>change('postalCode',v)} />
        <FormField label="سقف اعتبار (ریال)" name="creditLimitMinor" type="number" min="0" value={form.creditLimitMinor} onChange={(v)=>change('creditLimitMinor',v)} />
        <div className="form-full"><FormField label="نشانی" name="address" type="textarea" value={form.address} onChange={(v)=>change('address',v)} /></div>
        <div className="form-full"><FormField label="یادداشت" name="notes" type="textarea" value={form.notes} onChange={(v)=>change('notes',v)} /></div>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModalOpen(false)}>انصراف</button><button className="button button-primary" disabled={saving}>{saving ? 'در حال ذخیره...' : 'ذخیره اطلاعات'}</button></div>
      </form>
    </Modal>
  </>;
}