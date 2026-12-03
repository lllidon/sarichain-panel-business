import { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, Pencil, Trash2, LockKeyhole } from 'lucide-react';
import { api } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import './RolesPage.css';

const emptyForm = { name: '', description: '', permissions: [], isActive: true };

export default function RolesPage() {
  const [roles, setRoles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get('/roles');
      setRoles(result.items || []);
      setGroups(result.permissionGroups || []);
      setError('');
    } catch (failure) {
      setError(failure.message || 'دریافت نقش‌ها انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setError('');
    setModal(true);
  }
  function openEdit(role) {
    setEditing(role);
    setForm({
      name: role.name,
      description: role.description || '',
      permissions: role.permissions || [],
      isActive: role.isActive !== false,
    });
    setError('');
    setModal(true);
  }
  function update(key, value) { setForm(current => ({ ...current, [key]: value })); }
  function togglePermission(permission, checked) {
    const next = new Set(form.permissions);
    if (checked) next.add(permission);
    else next.delete(permission);
    update('permissions', Array.from(next));
  }
  function toggleGroup(group, checked) {
    const next = new Set(form.permissions);
    group.permissions.forEach(permission => checked ? next.add(permission.key) : next.delete(permission.key));
    update('permissions', Array.from(next));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name,
        description: form.description,
        permissions: form.permissions,
        ...(editing ? { isActive: form.isActive } : {}),
      };
      if (editing) await api.patch('/roles/' + editing.code, payload);
      else await api.post('/roles', payload);
      setModal(false);
      setSuccess(editing ? 'نقش به‌روزرسانی شد.' : 'نقش جدید ایجاد شد.');
      await load();
    } catch (failure) {
      setError(failure.message || 'ذخیره نقش انجام نشد.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(role) {
    if (!window.confirm('نقش «' + role.name + '» حذف شود؟')) return;
    try {
      await api.delete('/roles/' + role.code);
      setSuccess('نقش حذف شد.');
      await load();
    } catch (failure) {
      setError(failure.message || 'حذف نقش انجام نشد.');
    }
  }

  return (
    <div className="roles-page">
      <PageHeader
        eyebrow="مدیریت دسترسی"
        title="نقش‌ها و مجوزها"
        description="برای هر مسئولیت، مجموعه‌ای از مجوزهای عملیاتی تعریف کنید و هنگام ساخت کاربر به او اختصاص دهید."
        actions={<button className="button button-primary" onClick={openCreate}><Plus size={17} /> نقش جدید</button>}
      />
      <SuccessBanner>{success}</SuccessBanner>
      <ErrorBanner>{error}</ErrorBanner>
      <div className="roles-security-note">
        <ShieldCheck size={20} />
        <div><strong>کنترل دسترسی در سمت سرور</strong><span>مخفی‌شدن منوها فقط تجربه کاربری را ساده می‌کند؛ هر عملیات در API نیز مجوز مستقل خود را بررسی می‌کند.</span></div>
      </div>
      {loading ? <div className="screen-loader"><span className="spinner" />در حال دریافت نقش‌ها...</div> : (
        <div className="roles-grid">
          {roles.map(role => (
            <article className={'role-card' + (role.isActive ? '' : ' role-card-disabled')} key={role.code}>
              <header>
                <div className="role-card-icon"><LockKeyhole size={19} /></div>
                <div className="role-card-title"><strong>{role.name}</strong><small>{role.isSystem ? 'نقش سیستمی' : 'نقش سفارشی'}</small></div>
                <span className={'role-status' + (role.isActive ? ' active' : '')}>{role.isActive ? 'فعال' : 'غیرفعال'}</span>
              </header>
              <p>{role.description || 'بدون توضیحات'}</p>
              <div className="role-permission-count">{role.permissions?.includes('*') ? 'دسترسی کامل' : (role.permissions?.length || 0) + ' مجوز فعال'}</div>
              <footer>
                {role.isSystem
                  ? <span className="muted-text">قابل تغییر نیست</span>
                  : <><button className="button button-small button-soft" onClick={() => openEdit(role)}><Pencil size={14} /> ویرایش</button><button className="button button-small button-ghost danger-text" onClick={() => remove(role)}><Trash2 size={14} /> حذف</button></>}
              </footer>
            </article>
          ))}
        </div>
      )}
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'ویرایش نقش' : 'ایجاد نقش جدید'} description="مجوزها را بر اساس وظایف شغلی انتخاب کنید." size="large">
        <form className="form-layout roles-form" onSubmit={save}>
          <FormField label="نام نقش" name="name" value={form.name} onChange={value => update('name', value)} required />
          <FormField label="توضیحات" name="description" value={form.description} onChange={value => update('description', value)} />
          {editing && <FormField label="وضعیت" name="isActive" value={String(form.isActive)} onChange={value => update('isActive', value === 'true')} options={[{ value: 'true', label: 'فعال' }, { value: 'false', label: 'غیرفعال' }]} />}
          <div className="roles-permissions form-full">
            <div className="roles-permissions-heading"><strong>مجوزهای نقش</strong><span>{form.permissions.length.toLocaleString('fa-IR')} مجوز انتخاب‌شده</span></div>
            {groups.map(group => {
              const selectedCount = group.permissions.filter(permission => form.permissions.includes(permission.key)).length;
              return <section className="permission-group" key={group.key}>
                <label className="permission-group-title">
                  <input type="checkbox" checked={selectedCount === group.permissions.length && group.permissions.length > 0}
                    ref={node => { if (node) node.indeterminate = selectedCount > 0 && selectedCount < group.permissions.length; }}
                    onChange={event => toggleGroup(group, event.target.checked)} />
                  <strong>{group.label}</strong><small>{selectedCount} از {group.permissions.length}</small>
                </label>
                <div className="permission-options">
                  {group.permissions.map(permission => (
                    <label key={permission.key}>
                      <input type="checkbox" checked={form.permissions.includes(permission.key)}
                        onChange={event => togglePermission(permission.key, event.target.checked)} />
                      <span>{permission.label}</span>
                    </label>
                  ))}
                </div>
              </section>;
            })}
          </div>
          <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
          <div className="form-actions form-full">
            <button type="button" className="button button-ghost" onClick={() => setModal(false)}>انصراف</button>
            <button className="button button-primary" disabled={saving}>{saving ? 'در حال ذخیره...' : 'ذخیره نقش'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
