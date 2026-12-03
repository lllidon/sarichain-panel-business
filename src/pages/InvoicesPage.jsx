import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Receipt, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney, getId, makeIdempotencyKey, statusLabel } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

const newLine = () => ({ productId:'', quantity:'1', unitCode:'', priceTierCode:'retail', discountMinor:'0' });

export default function InvoicesPage() {
  const { can } = useAuth();
  const [invoices,setInvoices]=useState([]);
  const [customers,setCustomers]=useState([]);
  const [warehouses,setWarehouses]=useState([]);
  const [products,setProducts]=useState([]);
  const [units,setUnits]=useState([]);
  const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [modal,setModal]=useState('');
  const [customerId,setCustomerId]=useState('');
  const [warehouseId,setWarehouseId]=useState('');
  const [lines,setLines]=useState([newLine()]);
  const [payment,setPayment]=useState({invoice:null,amountMinor:'',method:'cash',reference:''});
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [i,c,w,p,u]=await Promise.all([
        api.get(`/invoices?limit=100&search=${encodeURIComponent(search)}${status?`&status=${status}`:''}`),
        can('customers.read') ? api.get('/customers?limit=100') : Promise.resolve({items:[]}),
        can('warehouses.read') ? api.get('/warehouses') : Promise.resolve([]),
        can('catalog.read') ? api.get('/catalog/products?limit=100') : Promise.resolve({items:[]}),
        can('catalog.read') ? api.get('/units') : Promise.resolve([]),
      ]);
      setInvoices(i.items||[]);setCustomers(c.items||[]);setWarehouses(w||[]);setProducts(p.items||[]);setUnits(u||[]);setError('');
    }catch(err){setError(err.message);}
    finally{setLoading(false);}
  },[search,status,can]);
  useEffect(()=>{load();},[load]);

  const customerOptions=useMemo(()=>customers.filter(c=>c.isActive!==false).map(c=>({value:getId(c),label:c.displayName})),[customers]);
  const warehouseOptions=useMemo(()=>warehouses.filter(w=>w.isActive!==false).map(w=>({value:getId(w),label:w.name})),[warehouses]);
  const productOptions=useMemo(()=>products.map(p=>({value:getId(p),label:`${p.name} · ${p.sku}`})),[products]);
  const unitOptions=useMemo(()=>units.map(u=>({value:u.code,label:u.name})),[units]);

  function openCreate(){setCustomerId('');setWarehouseId(warehouseOptions[0]?.value||'');setLines([newLine()]);setError('');setModal('create');}
  function updateLine(index,key,value){
    setLines(current=>current.map((line,i)=>{
      if(i!==index)return line;
      const next={...line,[key]:value};
      if(key==='productId'){
        const product=products.find(p=>getId(p)===value);
        next.unitCode=product?.baseUnitCode||'';
      }
      return next;
    }));
  }

  function unitsForLine(line){
    const product=products.find(p=>getId(p)===line.productId);
    const codes=[product?.baseUnitCode,product?.secondaryUnitCode].filter(Boolean);
    return units.filter(unit=>codes.includes(unit.code)).map(unit=>({value:unit.code,label:unit.name}));
  }

  async function createInvoice(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      if(!can('invoices.create')||!can('warehouses.read'))throw new Error('برای ساخت فاکتور، مجوز ایجاد فاکتور و مشاهده انبار لازم است.');
      if(!customerId||!warehouseId||!lines.length)throw new Error('مشتری، انبار و حداقل یک ردیف کالا را انتخاب کنید.');
      const cart=await api.post('/carts',{customerId,warehouseId});
      const cartId=getId(cart);
      if(!cartId)throw new Error('سبد خرید از سرور دریافت نشد.');
      const current=await api.get(`/carts/${cartId}`);
      if(String(current.warehouseId)!==String(warehouseId))throw new Error('سبد باز این مشتری به انبار دیگری متصل است؛ ابتدا آن سبد را تعیین تکلیف کنید.');
      if((current.items||[]).length && !window.confirm(`این مشتری یک سبد باز با ${current.items.length} ردیف دارد. ردیف‌های قبلی نیز به فاکتور اضافه می‌شوند. ادامه می‌دهید؟`))return;
      for(const line of lines){
        if(!line.productId)throw new Error('کالای تمام ردیف‌ها را انتخاب کنید.');
        await api.post(`/carts/${cartId}/items`,{
          productId:line.productId,quantity:Number(line.quantity),unitCode:line.unitCode,
          priceTierCode:line.priceTierCode,discountMinor:Number(line.discountMinor||0),
        });
      }
      await api.post(`/carts/${cartId}/convert`,{}, {headers:{'Idempotency-Key':makeIdempotencyKey('invoice')}});
      setModal('');setSuccess('پیش‌نویس فاکتور از سبد خرید ایجاد شد. برای ثبت حسابداری، آن را صادر کنید.');await load();
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  }

  async function issue(row){
    if(!window.confirm(`فاکتور ${row.number} صادر شود؟ پس از صدور، موجودی انبار و سند حسابداری ثبت می‌شود.`))return;
    try{await api.post(`/invoices/${getId(row)}/issue`,{});setSuccess('فاکتور صادر شد و گردش موجودی و سند حسابداری ثبت شد.');await load();}
    catch(err){setError(err.message);}
  }
  async function voidDraft(row){
    if(!window.confirm(`پیش‌نویس ${row.number} باطل شود؟`))return;
    try{await api.post(`/invoices/${getId(row)}/void`,{});setSuccess('پیش‌نویس باطل شد.');await load();}
    catch(err){setError(err.message);}
  }
  function openPayment(row){setPayment({invoice:row,amountMinor:String(row.dueMinor||0),method:'cash',reference:''});setModal('payment');setError('');}
  async function savePayment(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      await api.post(`/invoices/${getId(payment.invoice)}/payments`,{
        amountMinor:Number(payment.amountMinor),method:payment.method,idempotencyKey:makeIdempotencyKey('payment'),
        ...(payment.reference?{reference:payment.reference}:{}),
      });
      setModal('');setSuccess('دریافت وجه ثبت شد.');await load();
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  }

  const columns=[
    {key:'number',label:'شماره فاکتور',render:r=><strong className="table-primary">{r.number}</strong>},
    {key:'customer',label:'مشتری',render:r=>r.customerSnapshot?.displayName||'—'},
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt)},
    {key:'total',label:'مبلغ کل',render:r=>formatMoney(r.totalMinor,r.currencyCode)},
    {key:'paid',label:'دریافتی',render:r=><span className="positive-text">{formatMoney(r.paidMinor,r.currencyCode)}</span>},
    {key:'due',label:'مانده',render:r=>formatMoney(r.dueMinor,r.currencyCode)},
    {key:'status',label:'وضعیت',render:r=><span className={`status-pill status-${r.status}`}>{statusLabel(r.status)}</span>},
    {key:'actions',label:'عملیات',render:r=><div className="row-actions">
      {r.status==='draft'&&can('invoices.issue')&&<button className="button button-small button-soft" onClick={()=>issue(r)}>صدور</button>}
      {['issued','partially_paid'].includes(r.status)&&can('payments.create')&&<button className="icon-button" title="ثبت دریافت وجه" onClick={()=>openPayment(r)}><Wallet size={16}/></button>}
      {r.status==='draft'&&can('invoices.issue')&&<button className="icon-button danger-hover" title="ابطال پیش‌نویس" onClick={()=>voidDraft(r)}>×</button>}
    </div>},
  ];

  return <>
    <PageHeader eyebrow="چرخه فروش" title="فاکتورها" description="از سبد خرید مشتری فاکتور بسازید، صادر کنید و دریافت وجه را ثبت کنید." actions={can('invoices.create') && can('warehouses.read') ? <button className="button button-primary" onClick={openCreate}><Plus size={17}/> فاکتور جدید</button> : null}/>
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="filter-row">
      <div className="filter-label"><Receipt size={18}/><span>دفتر فروش و فاکتورها</span></div>
      <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">همه وضعیت‌ها</option><option value="draft">پیش‌نویس</option><option value="issued">صادرشده</option><option value="partially_paid">پرداخت جزئی</option><option value="paid">تسویه‌شده</option><option value="void">باطل‌شده</option></select>
    </div>
    <DataTable columns={columns} rows={invoices} loading={loading} search={search} onSearch={setSearch} empty="فاکتوری برای نمایش وجود ندارد."/>
    <Modal open={modal==='create'} onClose={()=>setModal('')} title="ایجاد فاکتور جدید" description="سبد مشتری ایجاد و سپس به پیش‌نویس فاکتور تبدیل می‌شود." size="large">
      <form className="form-layout" onSubmit={createInvoice}>
        <FormField label="مشتری" name="invoiceCustomer" value={customerId} onChange={setCustomerId} options={customerOptions} required/>
        <FormField label="انبار خروج کالا" name="invoiceWarehouse" value={warehouseId} onChange={setWarehouseId} options={warehouseOptions} required/>
        <div className="form-full line-items-heading"><strong>اقلام فاکتور</strong><button type="button" className="button button-small button-soft" onClick={()=>setLines(v=>[...v,newLine()])}><Plus size={15}/> افزودن ردیف</button></div>
        {lines.map((line,index)=><div className="invoice-line form-full" key={index}>
          <div className="line-number">{index+1}</div>
          <FormField label="کالا" name={`product-${index}`} value={line.productId} onChange={v=>updateLine(index,'productId',v)} options={productOptions} required/>
          <FormField label="تعداد" name={`quantity-${index}`} type="number" min="0.000001" step="0.000001" value={line.quantity} onChange={v=>updateLine(index,'quantity',v)} required/>
          <FormField label="واحد" name={`unit-${index}`} value={line.unitCode} onChange={v=>updateLine(index,'unitCode',v)} options={unitsForLine(line)} required/>
          <FormField label="سطح قیمت" name={`tier-${index}`} value={line.priceTierCode} onChange={v=>updateLine(index,'priceTierCode',v)} options={[{value:'retail',label:'خرده‌فروشی'},{value:'wholesale',label:'عمده‌فروشی'},{value:'contract',label:'قراردادی'}]}/>
          <FormField label="تخفیف (ریال)" name={`discount-${index}`} type="number" min="0" value={line.discountMinor} onChange={v=>updateLine(index,'discountMinor',v)}/>
          {lines.length>1&&<button type="button" className="icon-button danger-hover remove-line" onClick={()=>setLines(v=>v.filter((_,i)=>i!==index))}>×</button>}
        </div>)}
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ساخت فاکتور...':'ساخت پیش‌نویس فاکتور'}</button></div>
      </form>
    </Modal>
    <Modal open={modal==='payment'} onClose={()=>setModal('')} title="ثبت دریافت وجه" description={payment.invoice? `فاکتور ${payment.invoice.number} · مانده ${formatMoney(payment.invoice.dueMinor,payment.invoice.currencyCode)}`:''}>
      <form className="form-layout" onSubmit={savePayment}>
        <FormField label="مبلغ دریافتی (ریال)" name="amountMinor" type="number" min="1" value={payment.amountMinor} onChange={v=>setPayment(p=>({...p,amountMinor:v}))} required/>
        <FormField label="روش پرداخت" name="method" value={payment.method} onChange={v=>setPayment(p=>({...p,method:v}))} options={[{value:'cash',label:'نقدی'},{value:'bank_transfer',label:'کارت به کارت / انتقال بانکی'},{value:'card',label:'کارت‌خوان'},{value:'cheque',label:'چک'},{value:'other',label:'سایر'}]} required/>
        <div className="form-full"><FormField label="شماره پیگیری / توضیحات" name="reference" value={payment.reference} onChange={v=>setPayment(p=>({...p,reference:v}))}/></div>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت دریافت وجه'}</button></div>
      </form>
    </Modal>
  </>;
}