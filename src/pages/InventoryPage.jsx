import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Boxes, Plus, Warehouse as WarehouseIcon } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatNumber, getId, makeIdempotencyKey, statusLabel } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

const tabs=[{id:'stock',label:'مانده موجودی'},{id:'movements',label:'گردش کالا'},{id:'warehouses',label:'انبارها'}];
const blankOperation={productId:'',warehouseId:'',toWarehouseId:'',quantity:'1',unitCode:'piece',unitCostMinor:'0',quantityDelta:'1',reason:''};
const adjustmentReasonOptions=['موجودی اول دوره','افزودن دستی','شمارش دوره‌ای','اصلاح کسری','اصلاح اضافی','ضایعات / خرابی','برگشت کالا','سایر'];

export default function InventoryPage(){
  const { can } = useAuth();
  const [tab,setTab]=useState('stock');
  const [warehouses,setWarehouses]=useState([]);
  const [balances,setBalances]=useState([]);
  const [movements,setMovements]=useState([]);
  const [products,setProducts]=useState([]);
  const [units,setUnits]=useState([]);
  const [loading,setLoading]=useState(true);
  const [modal,setModal]=useState('');
  const [form,setForm]=useState(blankOperation);
  const [selectedAdjustmentReasons,setSelectedAdjustmentReasons]=useState([]);
  const [warehouseForm,setWarehouseForm]=useState({code:'',name:'',address:'',description:''});
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [w,b,m,p,u]=await Promise.all([
        can('warehouses.read') ? api.get('/warehouses') : Promise.resolve([]),api.get('/inventory/balances'),api.get('/inventory/movements?limit=100'),
        can('catalog.read') ? api.get('/catalog/products?limit=100') : Promise.resolve({items:[]}),can('catalog.read') ? api.get('/units') : Promise.resolve([]),
      ]);
      setWarehouses(w||[]);setBalances(b||[]);setMovements(m.items||[]);setProducts(p.items||[]);setUnits(u||[]);setError('');
    }catch(err){setError(err.message);}
    finally{setLoading(false);}
  },[can]);
  useEffect(()=>{load();},[load]);
  useEffect(()=>{
    api.post('/inventory/marketplace-sync/ensure',{}).catch(()=>undefined);
  },[]);

  const productMap=useMemo(()=>new Map(products.map(p=>[getId(p),p])),[products]);
  const warehouseMap=useMemo(()=>new Map(warehouses.map(w=>[getId(w),w])),[warehouses]);
  const productOptions=products.map(p=>({value:getId(p),label:`${p.name} · ${p.sku}`}));
  const warehouseOptions=warehouses.filter(w=>w.isActive!==false).map(w=>({value:getId(w),label:w.name}));
  const unitOptions=units.map(u=>({value:u.code,label:u.name}));
  function change(key,value){setForm(current=>({...current,[key]:value}));}
  function openOperation(type){setForm({...blankOperation,warehouseId:warehouseOptions[0]?.value||'',unitCode:units[0]?.code||'piece'});setSelectedAdjustmentReasons([]);setModal(type);setError('');}
  function addAdjustmentReason(reason){
    setSelectedAdjustmentReasons(current=>current.includes(reason)?current:[...current,reason]);
    setForm(current=>{
      const existing=current.reason.split('،').map(value=>value.trim()).filter(Boolean);
      if(existing.includes(reason))return current;
      return {...current,reason:[...existing,reason].join('، ')};
    });
  }

  async function saveOperation(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      const common={productId:form.productId,idempotencyKey:makeIdempotencyKey('stock'),...(form.reason?{reason:form.reason}:{})};
      if(modal==='receipt')await api.post('/inventory/receipts',{...common,warehouseId:form.warehouseId,quantity:Number(form.quantity),unitCode:form.unitCode,unitCostMinor:Number(form.unitCostMinor)});
      if(modal==='adjustment')await api.post('/inventory/adjustments',{...common,warehouseId:form.warehouseId,quantityDelta:Number(form.quantityDelta),unitCode:form.unitCode,reason:form.reason});
      if(modal==='transfer')await api.post('/inventory/transfers',{...common,fromWarehouseId:form.warehouseId,toWarehouseId:form.toWarehouseId,quantity:Number(form.quantity),unitCode:form.unitCode});
      setModal('');setSuccess('عملیات انبار با موفقیت ثبت شد.');await load();
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  }


  async function saveWarehouse(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      const payload=Object.fromEntries(Object.entries(warehouseForm).filter(([,value])=>value!==''));
      await api.post('/warehouses',payload);setModal('');setSuccess('انبار جدید ایجاد شد.');await load();
    }
    catch(err){setError(err.message);}
    finally{setSaving(false);}
  }
  async function archiveWarehouse(row){
    if(!window.confirm(`انبار «${row.name}» غیرفعال شود؟`))return;
    try{await api.delete(`/warehouses/${getId(row)}`);setSuccess('انبار غیرفعال شد.');await load();}
    catch(err){setError(err.message);}
  }

  const stockColumns=[
    {key:'product',label:'کالا',render:r=><div className="person-cell"><span className="product-thumb"><Boxes size={16}/></span><div><strong>{productMap.get(String(r.productId))?.name||'کالای حذف‌شده'}</strong><small>{productMap.get(String(r.productId))?.sku||String(r.productId).slice(-6)}</small></div></div>},
    {key:'warehouse',label:'انبار',render:r=>warehouseMap.get(String(r.warehouseId))?.name||'—'},
    {key:'quantity',label:'موجودی پایه',render:r=><strong>{formatNumber(r.quantityBase,3)} {productMap.get(String(r.productId))?.baseUnitCode||''}</strong>},
    {key:'cost',label:'بهای میانگین',render:r=>formatMoney(r.averageCostMinor)},
    {key:'version',label:'نسخه گردش',render:r=>formatNumber(r.version,0)},
  ];
  const movementColumns=[
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt,true)},
    {key:'product',label:'کالا',render:r=>productMap.get(String(r.productId))?.name||'—'},
    {key:'warehouse',label:'انبار',render:r=>warehouseMap.get(String(r.warehouseId))?.name||'—'},
    {key:'type',label:'نوع گردش',render:r=><span className="source-pill">{statusLabel(r.type)}</span>},
    {key:'quantity',label:'تغییر مقدار',render:r=><strong className={Number(r.quantityDeltaBase)>=0?'positive-text':'negative-text'}>{Number(r.quantityDeltaBase)>0?'+':''}{formatNumber(r.quantityDeltaBase,3)}</strong>},
    {key:'status',label:'وضعیت',render:r=><span className={`status-pill status-${r.status}`}>{statusLabel(r.status)}</span>},
  ];
  const warehouseColumns=[
    {key:'code',label:'کد انبار',render:r=><strong>{r.code}</strong>},
    {key:'name',label:'نام انبار'},
    {key:'address',label:'نشانی',render:r=>r.address||'—'},
    {key:'default',label:'وضعیت',render:r=>r.isDefault?<span className="status-pill status-paid">پیش‌فرض</span>:<span className="status-pill status-issued">فعال</span>},
    {key:'actions',label:'عملیات',render:r=>r.isDefault?<span className="muted-text">غیرقابل حذف</span>:<button className="button button-small button-ghost danger-text" onClick={()=>archiveWarehouse(r)}>غیرفعال‌سازی</button>},
  ];

  const headerAction=can('inventory.write')?<div className="action-group">
    <button className="button button-soft" onClick={()=>openOperation('receipt')}><Plus size={16}/> رسید کالا</button>
    <button className="button button-ghost" onClick={()=>openOperation('adjustment')}>اصلاح موجودی</button>
    <button className="button button-ghost" onClick={()=>openOperation('transfer')}><ArrowLeftRight size={16}/> انتقال</button>
  </div>:null;

  return <>
    <PageHeader eyebrow="مدیریت عملیات" title="انبار و موجودی" description="موجودی هر کالا در انبارها و سوابق تغییر موجودی را کنترل کنید." actions={tab==='warehouses'?(can('warehouses.manage')?<button className="button button-primary" onClick={()=>{setWarehouseForm({code:'',name:'',address:'',description:''});setModal('warehouse');}}><Plus size={17}/> انبار جدید</button>:null):headerAction}/>
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="tabs-bar">{tabs.filter(t=>t.id!=='warehouses'||can('warehouses.read')).map(t=><button key={t.id} className={tab===t.id?'tab-active':''} onClick={()=>setTab(t.id)}>{t.label}<span>{t.id==='stock'?balances.length:t.id==='movements'?movements.length:warehouses.length}</span></button>)}</div>
    {tab==='stock'&&<DataTable columns={stockColumns} rows={balances} loading={loading} empty="هنوز مانده موجودی ثبت نشده است."/>}
    {tab==='movements'&&<DataTable columns={movementColumns} rows={movements} loading={loading} empty="گردش انباری ثبت نشده است."/>}
    {tab==='warehouses'&&<DataTable columns={warehouseColumns} rows={warehouses} loading={loading} empty="انباری تعریف نشده است."/>}
    <Modal open={['receipt','adjustment','transfer'].includes(modal)} onClose={()=>setModal('')} title={modal==='receipt'?'ثبت رسید انبار':modal==='adjustment'?'اصلاح موجودی':'انتقال بین انبارها'} description="هر عملیات با کلید یکتا ثبت می‌شود تا از ثبت تکراری جلوگیری شود." size="large">
      <form className="form-layout" onSubmit={saveOperation}>
        <FormField label="کالا" name="productId" value={form.productId} onChange={v=>change('productId',v)} options={productOptions} required/>
        <FormField label={modal==='transfer'?'انبار مبدأ':'انبار'} name="warehouseId" value={form.warehouseId} onChange={v=>change('warehouseId',v)} options={warehouseOptions} required/>
        {modal==='transfer'&&<FormField label="انبار مقصد" name="toWarehouseId" value={form.toWarehouseId} onChange={v=>change('toWarehouseId',v)} options={warehouseOptions.filter(w=>w.value!==form.warehouseId)} required/>}
        <FormField label={modal==='adjustment'?'تغییر مقدار (+ یا -)':'مقدار'} name={modal==='adjustment'?'quantityDelta':'quantity'} type="number" step="0.000001" value={modal==='adjustment'?form.quantityDelta:form.quantity} onChange={v=>change(modal==='adjustment'?'quantityDelta':'quantity',v)} required/>
        <FormField label="واحد" name="unitCode" value={form.unitCode} onChange={v=>change('unitCode',v)} options={unitOptions} required/>
        {modal==='receipt'&&<FormField label="بهای خرید هر واحد (ریال)" name="unitCostMinor" type="number" min="0" value={form.unitCostMinor} onChange={v=>change('unitCostMinor',v)}/>}
        <div className="form-full">
          {modal==='adjustment'&&<div className="adjustment-reason-picker">
            <span className="adjustment-reason-label">دلیل‌های آماده · برای افزودن به توضیحات انتخاب کنید</span>
            <div className="adjustment-reason-tags">
              {adjustmentReasonOptions.map(reason=><button key={reason} type="button" className={`adjustment-reason-tag${selectedAdjustmentReasons.includes(reason)?' selected':''}`} aria-pressed={selectedAdjustmentReasons.includes(reason)} onClick={()=>addAdjustmentReason(reason)}>{selectedAdjustmentReasons.includes(reason)?'✓ ':''}{reason}</button>)}
            </div>
          </div>}
          <FormField label="دلیل / توضیحات" name="reason" value={form.reason} onChange={v=>change('reason',v)} type="textarea" required={modal==='adjustment'}/>
        </div>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت عملیات'}</button></div>
      </form>
    </Modal>
    <Modal open={modal==='warehouse'} onClose={()=>setModal('')} title="تعریف انبار جدید" description="کد انبار باید در کسب‌وکار یکتا باشد.">
      <form className="form-layout" onSubmit={saveWarehouse}>
        <FormField label="کد انبار" name="warehouseCode" value={warehouseForm.code} onChange={v=>setWarehouseForm(f=>({...f,code:v}))} required/>
        <FormField label="نام انبار" name="warehouseName" value={warehouseForm.name} onChange={v=>setWarehouseForm(f=>({...f,name:v}))} required/>
        <div className="form-full"><FormField label="نشانی" name="warehouseAddress" value={warehouseForm.address} onChange={v=>setWarehouseForm(f=>({...f,address:v}))}/></div>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ذخیره...':'ذخیره انبار'}</button></div>
      </form>
    </Modal>
  </>;
}