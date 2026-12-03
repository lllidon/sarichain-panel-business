import { useCallback, useEffect, useState } from 'react';
import { Plus, Shield, UserRoundCog } from 'lucide-react';
import { api } from '../lib/api';
import { getId, roleLabel } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';

export default function UsersPage(){
  const [rows,setRows]=useState([]);
  const [warehouses,setWarehouses]=useState([]);
  const [roles,setRoles]=useState([]);
  const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState('');
  const [modal,setModal]=useState(false);
  const [editing,setEditing]=useState(null);
  const [form,setForm]=useState({username:'',name:'',password:'',role:'sales',phone:'',email:'',warehouseIds:[],isActive:true});
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [u,w,r]=await Promise.all([
        api.get('/users?limit=100&search='+encodeURIComponent(search)),
        api.get('/warehouses'),
        api.get('/roles'),
      ]);
      setRows(u.items||[]);
      setWarehouses(w||[]);
      setRoles((r.items||[]).filter(role=>role.isActive!==false && role.code!=='owner'));
      setError('');
    }catch(err){setError(err.message);}
    finally{setLoading(false);}
  },[search]);
  useEffect(()=>{load();},[load]);

  function defaultRole(){return roles.some(role=>role.code==='sales')?'sales':roles[0]?.code||'sales';}
  function openCreate(){setEditing(null);setForm({username:'',name:'',password:'',role:defaultRole(),phone:'',email:'',warehouseIds:[],isActive:true});setError('');setModal(true);}
  function openEdit(row){setEditing(row);setForm({username:row.username,name:row.name,password:'',role:row.role,phone:row.phone||'',email:row.email||'',warehouseIds:row.warehouseIds||[],isActive:row.isActive!==false});setError('');setModal(true);}
  function update(key,value){setForm(current=>({...current,[key]:value}));}
  async function save(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      if(editing){
        await api.patch('/users/'+getId(editing),{name:form.name,role:form.role,isActive:form.isActive,warehouseIds:form.warehouseIds});
      }else{
        const payload={username:form.username,name:form.name,password:form.password,role:form.role,warehouseIds:form.warehouseIds};
        if(form.phone)payload.phone=form.phone;if(form.email)payload.email=form.email;
        await api.post('/users',payload);
      }
      setModal(false);setSuccess(editing?'اطلاعات کاربر به‌روزرسانی شد.':'کاربر جدید ایجاد شد.');await load();
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  }
  async function deactivate(row){
    if(!window.confirm('دسترسی «'+row.name+'» غیرفعال شود؟'))return;
    try{await api.delete('/users/'+getId(row));setSuccess('دسترسی کاربر غیرفعال شد.');await load();}
    catch(err){setError(err.message);}
  }

  const roleOptions=roles.map(role=>({value:role.code,label:role.name}));
  const columns=[
    {key:'name',label:'کاربر',render:r=><div className="person-cell"><span className="person-avatar"><UserRoundCog size={17}/></span><div><strong>{r.name}</strong><small>{r.username}</small></div></div>},
    {key:'role',label:'نقش',render:r=><span className="role-pill">{r.roleName||roleLabel(r.role)}</span>},
    {key:'phone',label:'شماره تماس',render:r=>r.phone||'—'},
    {key:'status',label:'وضعیت',render:r=><span className={'status-pill '+(r.isActive===false?'status-void':'status-paid')}>{r.isActive===false?'غیرفعال':'فعال'}</span>},
    {key:'actions',label:'عملیات',render:r=>r.role==='owner'?<span className="muted-text">مدیر اصلی</span>:<div className="row-actions"><button className="button button-small button-soft" onClick={()=>openEdit(r)}>ویرایش</button>{r.isActive!==false&&<button className="button button-small button-ghost danger-text" onClick={()=>deactivate(r)}>غیرفعال</button>}</div>},
  ];

  return <>
    <PageHeader eyebrow="مدیریت دسترسی" title="کاربران کسب‌وکار" description="برای هر همکار حساب جداگانه بسازید و نقش عملیاتی او را مشخص کنید." actions={<button className="button button-primary" onClick={openCreate}><Plus size={17}/> کاربر جدید</button>}/>
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="section-intro"><div className="section-icon"><Shield size={20}/></div><div><strong>نقش‌ها و دسترسی‌ها</strong><span>نقش‌ها از فهرست مجوزهای کسب‌وکار خوانده می‌شوند و کنترل نهایی در سمت سرور انجام می‌شود.</span></div></div>
    <DataTable columns={columns} rows={rows} loading={loading} search={search} onSearch={setSearch} empty="کاربری پیدا نشد."/>
    <Modal open={modal} onClose={()=>setModal(false)} title={editing?'ویرایش کاربر':'ایجاد کاربر جدید'} description="برای امنیت حساب‌ها، برای هر شخص نام کاربری مستقل تعریف کنید." size="large">
      <form className="form-layout" onSubmit={save}>
        {!editing&&<FormField label="نام کاربری" name="username" value={form.username} onChange={v=>update('username',v)} required/>}
        <FormField label="نام و نام خانوادگی" name="name" value={form.name} onChange={v=>update('name',v)} required/>
        {!editing&&<FormField label="رمز عبور اولیه" name="password" type="password" value={form.password} onChange={v=>update('password',v)} hint="حداقل ۱۲ کاراکتر" required/>}
        <FormField label="نقش" name="role" value={form.role} onChange={v=>update('role',v)} options={roleOptions} required/>
        {!editing&&<FormField label="شماره تماس" name="phone" value={form.phone} onChange={v=>update('phone',v)}/>}
        {!editing&&<FormField label="ایمیل" name="email" type="email" value={form.email} onChange={v=>update('email',v)}/>}
        <label className="form-field"><span>انبارهای مجاز</span><select multiple value={form.warehouseIds} onChange={e=>update('warehouseIds',Array.from(e.target.selectedOptions).map(o=>o.value))}>{warehouses.map(w=><option key={getId(w)} value={getId(w)}>{w.name}</option>)}</select><small>برای انتخاب چند انبار، از Ctrl یا Command استفاده کنید.</small></label>
        {editing&&<FormField label="وضعیت حساب" name="isActive" value={String(form.isActive)} onChange={v=>update('isActive',v==='true')} options={[{value:'true',label:'فعال'},{value:'false',label:'غیرفعال'}]}/>}
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal(false)}>انصراف</button><button className="button button-primary" disabled={saving || !roles.length}>{saving?'در حال ذخیره...':'ذخیره کاربر'}</button></div>
      </form>
    </Modal>
  </>;
}
