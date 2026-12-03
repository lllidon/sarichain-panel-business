import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Leaf, LockKeyhole, Building2, ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/Feedback';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [mode, setMode] = useState('password');
  const [businessId, setBusinessId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [coreToken, setCoreToken] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login({ mode, businessId, username, password, coreToken });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'ورود انجام نشد. تنظیمات اتصال را بررسی کنید.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-decoration"><div className="decoration-orb orb-one" /><div className="decoration-orb orb-two" /><div className="decoration-grid" /></div>
      <div className="login-panel">
        <div className="login-brand"><div className="brand-mark brand-mark-large"><Leaf size={27} /></div><div><strong>دهات</strong><span>مدیریت هوشمند کسب‌وکار</span></div></div>
        <div className="login-heading"><span className="eyebrow">BUSINESS WORKSPACE</span><h1>به پنل کسب‌وکارت خوش آمدید</h1><p>برای مدیریت فروش، مشتریان و حساب‌ها وارد شوید.</p></div>
        <div className="login-tabs">
          <button type="button" className={mode === 'password' ? 'selected' : ''} onClick={() => { setMode('password'); setError(''); }}>حساب داخلی</button>
          <button type="button" className={mode === 'core' ? 'selected' : ''} onClick={() => { setMode('core'); setError(''); }}>ورود با دهات</button>
        </div>
        <form className="login-form" onSubmit={handleSubmit}>
          {mode === 'password' ? <>
            <label className="form-field"><span>شناسه کسب‌وکار</span><div className="input-with-icon"><Building2 size={17} /><input value={businessId} onChange={(e) => setBusinessId(e.target.value)} placeholder="شناسه ۲۴ کاراکتری کسب‌وکار" required minLength={24} maxLength={24} /></div></label>
            <label className="form-field"><span>نام کاربری</span><input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="نام کاربری" autoComplete="username" required /></label>
            <label className="form-field"><span>رمز عبور</span><div className="input-with-icon"><LockKeyhole size={17} /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="رمز عبور" autoComplete="current-password" required /></div></label>
          </> : <>
            <label className="form-field"><span>توکن دسترسی دهات</span><textarea rows={5} value={coreToken} onChange={(e) => setCoreToken(e.target.value)} placeholder="توکن Bearer حساب تأییدشده کسب‌وکار را وارد کنید" required /></label>
            <div className="login-hint"><ShieldCheck size={17} /><span>توکن فقط برای ایجاد نشست در سرور ارسال می‌شود و در پنل ذخیره نمی‌شود.</span></div>
          </>}
          <ErrorBanner>{error}</ErrorBanner>
          <button className="button button-primary login-submit" type="submit" disabled={submitting}>
            {submitting ? 'در حال ورود...' : 'ورود به پنل'} <ArrowLeft size={17} />
          </button>
        </form>
        <div className="login-footer"><span>اتصال امن به سامانه دهات</span><span>نسخه آزمایشی پنل کسب‌وکار</span></div>
      </div>
    </div>
  );
}