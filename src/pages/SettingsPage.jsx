import { useEffect, useState } from 'react';
import { Building2, Save } from 'lucide-react';
import { api } from '../lib/api';
import PageHeader from '../components/PageHeader';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';

export default function SettingsPage() {
  const yearCode = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { year:'2-digit', timeZone:'Asia/Tehran' }).formatToParts(new Date()).find(part=>part.type==='year')?.value || 'YY';
  const [businessName, setBusinessName] = useState('');
  const [storeCode, setStoreCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/business-profile')
      .then((profile) => {
        if (!active) return;
        setBusinessName(profile.businessName || '');
        setStoreCode(profile.storeCode || '');
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.patch('/business-profile', { storeCode: storeCode.trim().toUpperCase() });
      setStoreCode(result.storeCode || '');
      setBusinessName(result.businessName || businessName);
      setSuccess('کد اختصاری فروشگاه ذخیره شد. این کد در شماره فاکتورهای جدید استفاده می‌شود.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageHeader eyebrow="مدیریت کسب‌وکار" title="تنظیمات کسب‌وکار" description="مشخصات پایه و الگوی شماره‌گذاری اسناد فروشگاه را تنظیم کنید."/>
    <SuccessBanner>{success}</SuccessBanner>
    <ErrorBanner>{error}</ErrorBanner>
    <section className="settings-panel">
      <div className="settings-panel-heading">
        <span className="settings-panel-icon"><Building2 size={20}/></span>
        <div><strong>شناسه و شماره‌گذاری فروشگاه</strong><small>{businessName || 'کسب‌وکار'}</small></div>
      </div>
      {loading ? <div className="table-message">در حال دریافت تنظیمات...</div> : <form className="settings-form" onSubmit={save}>
        <FormField label="کد اختصاری فروشگاه" name="storeCode" value={storeCode} onChange={setStoreCode} placeholder="مثلاً DEK" required hint="۲ تا ۶ حرف یا رقم لاتین؛ فقط برای شماره فاکتورهای جدید استفاده می‌شود."/>
        <div className="settings-number-preview">
          <span>نمونه ساختار شماره فاکتور</span>
          <strong dir="ltr">{(storeCode.trim().toUpperCase() || 'DEK')}{yearCode}000001</strong>
          <small>کد فروشگاه + سال شمسی دو رقمی + شمارنده شش‌رقمی</small>
        </div>
        <div className="settings-form-actions">
          <button className="button button-primary" disabled={saving || !storeCode.trim()}><Save size={16}/>{saving?'در حال ذخیره...':'ذخیره تنظیمات'}</button>
        </div>
      </form>}
    </section>
  </>;
}
