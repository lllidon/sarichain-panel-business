import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Plus, Printer, Receipt, Wallet, Truck, Search, ChevronDown, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatNumber, getId, makeIdempotencyKey, statusLabel } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import '../styles/invoices.css';

const newLine = () => ({ rowId:makeIdempotencyKey('invoice-line'), productId:'', quantity:'1', unitCode:'kg', priceTierCode:'', discountMinor:'0' });
const newPurchaseLine = () => ({ productId:'', quantity:'1', unitCode:'kg', unitCostMinor:'' });
const priceTierLabels = { retail:'خرده‌فروشی', wholesale:'عمده‌فروشی', contract:'قراردادی' };

function parseTaxRateBps(value){
  const raw=String(value??'').trim();
  if(!/^(?:\d{1,2})(?:\.\d{1,2})?$/.test(raw))return null;
  const percent=Number(raw);
  if(!Number.isFinite(percent)||percent<0||percent>20)return null;
  return Math.round(percent*100);
}

const TAX_RATE_STORAGE_KEY='business.invoice.taxRatePercent';
const DEFAULT_TAX_PERCENT='10';
const marketplaceSlotLabels={morning:'۹ تا ۱۲',afternoon:'۱۲ تا ۱۵',evening:'۱۵ تا ۱۸'};
const marketplaceMethodLabels={economy:'ارسال اقتصادی',standard:'ارسال عادی',express:'ارسال سریع',urgent:'ارسال فوری',pickup_at_farm:'دریافت حضوری'};
const marketplacePriorityLabels={urgent:'فوری',high:'بالا',normal:'عادی',low:'اقتصادی'};
const marketplacePriorityOf=source=>{
  if(source?.customerDeliveryPreference?.priority)return source.customerDeliveryPreference.priority;
  const method=source?.customerDeliveryPreference?.method;
  return method==='urgent'?'urgent':method==='express'?'high':method==='economy'?'low':'normal';
};
const tehranToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

function readSavedTaxPercent(){
  try{
    if(typeof window==='undefined')return DEFAULT_TAX_PERCENT;
    const saved=window.localStorage.getItem(TAX_RATE_STORAGE_KEY);
    return parseTaxRateBps(saved)!==null?saved:DEFAULT_TAX_PERCENT;
  }catch{
    return DEFAULT_TAX_PERCENT;
  }
}

function normalizeProductSearch(value){
  return String(value??'').trim().toLocaleLowerCase('fa')
    .replace(/[يى]/g,'ی')
    .replace(/ك/g,'ک');
}

function normalizeDateDigits(value){
  return String(value??'')
    .replace(/[۰-۹]/g,digit=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g,digit=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[.\-]/g,'/')
    .trim();
}

function jalaliDateToGregorianKey(value){
  const normalized=normalizeDateDigits(value);
  if(!normalized)return null;
  const match=normalized.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if(!match)return null;
  const jy=Number(match[1]);
  const jm=Number(match[2]);
  const jd=Number(match[3]);
  if(jy<1300||jy>1500||jm<1||jm>12||jd<1||jd>31)return null;

  const jalaliYear=jy+1595;
  let days=-355668+(365*jalaliYear)+Math.floor(jalaliYear/33)*8
    +Math.floor(((jalaliYear%33)+3)/4)+jd
    +(jm<7?(jm-1)*31:((jm-7)*30+186));
  let gy=400*Math.floor(days/146097);
  days%=146097;
  if(days>36524){
    gy+=100*Math.floor(--days/36524);
    days%=36524;
    if(days>=365)days++;
  }
  gy+=4*Math.floor(days/1461);
  days%=1461;
  if(days>365){
    gy+=Math.floor((days-1)/365);
    days=(days-1)%365;
  }
  let gd=days+1;
  const leap=gy%4===0&&(gy%100!==0||gy%400===0);
  const monthDays=[0,31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  let gm=1;
  while(gm<=12&&gd>monthDays[gm]){
    gd-=monthDays[gm];
    gm++;
  }
  if(gm>12)return null;

  const date=new Date(Date.UTC(gy,gm-1,gd,12));
  const parts=new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn',{
    timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit',
  }).formatToParts(date);
  const parsed=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  if(Number(parsed.year)!==jy||Number(parsed.month)!==jm||Number(parsed.day)!==jd)return null;
  return [gy,String(gm).padStart(2,'0'),String(gd).padStart(2,'0')].join('-');
}

function gregorianDateKey(value){
  if(!value)return null;
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return null;
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit',
  }).formatToParts(date);
  const parsed=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return [parsed.year,parsed.month,parsed.day].join('-');
}

const JALALI_MONTH_NAMES=[
  'فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور',
  'مهر','آبان','آذر','دی','بهمن','اسفند',
];
const JALALI_WEEK_DAYS=['ش','ی','د','س','چ','پ','ج'];
const persianDigits=value=>String(value).replace(/\\d/g,digit=>'۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

function getTehranJalaliParts(date){
  const parts=new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn',{
    timeZone:'Asia/Tehran',year:'numeric',month:'numeric',day:'numeric',
  }).formatToParts(date);
  const read=type=>Number(parts.find(part=>part.type===type)?.value);
  return {year:read('year'),month:read('month'),day:read('day')};
}

function parseJalaliDate(value){
  const normalized=normalizeDateDigits(value);
  const match=normalized.match(/^(\\d{4})\\/(\\d{1,2})\\/(\\d{1,2})$/);
  if(!match||!jalaliDateToGregorianKey(normalized))return null;
  return {year:Number(match[1]),month:Number(match[2]),day:Number(match[3])};
}

function jalaliMonthCells(year,month){
  const firstKey=jalaliDateToGregorianKey(
    String(year).padStart(4,'0')+'/'+String(month).padStart(2,'0')+'/01'
  );
  if(!firstKey)return [];
  const nextYear=month===12?year+1:year;
  const nextMonth=month===12?1:month+1;
  const nextKey=jalaliDateToGregorianKey(
    String(nextYear).padStart(4,'0')+'/'+String(nextMonth).padStart(2,'0')+'/01'
  );
  if(!nextKey)return [];
  const [firstYear,firstMonth,firstDay]=firstKey.split('-').map(Number);
  const [nextGregorianYear,nextGregorianMonth,nextGregorianDay]=nextKey.split('-').map(Number);
  const firstDate=Date.UTC(firstYear,firstMonth-1,firstDay,12);
  const nextDate=Date.UTC(nextGregorianYear,nextGregorianMonth-1,nextGregorianDay,12);
  const dayCount=Math.round((nextDate-firstDate)/86400000);
  const saturdayOffset=(new Date(firstDate).getUTCDay()+1)%7;
  return [
    ...Array(saturdayOffset).fill(null),
    ...Array.from({length:dayCount},(_,index)=>index+1),
  ];
}

function JalaliDateInput({label,value,onChange}){
  const rootRef=useRef(null);
  const [open,setOpen]=useState(false);
  const [view,setView]=useState(()=>{
    const selected=parseJalaliDate(value);
    return selected||getTehranJalaliParts(new Date());
  });
  const selected=parseJalaliDate(value);
  const today=getTehranJalaliParts(new Date());
  const todayKey=String(today.year)+'/'+String(today.month).padStart(2,'0')+'/'+String(today.day).padStart(2,'0');
  const selectedKey=selected
    ? String(selected.year)+'/'+String(selected.month).padStart(2,'0')+'/'+String(selected.day).padStart(2,'0')
    : '';
  const cells=useMemo(()=>jalaliMonthCells(view.year,view.month),[view.year,view.month]);

  useEffect(()=>{
    if(!open)return undefined;
    const closeOnOutsidePointer=event=>{
      if(!rootRef.current?.contains(event.target))setOpen(false);
    };
    const closeOnEscape=event=>{
      if(event.key==='Escape')setOpen(false);
    };
    document.addEventListener('pointerdown',closeOnOutsidePointer);
    document.addEventListener('keydown',closeOnEscape);
    return ()=>{
      document.removeEventListener('pointerdown',closeOnOutsidePointer);
      document.removeEventListener('keydown',closeOnEscape);
    };
  },[open]);

  useEffect(()=>{
    if(selected)setView({year:selected.year,month:selected.month});
  },[value]);

  function moveMonth(delta){
    setView(current=>{
      let year=current.year;
      let month=current.month+delta;
      if(month<1){month=12;year--;}
      if(month>12){month=1;year++;}
      return {year,month};
    });
  }

  function chooseDay(day){
    const raw=String(view.year).padStart(4,'0')+'/'+String(view.month).padStart(2,'0')+'/'+String(day).padStart(2,'0');
    onChange(persianDigits(raw));
    setOpen(false);
  }

  return <div className="marketplace-order-filter-field jalali-date-filter" ref={rootRef}>
    <span>{label}</span>
    <button
      type="button"
      className="jalali-date-trigger"
      aria-label={label+'؛ '+(value||'انتخاب تاریخ')}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={()=>setOpen(current=>!current)}
    >
      <CalendarDays size={16}/>
      <span>{value||'انتخاب تاریخ'}</span>
    </button>
    {open&&<div className="jalali-calendar-popover" role="dialog" aria-label={'تقویم '+label}>
      <div className="jalali-calendar-header">
        <button type="button" aria-label="ماه قبل" onClick={()=>moveMonth(-1)}><ChevronRight size={17}/></button>
        <strong>{JALALI_MONTH_NAMES[view.month-1]} {persianDigits(view.year)}</strong>
        <button type="button" aria-label="ماه بعد" onClick={()=>moveMonth(1)}><ChevronLeft size={17}/></button>
      </div>
      <div className="jalali-calendar-grid jalali-calendar-weekdays">
        {JALALI_WEEK_DAYS.map((day,index)=><span key={index}>{day}</span>)}
      </div>
      <div className="jalali-calendar-grid jalali-calendar-days">
        {cells.map((day,index)=>day===null
          ? <span className="jalali-calendar-empty" key={'empty-'+index}/>
          : <button
              type="button"
              key={day}
              className={[
                day===selected?.day&&view.month===selected.month&&view.year===selected.year?'is-selected':'',
                day===today.day&&view.month===today.month&&view.year===today.year?'is-today':'',
              ].filter(Boolean).join(' ')}
              aria-pressed={day===selected?.day&&view.month===selected.month&&view.year===selected.year}
              onClick={()=>chooseDay(day)}
            >{persianDigits(day)}</button>
        )}
      </div>
      <div className="jalali-calendar-footer">
        <button type="button" onClick={()=>{
          setView({year:today.year,month:today.month});
          chooseDay(today.day);
        }}>امروز</button>
        {value&&<button type="button" onClick={()=>{onChange('');setOpen(false);}}>پاک‌کردن</button>}
      </div>
    </div>}
  </div>;
}

function productSearchLabel(product){
  return [product?.name,product?.sku].filter(Boolean).join(' · ');
}

function InvoiceProductSearch({name,value,onChange,products,required=false}){
  const rootRef=useRef(null);
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const [activeIndex,setActiveIndex]=useState(0);
  const selectedProduct=products.find(product=>getId(product)===value);
  const selectedLabel=productSearchLabel(selectedProduct);

  useEffect(()=>{
    if(!open){
      setQuery(selectedLabel);
      setActiveIndex(0);
    }
  },[open,selectedLabel]);

  useEffect(()=>{
    if(!open)return undefined;
    function closeOnOutsidePointer(event){
      if(!rootRef.current?.contains(event.target))setOpen(false);
    }
    document.addEventListener('pointerdown',closeOnOutsidePointer);
    return ()=>document.removeEventListener('pointerdown',closeOnOutsidePointer);
  },[open]);

  const filteredProducts=useMemo(()=>{
    const term=normalizeProductSearch(query);
    const matches=term
      ? products.filter(product=>normalizeProductSearch([
          product.name,product.sku,product.code,product.barcode,
        ].filter(Boolean).join(' ')).includes(term))
      : products;
    return matches.slice(0,10);
  },[products,query]);

  function chooseProduct(product){
    onChange(getId(product));
    setQuery(productSearchLabel(product));
    setOpen(false);
    setActiveIndex(0);
  }

  function handleKeyDown(event){
    if(event.key==='ArrowDown'){
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index=>Math.min(index<0?0:index+1,Math.max(0,filteredProducts.length-1)));
    }else if(event.key==='ArrowUp'){
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index=>Math.max(0,index-1));
    }else if(event.key==='Enter'&&open&&filteredProducts.length){
      event.preventDefault();
      chooseProduct(filteredProducts[activeIndex>=0?activeIndex:0]);
    }else if(event.key==='Escape'&&open){
      event.preventDefault();
      setOpen(false);
    }
  }

  return <label className="form-field invoice-product-search" htmlFor={name} ref={rootRef}>
    <span>کالا{required&&<i> *</i>}</span>
    <div className="invoice-product-search-control">
      <Search size={16} aria-hidden="true"/>
      <input
        id={name}
        name={name}
        type="text"
        value={query}
        placeholder="جستجوی نام یا کد کالا..."
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={name+'-results'}
        aria-activedescendant={open&&activeIndex>=0?name+'-option-'+activeIndex:undefined}
        aria-required={required}
        required={required&&!value}
        onFocus={()=>{
          if(value)setQuery('');
          setActiveIndex(-1);
          setOpen(true);
        }}
        onChange={event=>{
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
          if(value)onChange('');
        }}
        onKeyDown={handleKeyDown}
        onBlur={event=>{if(!rootRef.current?.contains(event.relatedTarget))setOpen(false);}}
      />
    </div>
    {open&&<div className="invoice-product-search-menu" id={name+'-results'} role="listbox">
      {filteredProducts.length
        ? filteredProducts.map((product,index)=><button
            type="button"
            key={getId(product)}
            id={name+'-option-'+index}
            role="option"
            aria-selected={value===getId(product)||activeIndex===index}
            className={activeIndex===index?'invoice-product-search-option active':'invoice-product-search-option'}
            onMouseEnter={()=>setActiveIndex(index)}
            onClick={()=>chooseProduct(product)}
          >
            <span className="invoice-product-search-option-name">{product.name}</span>
            <small>{product.sku||product.code||'بدون کد'}</small>
          </button>)
        : <div className="invoice-product-search-empty">کالایی با این نام یا کد پیدا نشد.</div>}
      {filteredProducts.length>0&&<div className="invoice-product-search-count">
        {filteredProducts.length===10?'۱۰ نتیجه نخست':'نمایش '+filteredProducts.length+' کالا'}
      </div>}
    </div>}
  </label>;
}

export default function InvoicesPage() {
  const { can } = useAuth();
  const [invoiceView,setInvoiceView]=useState(()=>can('invoices.read')?'sales':'purchase');
  const [invoices,setInvoices]=useState([]);
  const [purchaseInvoices,setPurchaseInvoices]=useState([]);
  const [purchaseStatus,setPurchaseStatus]=useState('');
  const [purchaseForm,setPurchaseForm]=useState({supplierName:'',supplierInvoiceNumber:'',warehouseId:'',notes:''});
  const [purchaseLines,setPurchaseLines]=useState([newPurchaseLine()]);
  const [purchaseIdempotencyKey,setPurchaseIdempotencyKey]=useState(()=>makeIdempotencyKey('purchase'));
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
  const [taxPercent,setTaxPercent]=useState(readSavedTaxPercent);
  const [inventoryBalances,setInventoryBalances]=useState([]);
  const [inventoryLoading,setInventoryLoading]=useState(false);
  const [inventoryError,setInventoryError]=useState('');
  const [payment,setPayment]=useState({invoice:null,amountMinor:'',method:'cash',reference:''});
  const [saving,setSaving]=useState(false);
  const [processingInvoiceId,setProcessingInvoiceId]=useState('');
  const [invoiceDetails,setInvoiceDetails]=useState(null);
  const [detailsLoading,setDetailsLoading]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [syncDiagnostics,setSyncDiagnostics]=useState(null);
  const [syncPanelOpen,setSyncPanelOpen]=useState(false);
  const [marketplaceFilters,setMarketplaceFilters]=useState({dateFrom:'',dateTo:'',invoiceNumber:'',status:'',customer:''});
  const [salesFilters,setSalesFilters]=useState({dateFrom:'',dateTo:'',invoiceNumber:'',customer:''});
  const [traceOrderNumber,setTraceOrderNumber]=useState('');
  const [traceDetails,setTraceDetails]=useState(null);
  const [traceLoading,setTraceLoading]=useState(false);
  const [marketplaceAcceptance,setMarketplaceAcceptance]=useState({invoice:null,loadingDate:'',loadingSlot:'morning'});

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [i,c,w,p,u,pi,sd]=await Promise.all([
        can('invoices.read') ? api.get(`/invoices?limit=100&search=${encodeURIComponent(search)}${status?`&status=${status}`:''}`) : Promise.resolve({items:[]}),
        can('customers.read') ? api.get('/customers?limit=100') : Promise.resolve({items:[]}),
        can('warehouses.read') ? api.get('/warehouses') : Promise.resolve([]),
        can('catalog.read') ? api.get('/catalog/products?limit=100') : Promise.resolve({items:[]}),
        can('catalog.read') ? api.get('/units') : Promise.resolve([]),
        can('procurement.manage') ? api.get('/procurement/purchase-invoices?limit=100&search='+encodeURIComponent(search)+(purchaseStatus?'&status='+purchaseStatus:'')) : Promise.resolve({items:[]}),
        can('invoices.read') ? api.get('/marketplace-orders/diagnostics').catch(()=>null) : Promise.resolve(null),
      ]);
      setInvoices(i.items||[]);setPurchaseInvoices(pi.items||[]);setCustomers(c.items||[]);setWarehouses(w||[]);setProducts(p.items||[]);setUnits(u||[]);setSyncDiagnostics(sd);setError('');
    }catch(err){setError(err.message);}
    finally{setLoading(false);}
  },[search,status,purchaseStatus,can]);
  useEffect(()=>{load();},[load]);

  async function traceMarketplaceOrder(event){
    event.preventDefault();
    const orderNumber=traceOrderNumber.trim();
    if(!/^[a-zA-Z0-9-]{1,80}$/.test(orderNumber)){
      setError('شماره سفارش را به‌درستی وارد کنید.');
      return;
    }
    setTraceLoading(true);
    setTraceDetails(null);
    setError('');
    try{
      const result=await api.get('/marketplace-orders/diagnostics?orderNumber='+encodeURIComponent(orderNumber));
      setTraceDetails(result);
    }catch(err){
      setError(err.message||'ردیابی سفارش ناموفق بود.');
    }finally{
      setTraceLoading(false);
    }
  }

  useEffect(()=>{
    if(modal!=='create'||!warehouseId||!can('inventory.read')){
      setInventoryBalances([]);
      setInventoryLoading(false);
      setInventoryError('');
      return undefined;
    }
    let active=true;
    setInventoryLoading(true);
    setInventoryError('');
    api.get(`/inventory/balances?warehouseId=${encodeURIComponent(warehouseId)}`)
      .then(rows=>{if(active)setInventoryBalances(Array.isArray(rows)?rows:[]);})
      .catch(err=>{if(active){setInventoryBalances([]);setInventoryError(err.message||'دریافت موجودی ناموفق بود.');}})
      .finally(()=>{if(active)setInventoryLoading(false);});
    return ()=>{active=false;};
  },[modal,warehouseId,can]);

  const customerOptions=useMemo(()=>customers.filter(c=>c.isActive!==false).map(c=>({value:getId(c),label:c.displayName})),[customers]);
  const warehouseOptions=useMemo(()=>warehouses.filter(w=>w.isActive!==false).map(w=>({value:getId(w),label:w.name})),[warehouses]);
  const productOptions=useMemo(()=>products.map(p=>({value:getId(p),label:`${p.name} · ${p.sku}`})),[products]);
  const unitOptions=useMemo(()=>{
    const options=units.map(u=>({value:u.code,label:u.name}));
    if(!options.some(unit=>unit.value==='kg'))options.unshift({value:'kg',label:'کیلوگرم'});
    return options;
  },[units]);

  function updateTaxPercent(value){
    setTaxPercent(value);
    if(parseTaxRateBps(value)!==null){
      try{window.localStorage.setItem(TAX_RATE_STORAGE_KEY,value);}catch{}
    }
  }

  function openCreate(){setCustomerId('');setWarehouseId(warehouseOptions[0]?.value||'');setLines([newLine()]);setTaxPercent(readSavedTaxPercent());setError('');setModal('create');}
  function openPurchaseCreate(){
    setPurchaseForm({supplierName:'',supplierInvoiceNumber:'',warehouseId:warehouseOptions[0]?.value||'',notes:''});
    setPurchaseLines([newPurchaseLine()]);
    setPurchaseIdempotencyKey(makeIdempotencyKey('purchase'));
    setError('');
    setModal('purchase-create');
  }
  function updatePurchaseLine(index,key,value){
    setPurchaseLines(current=>current.map((line,i)=>{
      if(i!==index)return line;
      const next={...line,[key]:value};
      if(key==='productId'){
        const product=products.find(item=>getId(item)===value);
        next.unitCode=product?.baseUnitCode||'kg';
      }
      return next;
    }));
  }
  function purchaseUnitsForLine(line){
    const product=products.find(item=>getId(item)===line.productId);
    const codes=[product?.baseUnitCode||'kg',product?.secondaryUnitCode].filter(Boolean);
    const options=units.filter(unit=>codes.includes(unit.code)).map(unit=>({value:unit.code,label:unit.name}));
    if(codes.includes('kg')&&!options.some(unit=>unit.value==='kg'))options.unshift({value:'kg',label:'کیلوگرم'});
    return options;
  }
  function updateLine(index,key,value){
    setLines(current=>current.map((line,i)=>{
      if(i!==index)return line;
      const next={...line,[key]:value};
      if(key==='productId'){
        const product=products.find(p=>getId(p)===value);
        next.unitCode=product?.baseUnitCode||'kg';
        const availableTiers=(product?.prices||[]).map(price=>price.tierCode);
        next.priceTierCode=availableTiers.includes(line.priceTierCode)
          ? line.priceTierCode
          : (availableTiers[0]||'');
      }
      return next;
    }));
  }

  function updateIntegerLine(index,key,value){
    if(value!==''&&(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))))return;
    updateLine(index,key,value);
  }

  function unitsForLine(line){
    const product=products.find(p=>getId(p)===line.productId);
    const codes=[product?.baseUnitCode||'kg',product?.secondaryUnitCode].filter(Boolean);
    const options=units.filter(unit=>codes.includes(unit.code)).map(unit=>({value:unit.code,label:unit.name}));
    if(codes.includes('kg')&&!options.some(unit=>unit.value==='kg'))options.unshift({value:'kg',label:'کیلوگرم'});
    return options;
  }


  function unitFactor(product,unitCode){
    if(!product||!unitCode)return 0;
    if(unitCode===product.baseUnitCode)return 1;
    if(unitCode===product.secondaryUnitCode){
      const numerator=Number(product.secondaryToBaseNumerator);
      const denominator=Number(product.secondaryToBaseDenominator);
      return numerator>0&&denominator>0?numerator/denominator:0;
    }
    return 0;
  }
  function lineUnitPrice(line){
    const product=products.find(p=>getId(p)===line.productId);
    const tier=product?.prices?.find(price=>price.tierCode===line.priceTierCode);
    const factor=unitFactor(product,line.unitCode);
    if(!tier||!factor)return null;
    return Math.round(Number(tier.amountMinor)*factor);
  }
  function lineStock(line){
    const product=products.find(p=>getId(p)===line.productId);
    if(!product)return null;
    const factor=unitFactor(product,line.unitCode);
    const balance=inventoryBalances.find(item=>
      String(item.productId)===String(line.productId)&&String(item.warehouseId)===String(warehouseId)
    );
    const availableBase=Number(balance?.quantityBase||0);
    const requestedBase=lines.reduce((sum,current)=>{
      if(String(current.productId)!==String(line.productId))return sum;
      return sum+(Number(current.quantity)||0)*unitFactor(product,current.unitCode);
    },0);
    return {
      availableBase,
      availableSelected:factor>0?availableBase/factor:availableBase,
      requestedBase,
      shortage:requestedBase>availableBase+0.000001,
    };
  }
  function tierOptionsForLine(line){
    const product=products.find(p=>getId(p)===line.productId);
    return (product?.prices||[]).map(price=>({
      value:price.tierCode,
      label:priceTierLabels[price.tierCode]||price.tierCode,
    }));
  }
  function renderQuantityStock(line){
    if(!line.productId)return null;
    const stock=lineStock(line);
    const unitName=units.find(unit=>unit.code===line.unitCode)?.name||line.unitCode||'';
    const hasAccess=can('inventory.read')&&Boolean(warehouseId);
    const shortage=Boolean(stock?.shortage&&hasAccess&&!inventoryLoading&&!inventoryError);
    const value=inventoryLoading?'…':inventoryError?'؟':!hasAccess?'—':formatNumber(stock?.availableSelected??0,3);
    return <small
      className={`invoice-quantity-stock${shortage?' invoice-quantity-stock-warning':''}`}
      title={`موجودی در انبار انتخاب‌شده: ${value} ${unitName}`}
    >({value})</small>;
  }

  function renderUnitConversion(line){
    if(!line.productId||!line.unitCode)return null;
    const product=products.find(p=>getId(p)===line.productId);
    if(!product)return null;
    const factor=unitFactor(product,line.unitCode);
    if(line.unitCode===product.baseUnitCode)return 'واحد پایه';
    if(!(factor>0))return '—';
    const unitName=units.find(unit=>unit.code===line.unitCode)?.name||line.unitCode;
    const baseUnitName=units.find(unit=>unit.code===product.baseUnitCode)?.name||product.baseUnitCode;
    return `۱ ${unitName} = ${formatNumber(factor,6)} ${baseUnitName}`;
  }

  function renderUnitPrice(line){
    if(!line.productId)return null;
    const product=products.find(p=>getId(p)===line.productId);
    if(!product)return null;
    const price=lineUnitPrice(line);
    const currencyCode=product.currencyCode||'IRR';
    return <span className={`invoice-unit-price-tag${price===null?' invoice-unit-price-missing':''}`}>
      {price===null?'قیمت تعریف نشده':formatMoney(price,currencyCode)}
    </span>;
  }

  const cartSummary=useMemo(()=>{
    const parsedTaxRateBps=parseTaxRateBps(taxPercent);
    const taxRateBps=parsedTaxRateBps??0;
    const totals=lines.reduce((sum,line)=>{
      const price=lineUnitPrice(line);
      const quantity=Number(line.quantity)||0;
      const gross=price===null?0:Math.round(quantity*price);
      const discount=Math.min(gross,Math.max(0,Number(line.discountMinor)||0));
      const taxableAmount=gross-discount;
      const lineTax=Math.round(taxableAmount*taxRateBps/10000);
      return {
        quantity:sum.quantity+quantity,
        gross:sum.gross+gross,
        discount:sum.discount+discount,
        tax:sum.tax+lineTax,
        pricedLines:sum.pricedLines+(line.productId&&price!==null?1:0),
      };
    },{quantity:0,gross:0,discount:0,tax:0,pricedLines:0});
    const net=totals.gross-totals.discount;
    const currencyCode=products.find(product=>lines.some(line=>line.productId===getId(product)))?.currencyCode||'IRR';
    return {
      ...totals,
      net,
      taxRateBps,
      taxRateValid:parsedTaxRateBps!==null,
      total:net+totals.tax,
      currencyCode,
    };
  },[lines,products,taxPercent]);

  async function createInvoice(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      if(!can('invoices.create')||!can('warehouses.read'))throw new Error('برای ساخت فاکتور، مجوز ایجاد فاکتور و مشاهده انبار لازم است.');
      if(!customerId||!warehouseId||!lines.length)throw new Error('مشتری، انبار و حداقل یک ردیف کالا را انتخاب کنید.');
      if(lines.some(line=>!line.productId))throw new Error('کالای تمام ردیف‌ها را انتخاب کنید.');
      if(lines.some(line=>!Number.isSafeInteger(Number(line.quantity))||Number(line.quantity)<1))throw new Error('تعداد هر کالا باید عدد صحیح و حداقل ۱ باشد.');
      if(lines.some(line=>!Number.isSafeInteger(Number(line.discountMinor||0))||Number(line.discountMinor||0)<0))throw new Error('تخفیف هر ردیف باید عدد صحیح و غیرمنفی باشد.');
      if(lines.some(line=>lineUnitPrice(line)===null))throw new Error('برای تمام کالاها باید سطح قیمت دارای قیمت تعریف‌شده انتخاب شود.');
      const taxRateBps=parseTaxRateBps(taxPercent);
      if(taxRateBps===null)throw new Error('نرخ مالیات باید عددی بین صفر تا ۲۰ درصد و حداکثر با دو رقم اعشار باشد.');
      const cart=await api.post('/carts',{customerId,warehouseId,taxRateBps});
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

  const purchaseSummary=useMemo(()=>{
    let pricedSubtotal=0;
    let pricedItemCount=0;
    let unpricedItemCount=0;
    let quantity=0;
    for(const line of purchaseLines){
      if(!line.productId)continue;
      quantity+=Number(line.quantity)||0;
      const price=String(line.unitCostMinor??'').trim();
      if(price&&Number.isSafeInteger(Number(price))&&Number(price)>0){
        const lineTotal=Math.round((Number(line.quantity)||0)*Number(price));
        pricedSubtotal+=lineTotal;
        pricedItemCount+=1;
      }else{
        unpricedItemCount+=1;
      }
    }
    const currencyCode=products.find(product=>purchaseLines.some(line=>line.productId===getId(product)))?.currencyCode||'IRR';
    return {pricedSubtotal,pricedItemCount,unpricedItemCount,quantity,currencyCode};
  },[purchaseLines,products]);

  async function createPurchaseInvoice(event){
    event.preventDefault();setSaving(true);setError('');
    try{
      if(!can('procurement.manage')||!can('inventory.write'))throw new Error('برای ثبت فاکتور خرید و ورود کالا به انبار، مجوز تدارکات و ثبت گردش موجودی لازم است.');
      if(!purchaseForm.supplierName.trim()||purchaseForm.supplierName.trim().length<2)throw new Error('نام تأمین‌کننده را وارد کنید.');
      if(!purchaseForm.warehouseId)throw new Error('انبار مقصد را انتخاب کنید.');
      if(!purchaseLines.length||purchaseLines.some(line=>!line.productId||!line.unitCode))throw new Error('کالا و واحد تمام ردیف‌ها را انتخاب کنید.');
      if(purchaseLines.some(line=>!Number.isFinite(Number(line.quantity))||Number(line.quantity)<=0))throw new Error('مقدار هر کالا باید بیشتر از صفر باشد.');
      if(purchaseLines.some(line=>String(line.unitCostMinor??'').trim()!==''&&(!Number.isSafeInteger(Number(line.unitCostMinor))||Number(line.unitCostMinor)<1)))throw new Error('قیمت خرید باید عدد صحیح و بزرگ‌تر از صفر باشد یا خالی بماند.');
      const created=await api.post('/procurement/purchase-invoices',{
        supplierName:purchaseForm.supplierName.trim(),
        ...(purchaseForm.supplierInvoiceNumber.trim()?{supplierInvoiceNumber:purchaseForm.supplierInvoiceNumber.trim()}:{}),
        warehouseId:purchaseForm.warehouseId,
        items:purchaseLines.map(line=>({
          productId:line.productId,
          quantity:Number(line.quantity),
          unitCode:line.unitCode,
          ...(String(line.unitCostMinor??'').trim()!==''?{unitCostMinor:Number(line.unitCostMinor)}:{}),
        })),
        idempotencyKey:purchaseIdempotencyKey,
        ...(purchaseForm.notes.trim()?{notes:purchaseForm.notes.trim()}:{}),
      });
      const purchaseId=getId(created);
      if(!purchaseId)throw new Error('فاکتور خرید از سرور دریافت نشد.');
      setModal('');
      let receiveErrorMessage='';
      try{
        await api.post('/procurement/purchase-invoices/'+purchaseId+'/receive',{});
        setSuccess('فاکتور خرید '+created.number+' ثبت شد و کالاها به انبار اضافه شدند.');
        setError('');
      }catch(receiveError){
        setSuccess('فاکتور خرید '+created.number+' ذخیره شد؛ ورود به انبار کامل نشده است. از فهرست فاکتورهای خرید، ورود به انبار را دوباره اجرا کنید.');
        receiveErrorMessage=receiveError.message||'ورود کالا به انبار ناموفق بود.';
      }
      await load();
      if(receiveErrorMessage)setError(receiveErrorMessage);
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  }

  async function receivePurchaseInvoice(row){
    const purchaseId=getId(row);
    if(!window.confirm('اقلام فاکتور خرید '+row.number+' به موجودی انبار اضافه شوند؟ عملیات ورود با کلید یکتا انجام می‌شود و در تلاش مجدد دوباره ثبت نخواهد شد.'))return;
    setProcessingInvoiceId(purchaseId);setError('');
    try{
      await api.post('/procurement/purchase-invoices/'+purchaseId+'/receive',{});
      setSuccess('اقلام فاکتور خرید '+row.number+' با موفقیت وارد انبار شدند.');
      await load();
    }catch(err){await load();setError(err.message);}
    finally{setProcessingInvoiceId('');}
  }

  async function issue(row){
    const retry=row.status==='issuing';
    const prompt=retry
      ? `صدور فاکتور ${row.number} مجدداً تلاش شود؟ گردش‌های ثبت‌شده قبلی تکرار نخواهند شد.`
      : `فاکتور ${row.number} صادر شود؟ پس از صدور، موجودی انبار و سند حسابداری ثبت می‌شود.`;
    if(!window.confirm(prompt))return;
    const invoiceId=getId(row);
    setProcessingInvoiceId(invoiceId);
    setError('');
    try{
      await api.post(`/invoices/${invoiceId}/issue`,{});
      setSuccess(retry?'صدور مجدد فاکتور با موفقیت تکمیل شد.':'فاکتور صادر شد و گردش موجودی و سند حسابداری ثبت شد.');
      await load();
    }catch(err){setError(err.message);}
    finally{setProcessingInvoiceId('');}
  }
  async function voidDraft(row){
    if(!window.confirm(`پیش‌نویس ${row.number} باطل شود؟`))return;
    try{await api.post(`/invoices/${getId(row)}/void`,{});setSuccess('پیش‌نویس باطل شد.');await load();}
    catch(err){setError(err.message);}
  }
  async function openInvoiceDetails(row){
    setInvoiceDetails(null);
    setDetailsLoading(true);
    setError('');
    setModal('print');
    try{
      const detail=await api.get(`/invoices/${getId(row)}`);
      setInvoiceDetails(detail);
    }catch(err){setError(err.message);}
    finally{setDetailsLoading(false);}
  }
  function closeInvoiceDetails(){
    setModal('');
    setInvoiceDetails(null);
  }
  function invoiceUnitName(code){
    return units.find(unit=>unit.code===code)?.name||code||'—';
  }
  const paymentMethodLabels={
    cash:'نقدی',
    bank_transfer:'انتقال بانکی',
    card:'کارت‌خوان',
    cheque:'چک',
    other:'سایر',
    dehaat_escrow:'تسویه از حساب امانی دهات',
  };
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

  function openMarketplaceAcceptance(row){
    const preference=row.marketplaceSource?.customerDeliveryPreference||{};
    const today=tehranToday();
    const requestedDate=String(preference.dispatchDate||'');
    setMarketplaceAcceptance({
      invoice:row,
      loadingDate:requestedDate&&requestedDate>=today?requestedDate:today,
      loadingSlot:preference.slot||'morning',
    });
    setError('');
    setModal('marketplace-accept');
  }

  async function updateMarketplaceFulfillment(row,target,schedule){
    const invoiceId=getId(row);
    const orderId=String(row.marketplaceSource?.orderId||'');
    if(!orderId)return false;
    setProcessingInvoiceId(invoiceId);
    setError('');
    setSuccess('');
    try{
      await api.patch('/marketplace-orders/'+encodeURIComponent(orderId)+'/fulfillment',{
        status:target,
        ...(target==='accepted'&&schedule? schedule : {}),
      });
      const wasAccepted=row.marketplaceSource?.fulfillmentStatus==='accepted';
      setSuccess(target==='accepted'?(wasAccepted?'زمان بارگیری سفارش ثبت شد.':'سفارش تأیید شد و زمان بارگیری ثبت شد.'):target==='preparing'?'آماده‌سازی سفارش آغاز شد.':'سفارش برای دریافت راننده آماده شد.');
      await load();
      return true;
    }catch(err){
      setError(err.message||'به‌روزرسانی وضعیت سفارش ناموفق بود.');
      return false;
    }finally{
      setProcessingInvoiceId('');
    }
  }

  async function confirmMarketplaceAcceptance(event){
    event.preventDefault();
    const row=marketplaceAcceptance.invoice;
    if(!row||!marketplaceAcceptance.loadingDate||!marketplaceAcceptance.loadingSlot)return;
    const saved=await updateMarketplaceFulfillment(row,'accepted',{
      loadingDate:marketplaceAcceptance.loadingDate,
      loadingSlot:marketplaceAcceptance.loadingSlot,
    });
    if(saved)setModal('');
  }

  const marketplaceStatusLabel=(source)=>{
    if(source?.settlementStatus==='settled')return 'تسویه‌شده';
    const status=source?.fulfillmentStatus||'pending';
    return ({
      pending:'در انتظار تأیید کسب‌وکار',
      accepted:'تأییدشده · در انتظار آماده‌سازی',
      preparing:'در حال آماده‌سازی',
      ready:'آماده بارگیری · در انتظار راننده',
      handed_over:'تحویل راننده · در حال ارسال',
      completed:'تحویل نهایی · در انتظار تسویه',
    })[status]||status;
  };

  const purchaseColumns=[
    {key:'number',label:'شماره فاکتور',render:r=><strong className="table-primary">{r.number}</strong>},
    {key:'supplier',label:'تأمین‌کننده',render:r=><div><strong>{r.supplierName}</strong>{r.supplierInvoiceNumber&&<small className="table-subtext">شماره سند: {r.supplierInvoiceNumber}</small>}</div>},
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt)},
    {key:'warehouse',label:'انبار مقصد',render:r=>warehouses.find(w=>getId(w)===String(r.warehouseId))?.name||'—'},
    {key:'items',label:'تعداد اقلام',render:r=>formatNumber(r.items?.length||0,0)},
    {key:'total',label:'جمع قیمت‌های ثبت‌شده',render:r=>r.pricedItemCount?formatMoney(r.pricedSubtotalMinor,r.currencyCode):'قیمت ثبت نشده'},
    {key:'status',label:'وضعیت',render:r=><span className={'status-pill '+(r.status==='received'?'status-paid':r.status==='receiving'?'status-issued':'status-draft')}>{r.status==='received'?'وارد انبار شده':r.status==='receiving'?'در حال ورود':'پیش‌نویس · در انتظار ورود'}</span>},
    {key:'actions',label:'عملیات',render:r=><div className="row-actions">
      {r.status!=='received'&&can('inventory.write')&&<button className="button button-small button-soft" onClick={()=>receivePurchaseInvoice(r)} disabled={processingInvoiceId===getId(r)}>{processingInvoiceId===getId(r)?'در حال ورود...':r.status==='receiving'?'تلاش مجدد ورود':'ورود به انبار'}</button>}
      {r.status==='received'&&<span className="positive-text">ثبت شد</span>}
    </div>},
  ];

  const marketplaceInvoices=useMemo(()=>{
    const priorityRank={urgent:0,high:1,normal:2,low:3};
    return invoices.filter(invoice=>invoice.marketplaceSource?.provider==='dehaat').sort((a,b)=>{
      const priorityDifference=(priorityRank[marketplacePriorityOf(a.marketplaceSource)]??2)-(priorityRank[marketplacePriorityOf(b.marketplaceSource)]??2);
      if(priorityDifference)return priorityDifference;
      const dateA=String(a.marketplaceSource?.customerDeliveryPreference?.dispatchDate||'9999-99-99');
      const dateB=String(b.marketplaceSource?.customerDeliveryPreference?.dispatchDate||'9999-99-99');
      if(dateA!==dateB)return dateA.localeCompare(dateB);
      return new Date(a.createdAt||0).getTime()-new Date(b.createdAt||0).getTime();
    });
  },[invoices]);
  const salesCustomerOptions=useMemo(()=>{
    const names=new Set([
      ...customers.map(customer=>String(customer.displayName||'').trim()),
      ...invoices.filter(invoice=>invoice.marketplaceSource?.provider!=='dehaat')
        .map(invoice=>String(invoice.customerSnapshot?.displayName||'').trim()),
    ].filter(Boolean));
    return [...names].sort((a,b)=>a.localeCompare(b,'fa'));
  },[customers,invoices]);
  const filteredSalesInvoices=useMemo(()=>{
    const dateFrom=jalaliDateToGregorianKey(salesFilters.dateFrom);
    const dateTo=jalaliDateToGregorianKey(salesFilters.dateTo);
    const invoiceNumberTerm=normalizeProductSearch(salesFilters.invoiceNumber);
    return invoices.filter(invoice=>{
      if(invoice.marketplaceSource?.provider==='dehaat')return false;
      const dateKey=gregorianDateKey(invoice.createdAt);
      if(dateFrom&&(!dateKey||dateKey<dateFrom))return false;
      if(dateTo&&(!dateKey||dateKey>dateTo))return false;
      if(invoiceNumberTerm&&!normalizeProductSearch(invoice.number).includes(invoiceNumberTerm))return false;
      if(salesFilters.customer&&String(invoice.customerSnapshot?.displayName||'').trim()!==salesFilters.customer)return false;
      return true;
    });
  },[invoices,salesFilters]);
  const marketplaceCustomerOptions=useMemo(()=>{
    const names=new Set(marketplaceInvoices.map(invoice=>
      String(invoice.marketplaceSource?.buyerName||invoice.customerSnapshot?.displayName||'').trim()
    ).filter(Boolean));
    return [...names].sort((a,b)=>a.localeCompare(b,'fa'));
  },[marketplaceInvoices]);
  const filteredMarketplaceInvoices=useMemo(()=>{
    const invoiceNumberTerm=normalizeProductSearch(marketplaceFilters.invoiceNumber);
    const dateFrom=jalaliDateToGregorianKey(marketplaceFilters.dateFrom);
    const dateTo=jalaliDateToGregorianKey(marketplaceFilters.dateTo);
    return marketplaceInvoices.filter(invoice=>{
      const dateKey=gregorianDateKey(invoice.createdAt);
      if(dateFrom&&(!dateKey||dateKey<dateFrom))return false;
      if(dateTo&&(!dateKey||dateKey>dateTo))return false;
      if(invoiceNumberTerm&&!normalizeProductSearch(invoice.number).includes(invoiceNumberTerm))return false;
      if(marketplaceFilters.status&&invoice.status!==marketplaceFilters.status)return false;
      if(marketplaceFilters.customer){
        const customer=String(invoice.marketplaceSource?.buyerName||invoice.customerSnapshot?.displayName||'').trim();
        if(customer!==marketplaceFilters.customer)return false;
      }
      return true;
    });
  },[marketplaceInvoices,marketplaceFilters]);
  const marketplaceColumns=[
    {key:'orderNumber',label:'شماره سفارش دهات',render:r=><strong className="table-primary" dir="ltr">{r.marketplaceSource?.orderNumber||'—'}</strong>},
    {key:'invoiceNumber',label:'شماره فاکتور',render:r=><strong dir="ltr">{r.number||'—'}</strong>},
    {key:'buyer',label:'مشتری',render:r=>r.marketplaceSource?.buyerName||r.customerSnapshot?.displayName||'مشتری دهات'},
    {key:'priority',label:'اولویت مشتری',render:r=>{
      const priority=marketplacePriorityOf(r.marketplaceSource);
      const variant=priority==='urgent'?'status-issued':priority==='high'?'status-draft':'status-paid';
      return <span className={'status-pill '+variant}>{marketplacePriorityLabels[priority]||'عادی'}</span>;
    }},
    {key:'requestedSchedule',label:'زمان درخواستی مشتری',render:r=>{
      const preference=r.marketplaceSource?.customerDeliveryPreference||{};
      return <div><strong>{preference.dispatchDate?formatDate(preference.dispatchDate+'T12:00:00'):'ثبت نشده'}</strong>
        <small className="table-subtext">{marketplaceSlotLabels[preference.slot]||'بازه ثبت نشده'} · {marketplaceMethodLabels[preference.method]||'روش ارسال نامشخص'}</small></div>;
    }},
    {key:'loadingSchedule',label:'زمان بارگیری',render:r=>{
      const schedule=r.marketplaceSource?.businessLoadingSchedule;
      return schedule?.loadingDate
        ? <div><strong>{formatDate(schedule.loadingDate+'T12:00:00')}</strong><small className="table-subtext">{marketplaceSlotLabels[schedule.loadingSlot]||'—'}</small></div>
        : <span className="muted-text">تعیین نشده</span>;
    }},
    {key:'date',label:'تاریخ ثبت',render:r=>formatDate(r.createdAt)},
    {key:'total',label:'مبلغ سفارش',render:r=><strong>{formatMoney(r.totalMinor,'IRR')}</strong>},
    {key:'payout',label:'خالص پس از پورسانت',render:r=>formatMoney(r.marketplaceSource?.payoutAmountMinor??r.totalMinor,'IRR')},
    {key:'invoiceStatus',label:'وضعیت فاکتور',render:r=><span className={`status-pill status-${r.status}`}>{statusLabel(r.status)}</span>},
    {key:'fulfillment',label:'مرحله سفارش',render:r=><span className={'status-pill '+(r.marketplaceSource?.settlementStatus==='settled'?'status-paid':r.marketplaceSource?.fulfillmentStatus==='pending'?'status-draft':'status-issued')}>{marketplaceStatusLabel(r.marketplaceSource)}</span>},
    {key:'actions',label:'عملیات',render:r=>{
      const stage=r.marketplaceSource?.fulfillmentStatus||'pending';
      const target=stage==='pending'?'accepted':stage==='accepted'?'preparing':stage==='preparing'?'ready':null;
      const hasLoadingSchedule=Boolean(r.marketplaceSource?.businessLoadingSchedule?.loadingDate);
      const needsSchedule=stage==='accepted'&&!hasLoadingSchedule;
      const label=stage==='pending'?'تأیید سفارش و تعیین بارگیری':needsSchedule?'تعیین زمان بارگیری':stage==='accepted'?'شروع آماده‌سازی':stage==='preparing'?'آماده بارگیری':null;
      return <div className="row-actions">
        {target&&can('invoices.issue')&&<button className="button button-small button-soft" onClick={()=>stage==='pending'||needsSchedule?openMarketplaceAcceptance(r):updateMarketplaceFulfillment(r,target)} disabled={processingInvoiceId===getId(r)}>{processingInvoiceId===getId(r)?'در حال ثبت...':label}</button>}
        <button className="icon-button" title="مشاهده جزئیات فاکتور" onClick={()=>openInvoiceDetails(r)}><Printer size={16}/></button>
      </div>;
    }},
  ];

  const columns=[
    {key:'number',label:'شماره فاکتور',render:r=><div className="invoice-number-cell"><strong className="table-primary">{r.number}</strong>{r.marketplaceSource?.provider==='dehaat'&&<span className="source-pill">از دهات</span>}</div>},
    {key:'customer',label:'مشتری',render:r=><div>{r.marketplaceSource?.provider==='dehaat'?(r.marketplaceSource.buyerName||'مشتری دهات'):(r.customerSnapshot?.displayName||'—')}{r.marketplaceSource?.provider==='dehaat'&&<small className="invoice-source-subtext">سفارش {r.marketplaceSource.orderNumber}</small>}</div>},
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt)},
    {key:'total',label:'مبلغ کل',render:r=>formatMoney(r.totalMinor,r.currencyCode)},
    {key:'paid',label:'دریافتی',render:r=><span className="positive-text">{formatMoney(r.paidMinor,r.currencyCode)}</span>},
    {key:'due',label:'مانده',render:r=>formatMoney(r.dueMinor,r.currencyCode)},
    {key:'status',label:'وضعیت',render:r=><span className={`status-pill status-${r.status}`}>{statusLabel(r.status)}</span>},
    {key:'actions',label:'عملیات',render:r=><div className="row-actions">
      {r.marketplaceSource?.provider!=='dehaat'&&r.status==='draft'&&can('invoices.issue')&&<button className="button button-small button-soft" onClick={()=>issue(r)} disabled={processingInvoiceId===getId(r)}>صدور</button>}
      {r.marketplaceSource?.provider!=='dehaat'&&r.status==='issuing'&&can('invoices.issue')&&<button className="button button-small button-soft" onClick={()=>issue(r)} disabled={processingInvoiceId===getId(r)}>{processingInvoiceId===getId(r)?'در حال تلاش...':'تلاش مجدد صدور'}</button>}
      {r.marketplaceSource?.provider!=='dehaat'&&['issued','partially_paid'].includes(r.status)&&can('payments.create')&&<button className="icon-button" title="ثبت دریافت وجه" onClick={()=>openPayment(r)}><Wallet size={16}/></button>}
      {r.marketplaceSource?.provider!=='dehaat'&&r.status==='draft'&&can('invoices.issue')&&<button className="icon-button danger-hover" title="ابطال پیش‌نویس" onClick={()=>voidDraft(r)}>×</button>}
      <button className="icon-button" title="مشاهده جزئیات و چاپ فاکتور" onClick={()=>openInvoiceDetails(r)}><Printer size={16}/></button>
    </div>},
  ];

  return <>
    <PageHeader eyebrow="فروش و تدارکات" title="فاکتورها" description="فاکتورهای فروش و خرید را مدیریت کنید؛ فاکتور خرید می‌تواند مستقیماً موجودی انبار را افزایش دهد." actions={invoiceView==='sales'?(can('invoices.create')&&can('warehouses.read')?<button className="button button-primary" onClick={openCreate}><Plus size={17}/> فاکتور فروش جدید</button>:null):invoiceView==='purchase'?(can('procurement.manage')&&can('inventory.write')&&can('warehouses.read')&&can('catalog.read')?<button className="button button-primary" onClick={openPurchaseCreate}><Plus size={17}/> فاکتور خرید جدید</button>:null):null}/>
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="tabs-bar invoice-kind-tabs">
      {can('invoices.read')&&<button className={invoiceView==='sales'?'tab-active':''} onClick={()=>setInvoiceView('sales')}><Receipt size={15}/> فاکتورهای فروش <span>{invoices.length-marketplaceInvoices.length}</span></button>}
      {can('invoices.read')&&<button className={invoiceView==='marketplace'?'tab-active':''} onClick={()=>{setStatus('');setSearch('');setInvoiceView('marketplace');}}><Truck size={15}/> سفارش‌های دهات <span>{marketplaceInvoices.length}</span></button>}
      {can('procurement.manage')&&<button className={invoiceView==='purchase'?'tab-active':''} onClick={()=>setInvoiceView('purchase')}><Truck size={15}/> فاکتورهای خرید <span>{purchaseInvoices.length}</span></button>}
    </div>
    {invoiceView==='sales'&&<>
      <div className="filter-row">
        <div className="filter-label"><Receipt size={18}/><span>دفتر فروش و فاکتورها</span></div>
        <div className="invoice-filter-actions">
          <button
            type="button"
            className={syncPanelOpen?'marketplace-sync-accordion-trigger is-open':'marketplace-sync-accordion-trigger'}
            aria-expanded={syncPanelOpen}
            aria-controls="marketplace-sync-accordion"
            onClick={()=>setSyncPanelOpen(open=>!open)}
          >
            <span>همگام‌سازی دهات</span>
            <ChevronDown size={15}/>
          </button>
        </div>
      </div>
      <div className="marketplace-order-filters sales-invoice-filters">
        <JalaliDateInput label="از تاریخ" value={salesFilters.dateFrom}
          onChange={value=>setSalesFilters(current=>({...current,dateFrom:value}))}/>
        <JalaliDateInput label="تا تاریخ" value={salesFilters.dateTo}
          onChange={value=>setSalesFilters(current=>({...current,dateTo:value}))}/>
        <label className="marketplace-order-filter-field">
          <span>شماره فاکتور</span>
          <input type="search" dir="ltr" value={salesFilters.invoiceNumber}
            placeholder="جستجوی شماره فاکتور"
            onChange={event=>setSalesFilters(current=>({...current,invoiceNumber:event.target.value}))}/>
        </label>
        <label className="marketplace-order-filter-field">
          <span>وضعیت فاکتور</span>
          <select value={status} onChange={event=>setStatus(event.target.value)} aria-label="فیلتر وضعیت فاکتورها">
            <option value="">همه وضعیت‌ها</option><option value="draft">پیش‌نویس</option><option value="issuing">در حال صدور</option><option value="issued">صادرشده</option><option value="partially_paid">پرداخت جزئی</option><option value="paid">تسویه‌شده</option><option value="void">باطل‌شده</option>
          </select>
        </label>
        <label className="marketplace-order-filter-field">
          <span>مشتری</span>
          <select value={salesFilters.customer}
            onChange={event=>setSalesFilters(current=>({...current,customer:event.target.value}))}>
            <option value="">همه مشتریان</option>
            {salesCustomerOptions.map(customer=><option key={customer} value={customer}>{customer}</option>)}
          </select>
        </label>
        <div className="marketplace-order-filter-actions">
          <button type="button" className="button button-small button-ghost"
            onClick={()=>{setSalesFilters({dateFrom:'',dateTo:'',invoiceNumber:'',customer:''});setStatus('');}}
            disabled={!Object.values(salesFilters).some(Boolean)&&!status}>
            پاک‌کردن فیلترها
          </button>
          <span>{formatNumber(filteredSalesInvoices.length,0)} فاکتور</span>
        </div>
      </div>
      <div
        id="marketplace-sync-accordion"
        className={syncPanelOpen?'marketplace-order-trace-accordion is-open':'marketplace-order-trace-accordion'}
        aria-hidden={!syncPanelOpen}
      >
        <div className="marketplace-order-trace-accordion-inner">
          <section className="marketplace-order-trace">
        <header className="marketplace-order-trace-header">
          <div><strong>همگام‌سازی سفارش‌های دهات</strong><small>وضعیت دریافت خودکار سفارش‌ها و تبدیل آن‌ها به فاکتور فروش</small></div>
          <span className={'marketplace-sync-status status-'+(syncDiagnostics?.state?.status||'unknown')}>{syncDiagnostics?.state?.status==='running'?'در حال اجرا':syncDiagnostics?.state?.status==='success'?'سالم':syncDiagnostics?.state?.status==='partial_failure'?'دارای خطا':syncDiagnostics?.state?.status==='failed'?'ناموفق':'هنوز اجرا نشده'}</span>
        </header>
        <div className="marketplace-order-trace-summary">
          <div><small>آخرین شروع</small><strong>{syncDiagnostics?.state?.lastStartedAt?formatDate(syncDiagnostics.state.lastStartedAt):'—'}</strong></div>
          <div><small>آخرین دریافت از دهات</small><strong>{syncDiagnostics?.state?.lastFetchedAt?formatDate(syncDiagnostics.state.lastFetchedAt):'—'}</strong></div>
          <div><small>تعداد سفارش دریافتی</small><strong>{formatNumber(syncDiagnostics?.state?.lastFetchedCount||0,0)}</strong></div>
          <div><small>فاکتورهای واردشده</small><strong>{formatNumber(syncDiagnostics?.state?.lastImportedCount||0,0)}</strong></div>
          <div><small>تسویه‌های انجام‌شده</small><strong>{formatNumber(syncDiagnostics?.state?.lastSettledCount||0,0)}</strong></div>
          <div><small>در انتظار تسویه</small><strong>{formatNumber(syncDiagnostics?.state?.pendingSettlementCount||0,0)}</strong></div>
          <div><small>تلاش‌های ناموفق</small><strong>{formatNumber(syncDiagnostics?.state?.lastFailedCount||0,0)}</strong></div>
        </div>
        {syncDiagnostics?.state?.lastError&&<p className="marketplace-order-trace-error">{syncDiagnostics.state.lastError}</p>}
        <form className="marketplace-order-trace-form" onSubmit={traceMarketplaceOrder}>
          <label htmlFor="marketplace-order-trace-number">شماره سفارش مشتری در دهات</label>
          <div><input id="marketplace-order-trace-number" value={traceOrderNumber} onChange={event=>setTraceOrderNumber(event.target.value)} placeholder="مثلاً SC050913010001" autoComplete="off"/><button type="submit" disabled={traceLoading}>{traceLoading?'در حال بررسی...':'ردیابی سفارش'}</button></div>
        </form>
        {traceDetails?.targetOrder&&<div className="marketplace-order-trace-result">
          <h3>نتیجه ردیابی {traceDetails.targetOrder.orderNumber}</h3>
          {traceDetails.targetOrder.core?.available===false&&<p className="marketplace-order-trace-error">{traceDetails.targetOrder.core.errorMessage}</p>}
          {traceDetails.targetOrder.core?.found===false&&<p className="marketplace-order-trace-error">این سفارش در هسته دهات پیدا نشد.</p>}
          {traceDetails.targetOrder.core?.found&&<>
            <div className="marketplace-trace-facts">
              <span>وضعیت سفارش: <b>{traceDetails.targetOrder.core.orderStatus}</b></span>
              <span>اقلام کل سفارش: <b>{formatNumber(traceDetails.targetOrder.core.totalLineCount||0,0)}</b></span>
              <span>اقلام با شناسه فروشنده: <b>{formatNumber(traceDetails.targetOrder.core.sellerLineCount||0,0)}</b></span>
              <span>اقلام منطبق با کسب‌وکار: <b>{formatNumber(traceDetails.targetOrder.core.businessCandidateLineCount||0,0)}</b></span>
              <span>اقلام قابل نگاشت: <b>{formatNumber(traceDetails.targetOrder.core.mappedItemCount||0,0)}</b></span>
              <span>وضعیت پرداخت: <b>{traceDetails.targetOrder.core.paymentStatus}</b></span>
              <span>وضعیت همگام‌سازی: <b>{traceDetails.targetOrder.core.businessSyncStatus}</b></span>
              <span>قابل دریافت از دهات: <b>{traceDetails.targetOrder.core.eligibleForCoreSync?'بله':'خیر'}</b></span>
              <span>اطلاعات آماده صدور فاکتور: <b>{traceDetails.targetOrder.core.businessAccountingPayloadReady?'بله':'خیر'}</b></span>
            </div>
            {[...(traceDetails.targetOrder.core.coreReasons||[]),...(traceDetails.targetOrder.core.payloadReasons||[])].length>0&&<ul className="marketplace-trace-reasons">
              {[...(traceDetails.targetOrder.core.coreReasons||[]),...(traceDetails.targetOrder.core.payloadReasons||[])].map(reason=><li key={reason}>{({
                seller_line_missing:'هیچ قلمی از سفارش با شناسه فروشنده این کسب‌وکار ثبت نشده است.',
              business_offer_not_matched:'شناسه عرضه سفارش با عرضه‌های این کسب‌وکار تطبیق ندارد.',
              business_items_not_mappable:'اقلام سفارش پیدا شده‌اند اما به این کسب‌وکار قابل نگاشت نیستند.',
                business_sync_already_completed:'دهات این سفارش را قبلاً همگام‌شده علامت زده است.',
                terminal_order_status:'وضعیت سفارش نهایی است و برای همگام‌سازی ارسال نمی‌شود.',
                payment_not_paid:'وضعیت پرداخت سفارش تأییدشده نیست.',
                business_product_link_missing:'شناسه محصول متناظر در پنل کسب‌وکار وجود ندارد.',
                pickup_warehouse_missing:'انبار بارگیری سفارش مشخص یا معتبر نیست.',
                source_price_invalid:'قیمت تولیدکننده معتبر نیست.',
                source_currency_not_irr:'واحد قیمت تولیدکننده ریال نیست.',
              })[reason]||reason}</li>)}
            </ul>}
          </>}
          {traceDetails.targetOrder.localInvoice
            ? <p className="marketplace-order-trace-success">فاکتور محلی پیدا شد: <b>{traceDetails.targetOrder.localInvoice.number}</b> · وضعیت فاکتور: {traceDetails.targetOrder.localInvoice.status} · مرحله: {traceDetails.targetOrder.localInvoice.fulfillmentStatus||'—'} · وضعیت تسویه: {traceDetails.targetOrder.localInvoice.settlementStatus||'—'}</p>
            : <p className="marketplace-order-trace-warning">برای این سفارش هنوز فاکتور محلی در پایگاه داده کسب‌وکار پیدا نشده است.</p>}
          {!!traceDetails.logs?.length&&<div className="marketplace-trace-events">
            <h4>مراحل ثبت‌شده در سرویس همگام‌سازی</h4>
            <ol>{traceDetails.logs.map((log,index)=><li key={log.stage+':'+index} data-status={log.status}>
              <span>{({
                'invoice.prepared':'پیش‌نویس فاکتور آماده شد',
                'inventory.reserved':'موجودی در دهات رزرو شد',
                'invoice.issued':'فاکتور صادر شد',
                'fulfillment.accepted':'فروشنده سفارش را تأیید کرد',
                'fulfillment.preparing':'آماده‌سازی آغاز شد',
                'fulfillment.ready':'سفارش آماده بارگیری شد',
                'order.acknowledged':'ثبت موجودی در دهات تأیید شد',
                'order.progress.sync':'به‌روزرسانی مرحله سفارش',
                'settlement.wallet.credit':'ثبت واریز در کیف پول ریالی',
                'settlement.wallet_credited':'کیف پول ریالی شارژ شد',
                'settlement.acknowledge':'تأیید تسویه در دهات',
                'settlement.acknowledged':'تسویه در دهات تأیید شد',
                'invoice.prepare':'آماده‌سازی فاکتور',
                'inventory.reserve':'رزرو موجودی',
                'invoice.issue':'صدور فاکتور',
                'order.acknowledge':'تأیید نهایی همگام‌سازی',
              })[log.stage]||log.stage}</span>
              <small>{log.status==='succeeded'?'موفق':'ناموفق'} · {formatDate(log.occurredAt)}</small>
              {log.error&&<p>{log.error}</p>}
            </li>)}</ol>
          </div>}
        </div>}
          </section>
        </div>
      </div>
      <DataTable columns={columns} rows={filteredSalesInvoices} loading={loading} search={search} onSearch={setSearch} empty="فاکتوری با فیلترهای انتخاب‌شده پیدا نشد."/>
    </>}
    {invoiceView==='marketplace'&&<>
      <div className="filter-row">
        <div className="filter-label"><Truck size={18}/><span>سفارش‌های بازارگاه دهات</span></div>
        <span className="muted-text">تسویه فقط پس از تأیید تحویل نهایی انجام می‌شود.</span>
      </div>
      <div className="marketplace-order-filters">
        <JalaliDateInput label="از تاریخ ثبت" value={marketplaceFilters.dateFrom}
          onChange={value=>setMarketplaceFilters(current=>({...current,dateFrom:value}))}/>
        <JalaliDateInput label="تا تاریخ ثبت" value={marketplaceFilters.dateTo}
          onChange={value=>setMarketplaceFilters(current=>({...current,dateTo:value}))}/>
        <label className="marketplace-order-filter-field">
          <span>شماره فاکتور</span>
          <input type="search" dir="ltr" value={marketplaceFilters.invoiceNumber}
            placeholder="جستجوی شماره فاکتور"
            onChange={event=>setMarketplaceFilters(current=>({...current,invoiceNumber:event.target.value}))}/>
        </label>
        <label className="marketplace-order-filter-field">
          <span>وضعیت فاکتور</span>
          <select value={marketplaceFilters.status}
            onChange={event=>setMarketplaceFilters(current=>({...current,status:event.target.value}))}>
            <option value="">همه وضعیت‌ها</option>
            <option value="draft">پیش‌نویس</option>
            <option value="issuing">در حال صدور</option>
            <option value="issued">صادرشده</option>
            <option value="partially_paid">پرداخت جزئی</option>
            <option value="paid">تسویه‌شده</option>
            <option value="void">باطل‌شده</option>
          </select>
        </label>
        <label className="marketplace-order-filter-field">
          <span>مشتری</span>
          <select value={marketplaceFilters.customer}
            onChange={event=>setMarketplaceFilters(current=>({...current,customer:event.target.value}))}>
            <option value="">همه مشتریان</option>
            {marketplaceCustomerOptions.map(customer=><option key={customer} value={customer}>{customer}</option>)}
          </select>
        </label>
        <div className="marketplace-order-filter-actions">
          <button type="button" className="button button-small button-ghost"
            onClick={()=>setMarketplaceFilters({dateFrom:'',dateTo:'',invoiceNumber:'',status:'',customer:''})}
            disabled={!Object.values(marketplaceFilters).some(Boolean)}>
            پاک‌کردن فیلترها
          </button>
          <span>{formatNumber(filteredMarketplaceInvoices.length,0)} سفارش</span>
        </div>
      </div>
      <DataTable columns={marketplaceColumns} rows={filteredMarketplaceInvoices} loading={loading}
        empty="سفارشی با فیلترهای انتخاب‌شده پیدا نشد."/>
    </>}
    {invoiceView==='purchase'&&<>
      <div className="filter-row">
        <div className="filter-label"><Truck size={18}/><span>دفتر فاکتورهای خرید و ورود کالا</span></div>
        <select value={purchaseStatus} onChange={e=>setPurchaseStatus(e.target.value)}><option value="">همه وضعیت‌ها</option><option value="draft">در انتظار ورود</option><option value="receiving">در حال ورود</option><option value="received">وارد انبار شده</option></select>
      </div>
      <DataTable columns={purchaseColumns} rows={purchaseInvoices} loading={loading} search={search} onSearch={setSearch} empty="فاکتور خریدی ثبت نشده است."/>
    </>}
    <Modal open={modal==='marketplace-accept'} onClose={()=>setModal('')}
      title={marketplaceAcceptance.invoice?.marketplaceSource?.fulfillmentStatus==='accepted'?'تعیین زمان بارگیری':'تأیید سفارش و تعیین زمان بارگیری'}
      description="زمان انتخابی مشتری را بررسی کنید و زمان بارگیری را ثبت کنید.">
      {marketplaceAcceptance.invoice&&<form className="form-layout" onSubmit={confirmMarketplaceAcceptance}>
        <section className="form-full invoice-cart-summary">
          <div className="invoice-cart-summary-heading"><strong>درخواست مشتری</strong></div>
          <div className="invoice-cart-summary-grid">
            <div><span>اولویت</span><strong>{marketplacePriorityLabels[marketplacePriorityOf(marketplaceAcceptance.invoice.marketplaceSource)]||'عادی'}</strong></div>
            <div><span>تاریخ درخواستی</span><strong>{marketplaceAcceptance.invoice.marketplaceSource?.customerDeliveryPreference?.dispatchDate?formatDate(marketplaceAcceptance.invoice.marketplaceSource.customerDeliveryPreference.dispatchDate+'T12:00:00'):'ثبت نشده'}</strong></div>
            <div><span>بازه درخواستی</span><strong>{marketplaceSlotLabels[marketplaceAcceptance.invoice.marketplaceSource?.customerDeliveryPreference?.slot]||'ثبت نشده'}</strong></div>
          </div>
        </section>
        <FormField label="تاریخ بارگیری" name="marketplace-loading-date" type="date"
          value={marketplaceAcceptance.loadingDate}
          min={tehranToday()}
          max={marketplaceAcceptance.invoice.marketplaceSource?.customerDeliveryPreference?.dispatchDate&&marketplaceAcceptance.invoice.marketplaceSource.customerDeliveryPreference.dispatchDate>=tehranToday()?marketplaceAcceptance.invoice.marketplaceSource.customerDeliveryPreference.dispatchDate:undefined}
          onChange={value=>setMarketplaceAcceptance(current=>({...current,loadingDate:value}))} required/>
        <FormField label="بازه زمانی بارگیری" name="marketplace-loading-slot" value={marketplaceAcceptance.loadingSlot}
          options={[{value:'morning',label:'۹ تا ۱۲'},{value:'afternoon',label:'۱۲ تا ۱۵'},{value:'evening',label:'۱۵ تا ۱۸'}]}
          onChange={value=>setMarketplaceAcceptance(current=>({...current,loadingSlot:value}))} required/>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full">
          <button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button>
          <button className="button button-primary" disabled={saving||processingInvoiceId===getId(marketplaceAcceptance.invoice)}>
            {processingInvoiceId===getId(marketplaceAcceptance.invoice)?'در حال تأیید...':'تأیید سفارش و ثبت زمان بارگیری'}
          </button>
        </div>
      </form>}
    </Modal>
    <Modal open={modal==='purchase-create'} onClose={()=>setModal('')} title="ثبت فاکتور خرید" description="با ثبت فاکتور، اقلام به انبار انتخاب‌شده وارد می‌شوند. قیمت خرید اختیاری است." size="large">
      <form className="form-layout purchase-invoice-form" onSubmit={createPurchaseInvoice}>
        <FormField label="نام تأمین‌کننده" name="purchaseSupplier" value={purchaseForm.supplierName} onChange={v=>setPurchaseForm(current=>({...current,supplierName:v}))} required/>
        <FormField label="شماره فاکتور تأمین‌کننده" name="purchaseSupplierInvoiceNumber" value={purchaseForm.supplierInvoiceNumber} onChange={v=>setPurchaseForm(current=>({...current,supplierInvoiceNumber:v}))}/>
        <div className="form-full"><FormField label="انبار مقصد" name="purchaseWarehouse" value={purchaseForm.warehouseId} onChange={v=>setPurchaseForm(current=>({...current,warehouseId:v}))} options={warehouseOptions} required/></div>
        <div className="form-full line-items-heading"><strong>اقلام فاکتور خرید</strong><button type="button" className="button button-small button-soft" onClick={()=>setPurchaseLines(current=>[...current,newPurchaseLine()])}><Plus size={15}/> افزودن کالا</button></div>
        <div className="form-full purchase-price-hint">قیمت خرید هر واحد اختیاری است. اگر قیمت وارد شود، بهای میانگین موجودی به‌صورت وزنی به‌روزرسانی می‌شود؛ اگر خالی بماند فقط مقدار موجودی افزایش می‌یابد.</div>
        {purchaseLines.map((line,index)=><div className="invoice-line purchase-invoice-line form-full" key={index}>
          <div className="line-number">{index+1}</div>
          <FormField label="کالا" name={'purchase-product-'+index} value={line.productId} onChange={v=>updatePurchaseLine(index,'productId',v)} options={productOptions} required/>
          <FormField label="مقدار" name={'purchase-quantity-'+index} type="number" min="0.000001" max="1000000000" step="0.000001" value={line.quantity} onChange={v=>updatePurchaseLine(index,'quantity',v)} required/>
          <FormField label="واحد" name={'purchase-unit-'+index} value={line.unitCode} onChange={v=>updatePurchaseLine(index,'unitCode',v)} options={purchaseUnitsForLine(line)} required/>
          <FormField label="قیمت خرید هر واحد (ریال) · اختیاری" name={'purchase-cost-'+index} type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" value={line.unitCostMinor} onChange={v=>updatePurchaseLine(index,'unitCostMinor',v)}/>
          {purchaseLines.length>1&&<button type="button" className="icon-button danger-hover remove-line" title="حذف ردیف" onClick={()=>setPurchaseLines(current=>current.filter((_,i)=>i!==index))}>×</button>}
        </div>)}
        <section className="form-full invoice-cart-summary purchase-invoice-summary">
          <div className="invoice-cart-summary-heading"><strong>خلاصه فاکتور خرید</strong></div>
          <div className="invoice-cart-summary-grid">
            <div><span>تعداد اقلام قیمت‌دار</span><strong>{formatNumber(purchaseSummary.pricedItemCount,0)}</strong></div>
            <div><span>تعداد اقلام بدون قیمت</span><strong>{formatNumber(purchaseSummary.unpricedItemCount,0)}</strong></div>
            <div><span>جمع قیمت‌های ثبت‌شده</span><strong>{formatMoney(purchaseSummary.pricedSubtotal,purchaseSummary.currencyCode)}</strong><small>بدون احتساب اقلام بدون قیمت</small></div>
            <div><span>مجموع مقدار</span><strong>{formatNumber(purchaseSummary.quantity,3)}</strong><small>مقدارها با واحد انتخابی</small></div>
          </div>
        </section>
        <div className="form-full"><FormField label="توضیحات" name="purchaseNotes" value={purchaseForm.notes} onChange={v=>setPurchaseForm(current=>({...current,notes:v}))} type="textarea"/></div>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ثبت و ورود...':'ثبت فاکتور و ورود کالا به انبار'}</button></div>
      </form>
    </Modal>
    <Modal open={modal==='create'} onClose={()=>setModal('')} title="پیش‌نویس فاکتور" size="large">
      <form className="form-layout invoice-create-form" onSubmit={createInvoice}>
        <FormField label="مشتری" name="invoiceCustomer" value={customerId} onChange={setCustomerId} options={customerOptions} required/>
        <FormField label="انبار خروج کالا" name="invoiceWarehouse" value={warehouseId} onChange={setWarehouseId} options={warehouseOptions} required/>
        <div className="invoice-tax-field"><FormField label="مالیات (%)" name="invoiceTaxRate" type="number" min="0" max="20" step="0.01" value={taxPercent} onChange={updateTaxPercent} required/></div>
        <div className="form-full line-items-heading"><strong>اقلام فاکتور</strong><button type="button" className="button button-small button-soft" onClick={()=>setLines(v=>[newLine(),...v])}><Plus size={15}/> افزودن ردیف</button></div>
        {lines.map((line,index)=><div className="invoice-line form-full" key={line.rowId}>
          <div className="line-number">{index+1}</div>
          <InvoiceProductSearch name={`product-${line.rowId}`} value={line.productId}
            onChange={value=>updateLine(index,'productId',value)} products={products} required/>
          <FormField label="تعداد" name={`quantity-${line.rowId}`} type="number" min="1" max="1000000000" step="1" value={line.quantity} onChange={v=>updateIntegerLine(index,'quantity',v)} required labelAccessory={renderQuantityStock(line)}/>
          <FormField label="واحد" name={`unit-${line.rowId}`} value={line.unitCode} onChange={v=>updateLine(index,'unitCode',v)} options={unitsForLine(line)} required labelAccessory={renderUnitConversion(line)}/>
          <FormField label="سطح قیمت" name={`tier-${line.rowId}`} value={line.priceTierCode} onChange={v=>updateLine(index,'priceTierCode',v)} options={tierOptionsForLine(line)} labelAccessory={renderUnitPrice(line)}/>
          <FormField label="تخفیف (ریال)" name={`discount-${line.rowId}`} type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" value={line.discountMinor} onChange={v=>updateIntegerLine(index,'discountMinor',v)}/>
          {lines.length>1&&<button type="button" className="icon-button danger-hover remove-line" onClick={()=>setLines(v=>v.filter(item=>item.rowId!==line.rowId))}>×</button>}
        </div>)}
        <section className="form-full invoice-cart-summary">
          <div className="invoice-cart-summary-heading"><strong>خلاصه سبد و محاسبه مالیات</strong></div>
          <div className="invoice-cart-summary-grid">
            <div><span>جمع تعدادهای واردشده</span><strong>{formatNumber(cartSummary.quantity,3)}</strong></div>
            <div><span>تعداد ردیف کالا</span><strong>{formatNumber(lines.filter(line=>line.productId).length,0)}</strong></div>
            <div><span>مبلغ قبل از تخفیف</span><strong>{formatMoney(cartSummary.gross,cartSummary.currencyCode)}</strong></div>
            <div><span>تخفیف کل</span><strong className="invoice-summary-discount">{formatMoney(cartSummary.discount,cartSummary.currencyCode)}</strong></div>
            <div><span>مبلغ مشمول مالیات</span><strong>{formatMoney(cartSummary.net,cartSummary.currencyCode)}</strong></div>
            <div><span>نرخ مالیات</span><strong>{cartSummary.taxRateValid?formatNumber(cartSummary.taxRateBps/100,2)+'٪':'نامعتبر'}</strong></div>
            <div className="invoice-summary-tax"><span>مبلغ مالیات</span><strong>{formatMoney(cartSummary.tax,cartSummary.currencyCode)}</strong></div>
            <div className="invoice-summary-total"><span>مبلغ نهایی با مالیات</span><strong>{formatMoney(cartSummary.total,cartSummary.currencyCode)}</strong></div>
          </div>
        </section>
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>setModal('')}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ساخت...':'پیش‌نویس فاکتور'}</button></div>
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
    <Modal open={modal==='print'} onClose={closeInvoiceDetails} title="جزئیات و چاپ فاکتور" description={invoiceDetails?.number||'در حال دریافت جزئیات فاکتور...'} size="large">
      {detailsLoading?<div className="table-message">در حال دریافت جزئیات فاکتور...</div>:invoiceDetails?<div className="invoice-print-area">
        <div className="invoice-print-toolbar">
          <span>نسخه قابل چاپ فاکتور</span>
          <button type="button" className="button button-primary" onClick={()=>window.print()}><Printer size={16}/> چاپ فاکتور</button>
        </div>
        <article className="invoice-document" dir="rtl">
          <header className="invoice-document-header">
            <div>
              <span className="invoice-document-eyebrow">دهات · پنل کسب‌وکار</span>
              <h1>فاکتور فروش</h1>
              {invoiceDetails.marketplaceSource?.provider==='dehaat'&&<span className="source-pill">سفارش بازارگاه دهات</span>}
              <span className={`status-pill status-${invoiceDetails.status}`}>{statusLabel(invoiceDetails.status)}</span>
            </div>
            <div className="invoice-document-number">
              <span>شماره فاکتور</span>
              <strong>{invoiceDetails.number}</strong>
              <small>تاریخ: {formatDate(invoiceDetails.createdAt,true)}</small>
            </div>
          </header>
          <section className="invoice-document-meta">
            <div><span>مشتری / طرف حساب</span><strong>{invoiceDetails.customerSnapshot?.displayName||'—'}</strong></div>
            {invoiceDetails.marketplaceSource?.provider==='dehaat'&&<>
              <div><span>شماره سفارش دهات</span><strong>{invoiceDetails.marketplaceSource.orderNumber}</strong></div>
              <div><span>خریدار در دهات</span><strong>{invoiceDetails.marketplaceSource.buyerName||'—'}</strong></div>
              <div><span>مرحله عملیات</span><strong>{marketplaceStatusLabel(invoiceDetails.marketplaceSource)}</strong></div>
              <div><span>وضعیت مالی</span><strong>{invoiceDetails.marketplaceSource.settlementStatus==='settled'?'تسویه‌شده':'در انتظار تحویل نهایی'}</strong></div>
              <div><span>پورسانت دسته‌بندی</span><strong>{formatMoney(invoiceDetails.marketplaceSource.commissionAmountMinor||0,'IRR')}</strong></div>
              <div><span>خالص قابل واریز</span><strong>{formatMoney(invoiceDetails.marketplaceSource.payoutAmountMinor??invoiceDetails.totalMinor,'IRR')}</strong></div>
              <div><span>نرخ تبدیل زمان سفارش</span><strong>{formatNumber(invoiceDetails.marketplaceSource.exchangeRateTomanPerKarsha||0,2)} تومان / کارسا</strong></div>
              {!!invoiceDetails.marketplaceSource.categoryCommissions?.length&&<div className="marketplace-category-commission-list"><span>پورسانت به تفکیک دسته‌بندی</span>{invoiceDetails.marketplaceSource.categoryCommissions.map((item,index)=><p key={(item.categoryId||'category')+':'+index}><b>{item.categoryName||'دسته‌بندی نامشخص'}</b><small>{formatNumber(item.rateBps/100,2)}٪ · {formatMoney(item.commissionAmountMinor||0,'IRR')}</small></p>)}</div>}
            </>}
            {invoiceDetails.customerSnapshot?.phone&&<div><span>تلفن</span><strong>{invoiceDetails.customerSnapshot.phone}</strong></div>}
            {invoiceDetails.customerSnapshot?.nationalId&&<div><span>شناسه ملی</span><strong>{invoiceDetails.customerSnapshot.nationalId}</strong></div>}
            {invoiceDetails.customerSnapshot?.economicCode&&<div><span>کد اقتصادی</span><strong>{invoiceDetails.customerSnapshot.economicCode}</strong></div>}
            {invoiceDetails.customerSnapshot?.address&&<div className="invoice-meta-wide"><span>نشانی</span><strong>{invoiceDetails.customerSnapshot.address}</strong></div>}
          </section>
          <div className="invoice-document-section-title">اقلام سفارش</div>
          <div className="invoice-document-table-wrap">
            <table className="invoice-document-table">
              <thead><tr><th>ردیف</th><th>شرح کالا</th><th>مقدار</th><th>فی واحد</th><th>مبلغ</th><th>تخفیف</th><th>مالیات</th><th>جمع ردیف</th></tr></thead>
              <tbody>
                {(invoiceDetails.items||[]).map((item,index)=><tr key={getId(item)||index}>
                  <td>{formatNumber(index+1,0)}</td>
                  <td><strong>{item.name}</strong><small>{item.sku}</small></td>
                  <td>{formatNumber(item.quantity,6)} {invoiceUnitName(item.unitCode)}</td>
                  <td>{formatMoney(item.unitPriceMinor,item.currencyCode||invoiceDetails.currencyCode)}</td>
                  <td>{formatMoney(item.grossMinor,item.currencyCode||invoiceDetails.currencyCode)}</td>
                  <td>{formatMoney(item.discountMinor,item.currencyCode||invoiceDetails.currencyCode)}</td>
                  <td>{formatMoney(item.taxMinor,item.currencyCode||invoiceDetails.currencyCode)}</td>
                  <td><strong>{formatMoney(item.totalMinor,item.currencyCode||invoiceDetails.currencyCode)}</strong></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <section className="invoice-document-bottom">
            <div className="invoice-document-notes">
              <span>توضیحات</span>
              <p>{invoiceDetails.notes||'—'}</p>
            </div>
            <div className="invoice-document-totals">
              <div><span>جمع کالاها</span><strong>{formatMoney(invoiceDetails.subtotalMinor,invoiceDetails.currencyCode)}</strong></div>
              <div><span>تخفیف کل</span><strong>{formatMoney(invoiceDetails.discountMinor,invoiceDetails.currencyCode)}</strong></div>
              <div><span>مالیات ({formatNumber((Number(invoiceDetails.taxRateBps??invoiceDetails.items?.[0]?.taxRateBps??0))/100,2)}٪)</span><strong>{formatMoney(invoiceDetails.taxMinor,invoiceDetails.currencyCode)}</strong></div>
              <div className="invoice-grand-total"><span>مبلغ نهایی</span><strong>{formatMoney(invoiceDetails.totalMinor,invoiceDetails.currencyCode)}</strong></div>
              <div><span>دریافتی</span><strong>{formatMoney(invoiceDetails.paidMinor,invoiceDetails.currencyCode)}</strong></div>
              <div><span>مانده قابل پرداخت</span><strong>{formatMoney(invoiceDetails.dueMinor,invoiceDetails.currencyCode)}</strong></div>
            </div>
          </section>
          {(invoiceDetails.payments||[]).length>0&&<section className="invoice-document-payments">
            <div className="invoice-document-section-title">سوابق دریافت وجه</div>
            <table className="invoice-document-table">
              <thead><tr><th>تاریخ دریافت</th><th>روش پرداخت</th><th>مبلغ</th><th>شماره پیگیری</th></tr></thead>
              <tbody>{invoiceDetails.payments.map((payment,index)=><tr key={getId(payment)||index}>
                <td>{formatDate(payment.receivedAt,true)}</td>
                <td>{paymentMethodLabels[payment.method]||payment.method||'—'}</td>
                <td>{formatMoney(payment.amountMinor,invoiceDetails.currencyCode)}</td>
                <td>{payment.reference||'—'}</td>
              </tr>)}</tbody>
            </table>
          </section>}
          <footer className="invoice-document-footer">این سند بر اساس اطلاعات ثبت‌شده در سامانه صادر شده است.</footer>
        </article>
      </div>:<ErrorBanner>{error||'دریافت جزئیات فاکتور ناموفق بود.'}</ErrorBanner>}
    </Modal>
  </>;
}