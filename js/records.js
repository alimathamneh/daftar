// View, edit and delete records; the roof statement; month reports; payments.
'use strict';
// ---------- view, edit and delete (saved straight into the database copy on Drive) ----------
const STATUS={Paid:['مدفوع','done'],Unpaid:['غير مدفوع','wait'],Partial:['جزئي','part'],'Not Due':['غير مستحق','no'],Calculated:['محسوب','part'],Draft:['مسودة','no'],Verified:['تم التحقق','done']};
const badge=s=>{const [t,c]=STATUS[s]||[s||'—','no'];return `<span class="st ${c}">${esc(t)}</span>`};
const SECTIONS_AR={auto:'تلقائي',apartment:'الشقة',car:'السيارة',roof:'الروف'};
const FORMS={
  expense:[['name','اسم المصروف','text'],['category','الفئة','category'],['section','القسم','section'],['budget','الميزانية','num'],['actual','الفعلي','num'],['paid_amount','المدفوع','num'],['status','الحالة','status'],['payment_date','تاريخ الدفع','date'],['notes','ملاحظات','text']],
  electricity:[['record_date','تاريخ القراءة','date'],['bill_date','تاريخ الفاتورة','date'],['main_current','العداد الرئيسي','num'],['roof_current','عداد الروف','num'],['car_current','عداد السيارة','num'],['car_km','كيلومترات السيارة','num'],['invoice_amount','إجمالي الفاتورة','num'],['fees','الرسوم','num'],['notes','ملاحظات','text']],
  water:[['record_date','تاريخ القراءة','date'],['bill_date','تاريخ الفاتورة','date'],['total_consumption','استهلاك الفاتورة (م³)','num'],['roof_current','عداد الروف','num'],['invoice_amount','إجمالي الفاتورة','num'],['notes','ملاحظات','text']],
  check:[['main','العداد الرئيسي','num'],['roof','عداد الروف','num'],['car','عداد السيارة','num'],['read_on','تاريخ القراءة','date']],
  payment:[['amount','المبلغ','num'],['paid_on','تاريخ الدفع','date'],['notes','ملاحظات','text']],
  period:[['salary','الدخل / الراتب','num'],['notes','ملاحظات الشهر','text']]};
const KIND_AR={expense:'مصروف',electricity:'قراءة كهرباء',check:'قراءة متابعة',water:'قراءة مياه',payment:'دفعة قسط',period:'الشهر',obligation:'دين أو قسط'};
let VIEW={pid:null,filter:'all',cat:''};
async function pendingChanges(){const m={};for(const e of await allEntries())if(!e.uploaded_at&&(e.type==='edit'||e.type==='delete'))m[e.data.kind+':'+e.data.id]=e;return m}
const withChange=(rec,ch)=>ch&&ch.type==='edit'?{...rec,...ch.data.changes}:rec;
const tag=ch=>!ch?'':ch.rejected?'<span class="st no">ما انضاف</span>':ch.type==='delete'?'<span class="st wait">بينحذف</span>':'<span class="st edit">بانتظار الحفظ</span>';
// A month's expenses with the changes waiting on the phone: the record, its change (c), and how it stands with it (x, gone).
// A change that was refused changed nothing.
async function expensesOf(pid){const ch=await pendingChanges();return (CAT?.expenses?.[pid]||[]).map(rec=>{const c=ch['expense:'+rec.id],on=!!c&&!c.rejected;return {rec,c,x:on?withChange(rec,c):rec,gone:on&&c.type==='delete'}})}
// What is still to pay of an expense: what is left of its amount, or its budget while it has no amount yet.
const toPay=x=>{const left=Number(x.actual||0)-Number(x.paid_amount||0);return left>.0005?left:x.status!=='Paid'&&!(x.actual>0)?Number(x.budget||0):0};
// "I paid it": all of it, today. Saved like a change made in its form, so it can be taken back there.
async function markPaid(id){
  const old=(await pendingChanges())['expense:'+id],e=findRecord('expense',id);if(!e||(old&&!old.rejected))return;
  const known=e.actual>0,all=Number(known?e.actual:e.budget),due=money(toPay(e));
  if(!confirm(!known?`دفعت «${e.name}»؟ بينسجّل ${due} زي الميزانية. إذا المبلغ غير، افتح المصروف واكتبه.`:e.paid_amount>0?`دفعت الباقي من «${e.name}»؟ ${due}`:`دفعت «${e.name}»؟ ${due}`))return;
  const changes={...(known?{}:{actual:all}),status:'Paid',paid_amount:all,payment_date:today()};
  if(old)await delEntry(old.id);
  await putEntry(newEntry('edit',{kind:'expense',id:Number(id),v:e.v,label:e.name,changes,before:Object.fromEntries(Object.keys(changes).map(k=>[k,e[k]??null]))},VIEW.pid));
  toast(`«${e.name}» مدفوع ✓`);await viewScreen();syncNow()}

async function viewScreen(){
  if(!CAT)return toast('حدّث القوائم من Drive أول',true);
  const ps=CAT.periods||[];if(!VIEW.pid||!ps.some(p=>String(p.id)===String(VIEW.pid)))VIEW.pid=ps[0]?.id;
  const pid=String(VIEW.pid),p=ps.find(x=>String(x.id)===pid),closed=p?.status==='closed',S=CAT.summary?.[pid]||{},ch=await pendingChanges();
  const catOf=e=>(e.category||'').trim()||'—',allEx=CAT.expenses?.[pid]||[];
  const cats={};for(const e of allEx){const k=catOf(e);cats[k]=(cats[k]||0)+Number(e.actual||0)}
  if(VIEW.cat&&!(VIEW.cat in cats))VIEW.cat='';
  const ex=(await expensesOf(pid)).filter(({rec,x})=>(VIEW.filter==='all'||toPay(x)>0)&&(!VIEW.cat||catOf(rec)===VIEW.cat));
  // One that is not paid has "I paid it" beside it, unless a change of it is still waiting.
  const line=({rec,c,x,gone})=>{const due=toPay(x),more=due&&!(x.actual>0)?` · الميزانية ${money(due)}`:due&&x.paid_amount>0?` · باقي ${money(due)}`:'',edit=`data-edit="expense:${rec.id}"`;
    const text=`<span class="grow"><span>${esc(x.name)} ${tag(c)}</span><small>${esc(x.category||'')}${more}</small></span><span style="text-align:left"><b class="num">${money(x.actual)}</b><br>${badge(x.status)}</span>`;
    return due&&!closed&&(!c||c.rejected)?`<div class="line"><button ${edit}>${text}</button><button class="btn soft" data-paid="${rec.id}">دفعته</button></div>`:`<button class="line ${gone?'gone':''}" ${edit}>${text}</button>`};
  const catBar=Object.keys(cats).length<2?'':`<div class="kpis" style="margin-bottom:10px">${[['',S.actual??allEx.reduce((t,e)=>t+Number(e.actual||0),0),'الكل'],...Object.entries(cats).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,v,k])]
    .map(([k,v,l])=>`<button type="button" class="kpi" data-cat="${esc(k)}" style="${VIEW.cat===k?'border-color:var(--brand);box-shadow:0 0 0 3px rgba(91,92,240,.15)':''}"><small>${esc(l)}</small><b class="num">${money(v)}</b></button>`).join('')}</div>`;
  const rd=CAT.readings?.[pid]||{},pe=withChange(p,ch['period:'+pid]);
  const util=(kind,r)=>{if(!r)return '';const c=ch[kind+':'+r.id],x=withChange(r,c);
    return `<button class="line ${c?.type==='delete'?'gone':''}" data-edit="${kind}:${r.id}"><span class="grow"><span>${kind==='electricity'?'⚡ الكهرباء':'💧 المياه'} ${tag(c)}</span><small>البيت ${money(x.apartment_amount)} · الروف ${money(x.roof_amount)}${kind==='electricity'?` · السيارة ${money(x.car_amount)}`:''}</small></span>${badge(x.status)}</button>`};
  openSheet(`${head('بياناتي')}
   <div class="field"><select id="vMonth">${ps.map(x=>`<option value="${x.id}" ${String(x.id)===pid?'selected':''}>${monthLabel(x.period_date)}${x.status==='closed'?' 🔒':''}</option>`).join('')}</select></div>
   ${closed?'<p class="warn">هالشهر مسكّر، بتقدر تشوفه بس. لتعدّل عليه افتحه من البرنامج عالكمبيوتر.</p>':''}
   <div class="kpis">
    <button class="kpi wide line" style="border:1px solid #e8ebf2;padding:11px 12px" data-edit="period:${pid}"><span class="grow"><small>الدخل ${tag(ch['period:'+pid])}</small><b class="num">${money(pe?.salary)}</b></span><small>✏️</small></button>
    <div class="kpi"><small>المصروف</small><b class="num">${money(S.actual)}</b></div><div class="kpi"><small>المتبقي</small><b class="num">${money(S.remaining)}</b></div>
    <div class="kpi"><small>المدفوع</small><b class="num">${money(S.paid)}</b></div><div class="kpi"><small>غير المدفوع</small><b class="num">${money(S.unpaid)}</b></div></div>
   ${reportCard(CAT.reports?.[pid])}
   ${(rd.electricity?.[0]||rd.water?.[0])?`<div class="card"><div class="sub">الفواتير</div>${util('electricity',rd.electricity?.[0])}${util('water',rd.water?.[0])}
     <button class="btn soft" id="roofBtn" style="margin-top:10px">🧾 كشف الروف لهالشهر</button>
     <button class="btn soft" id="landlordBtn" style="margin-top:8px">📊 صور صاحب الشقة</button></div>`:''}
   ${catBar}
   <div class="card" id="vList"><div class="seg"><button type="button" data-f="all" class="${VIEW.filter==='all'?'on':''}">كل المصاريف</button><button type="button" data-f="unpaid" class="${VIEW.filter==='unpaid'?'on':''}">غير المدفوع</button></div>
    ${ex.map(line).join('')||`<div class="empty">${allEx.length&&VIEW.filter==='unpaid'?'كله مدفوع ✓':'ما في مصاريف.'}</div>`}</div>
   <div class="card"><div class="sub">الأقساط والديون</div>${(CAT.obligations||[]).map(o=>`<button class="line" data-ob="${o.id}"><span class="grow"><span>${esc(o.name)}</span><small>${o.monthly_amount?`القسط ${money(o.monthly_amount)} · `:''}${(o.payments||[]).length} دفعات</small></span><b>باقي ${money(o.remaining)}</b></button>`).join('')||'<div class="empty">ما في أقساط.</div>'}</div>
   <p class="hint" style="text-align:center">البيانات من آخر تحديث للقوائم: ${dmy(CAT.generated_at)}. التعديلات بتنحفظ بالبرنامج أول ما يصير في نت.</p>`,'my_data');
  $('#vMonth').onchange=()=>{VIEW.pid=$('#vMonth').value;viewScreen()};
  sheet.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{VIEW.filter=b.dataset.f;viewScreen()});
  sheet.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{VIEW.cat=b.dataset.cat;viewScreen()});
  sheet.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{if(closed)return toast('الشهر مسكّر',true);const [k,id]=b.dataset.edit.split(':');editRecord(k,id)});
  sheet.querySelectorAll('[data-paid]').forEach(b=>b.onclick=()=>{b.disabled=true;markPaid(b.dataset.paid).finally(()=>b.disabled=false)});
  sheet.querySelectorAll('[data-ob]').forEach(b=>b.onclick=()=>paymentsScreen(b.dataset.ob));
  $('#roofBtn')&&($('#roofBtn').onclick=()=>roofScreen(pid));
  $('#landlordBtn')&&($('#landlordBtn').onclick=()=>landlordScreen());
}

// ---------- landlord images: the water and electricity tables of the last months (drawn by landlord_draw.js, same as the computer) ----------
async function landlordScreen(){
  if(!CAT?.meters)return toast('حدّث القوائم من Drive عشان توصل القراءات',true);
  const D=window.LandlordDraw;D.setFont('Plex, -apple-system, "SF Arabic", Tahoma, sans-serif');await D.ready();
  let count=Number(localStorage.getItem('landlordCount')||8);
  const show=()=>{
    const b=D.build(CAT.meters.water,CAT.meters.electricity,count),stamp=D.stamp();
    const imgs=[['water','💧 المياه',b.water],['electricity','⚡ الكهرباء',b.electricity]].filter(x=>x[2]);
    openSheet(`${head('صور صاحب الشقة')}
     <div class="card"><div class="field"><label>عدد الشهور</label><select id="llCount">${[2,3,4,5,6,8,12,0].map(n=>`<option value="${n}" ${n===count?'selected':''}>${n||'كل السجل'}</option>`).join('')}</select></div>
      ${b.draft?'<p class="warn">آخر قراءة كهربا لسا مسودة — راجعها قبل ما تبعت.</p>':''}
      ${imgs.length?'<button class="btn" id="llShareAll">📤 ابعت الصورتين</button>':'<div class="empty">لسا ما في قراءات.</div>'}</div>
     ${imgs.map(([k,t,cv])=>`<div class="card"><div class="sub">${t}</div><img class="ll-img" src="${cv.toDataURL('image/png')}" width="${cv.width}" height="${cv.height}" alt="">
      <button class="btn soft" data-share="${k}" style="margin-top:10px">📤 ابعت هالصورة</button></div>`).join('')}
     <p class="hint" style="text-align:center">الأرقام من آخر تحديث للقوائم: ${dmy(CAT.generated_at)}.</p>`,'landlord');
    const file=async(k,cv)=>new File([await D.toBlob(cv)],`${k}-${stamp}.png`,{type:'image/png'});
    const share=async list=>{const files=await Promise.all(list.map(([k,,cv])=>file(k,cv)));
      try{if(navigator.canShare&&!navigator.canShare({files}))throw new Error('x');await navigator.share({files})}
      catch(e){if(e.name==='AbortError')return;for(const f of files){const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click()}toast('المشاركة مش مدعومة هون، فنزّلت الصور')}};
    $('#llCount').onchange=ev=>{count=Number(ev.target.value);localStorage.setItem('landlordCount',count);show()};
    $('#llShareAll')&&($('#llShareAll').onclick=()=>share(imgs));
    sheet.querySelectorAll('[data-share]').forEach(x=>x.onclick=()=>share(imgs.filter(i=>i[0]===x.dataset.share)));
  };
  show();
}

// ---------- roof statement: only the roof's numbers, as text or a clean picture to send ----------
function roofLines(pid){
  const p=(CAT.periods||[]).find(x=>String(x.id)===String(pid)),rd=CAT.readings?.[pid]||{},e=rd.electricity?.[0],w=rd.water?.[0];
  const L=[],f=v=>Number(v||0).toLocaleString('en-US',{minimumFractionDigits:3,maximumFractionDigits:3});
  if(e){const fee=Number(e.roof_consumption)>0?Number(e.fees||0)/2:0;
    L.push(['⚡ الكهرباء',''],['العداد',`من ${e.roof_prev??'—'} إلى ${e.roof_current??'—'}`],['الاستهلاك',`${f(e.roof_consumption).replace(/\.000$/,'')} kWh`],
      ['قيمة الاستهلاك',`${f(Number(e.roof_amount)-fee)} JOD`],['نص الرسوم',`${f(fee)} JOD`],['مجموع الكهرباء',`${f(e.roof_amount)} JOD`])}
  if(w)L.push(['💧 المياه',''],['العداد',`من ${w.roof_prev??'—'} إلى ${w.roof_current??'—'}`],['الاستهلاك',`${f(w.roof_consumption).replace(/\.000$/,'')} م³`],['مجموع المياه',`${f(w.roof_amount)} JOD`]);
  const total=Number(e?.roof_amount||0)+Number(w?.roof_amount||0);
  // The saved photos of the two readings (kept on the phone for recent months: Direct keepPhotos).
  const photos=[...(e?.photos||[]).map(x=>({...x,kind:'⚡'})),...(w?.photos||[]).map(x=>({...x,kind:'💧'}))];
  return {month:monthLabel(p?.period_date),lines:L,total:`${f(total)} JOD`,photos};
}
async function roofScreen(pid){
  const s=roofLines(pid);let photo=null;
  // Each saved photo with its file on the phone (or none: an older month, or the lists not refreshed since).
  const saved=[];for(const x of s.photos){let blob=null;try{blob=await photoGet(x.stored)}catch{}saved.push({...x,blob,url:blob?URL.createObjectURL(blob):'',on:!!blob})}
  const missing=saved.filter(x=>!x.blob).length;
  openSheet(`${head('كشف الروف')}<div class="card"><h2>شهر ${esc(s.month)}</h2>
   ${s.lines.map(([a,b])=>b===''?`<div class="sub" style="margin-top:8px">${a}</div>`:`<div class="line"><span class="grow"><span>${esc(a)}</span></span><b dir="auto">${esc(b)}</b></div>`).join('')}
   <div class="line" style="font-size:16px"><span class="grow"><span><b>المطلوب من الروف</b></span></span><b class="num">${esc(s.total)}</b></div></div>
   <p class="hint">الكشف فيه أرقام الروف بس، بدون أي شي من مصاريفك أو دخلك.</p>
   ${saved.length?`<div class="card"><div class="sub">الصور المحفوظة (بتنبعت مع الكشف)</div><div class="photos">${saved.filter(x=>x.blob).map((x,i)=>`<span class="ph pickable on" data-i="${saved.indexOf(x)}"><img src="${x.url}" alt="" data-zoom-saved="${saved.indexOf(x)}"><button type="button" data-tick="${saved.indexOf(x)}" aria-label="اختيار">✓</button><small>${x.kind}</small></span>`).join('')}</div>
     ${missing?`<p class="hint">${missing===1?'صورة وحدة مش محفوظة':`${missing} صور مش محفوظين`} على التلفون. التلفون بيحفظ صور آخر 3 شهور لما يحدّث القوائم وفي نت.</p>`:''}
     <p class="hint">اكبس ✓ عشان تشيل صورة أو ترجعها، واكبس على الصورة عشان تكبر.</p></div>`:''}
   <label class="pick" style="min-height:52px">📷 أضف صورة ثانية (اختياري)<input type="file" accept="image/*" id="roofPhoto"></label><div class="photos" id="roofPh"></div>
   <button class="btn" id="shareImg">مشاركة كصورة</button><button class="btn white" id="shareTxt" style="margin-top:10px">مشاركة كنص</button>`,'roof:'+pid);
  GONE=()=>saved.forEach(x=>x.url&&URL.revokeObjectURL(x.url));
  sheet.querySelectorAll('[data-zoom-saved]').forEach(im=>im.onclick=()=>zoom(saved[+im.dataset.zoomSaved].url));
  sheet.querySelectorAll('[data-tick]').forEach(b=>b.onclick=()=>{const x=saved[+b.dataset.tick];x.on=!x.on;b.closest('.ph').classList.toggle('on',x.on)});
  $('#roofPhoto').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;photo=await shrink(f);$('#roofPh').innerHTML=`<img src="${URL.createObjectURL(photo)}" alt="">`};
  const text=()=>`كشف الروف — شهر ${s.month}\n`+s.lines.map(([a,b])=>b===''?`\n${a}`:`${a}: ${b}`).join('\n')+`\n\nالمطلوب من الروف: ${s.total}`;
  const share=async data=>{try{if(navigator.canShare&&!navigator.canShare(data))throw new Error('x');await navigator.share(data)}
    catch(e){if(e.name==='AbortError')return;try{await navigator.clipboard.writeText(text());toast('انتسخ الكشف، الصقه وين ما بدك')}catch{toast('المشاركة مش مدعومة هون',true)}}};
  $('#shareTxt').onclick=()=>share({title:'كشف الروف',text:text()});
  $('#shareImg').onclick=async()=>{const files=[new File([await roofImage(s)],`roof-${s.month.replace('/','-')}.png`,{type:'image/png'})];
    const n={};for(const x of saved.filter(x=>x.on&&x.blob)){const t=x.kind==='⚡'?'electricity':'water',png=/\.png$/i.test(x.stored);n[t]=(n[t]||0)+1;
      files.push(new File([x.blob],`${t}-${n[t]}${png?'.png':'.jpg'}`,{type:x.blob.type||(png?'image/png':'image/jpeg')}))}
    if(photo)files.push(new File([photo],'meter.jpg',{type:'image/jpeg'}));share({title:'كشف الروف',files})};
}
async function roofImage(s){
  const W=900,rowH=58,rows=s.lines.length,H=180+rows*rowH+80,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  await document.fonts.ready;g.fillStyle='#fff';g.fillRect(0,0,W,H);g.fillStyle='#5b5cf0';g.fillRect(0,0,W,120);
  g.direction='rtl';g.textAlign='right';g.fillStyle='#fff';g.font='700 40px Plex, sans-serif';g.fillText('كشف الروف',W-50,60);g.font='400 26px Plex, sans-serif';g.fillText(`شهر ${s.month}`,W-50,100);
  let y=180;for(const [a,b] of s.lines){if(b===''){g.fillStyle='#4646c9';g.font='700 28px Plex, sans-serif';g.textAlign='right';g.fillText(a,W-50,y);}
    else{g.fillStyle='#4b5568';g.font='400 26px Plex, sans-serif';g.textAlign='right';g.fillText(a,W-50,y);g.fillStyle='#141b2d';g.font='700 26px Plex, sans-serif';g.textAlign='left';
      // "56.762 JOD" reads left to right; "من 64 إلى 73" right to left.
      g.direction=/[؀-ۿ]/.test(b)?'rtl':'ltr';g.fillText(b,50,y);g.direction='rtl'}
    y+=rowH}
  g.fillStyle='#eef0ff';g.fillRect(30,y-20,W-60,80);g.fillStyle='#141b2d';g.font='700 30px Plex, sans-serif';g.textAlign='right';g.fillText('المطلوب من الروف',W-60,y+30);
  g.textAlign='left';g.direction='ltr';g.fillText(s.total,60,y+30);
  return new Promise(r=>c.toBlob(r,'image/png'));
}
// The closed month's report, as the computer worked it out.
function reportCard(r){
  if(!r)return '';const p=r.previous,arrow=(now,before,lowerGood=true)=>{if(!p||before==null)return '';const d=now-before;if(Math.abs(d)<0.005)return '';
    return ` <small style="color:${(lowerGood?d<0:d>0)?'var(--green)':'var(--red)'}">${d>0?'↑':'↓'} ${money(Math.abs(d))}</small>`};
  const nm=n=>({'Home electricity':'كهرباء البيت','Home water':'مياه البيت'}[n]||n);
  const note=r.spend_ratio==null?'':`صرفت ${r.spend_ratio}% من الدخل`+(r.avg_ratio==null?'.':` — ${r.spend_ratio>r.avg_ratio+0.5?'أعلى من':r.spend_ratio<r.avg_ratio-0.5?'أقل من':'تقريباً نفس'} معدّل آخر ${r.avg_months} شهور (${r.avg_ratio}%).`);
  return `<div class="card"><div class="sub">📋 تقرير الشهر</div>
   <div class="line"><span class="grow"><span>المصروف${arrow(r.actual,p?.actual)}</span></span><b class="num">${money(r.actual)}</b></div>
   <div class="line"><span class="grow"><span>المتبقي${arrow(r.remaining,p?.remaining,false)}</span></span><b class="num">${money(r.remaining)}</b></div>
   ${note?`<p class="hint">${esc(note)}</p>`:''}
   ${r.changes.length?`<div class="sub">أكبر التغييرات عن الشهر الماضي</div>${r.changes.map(x=>`<div class="line"><span class="grow"><span>${esc(nm(x.name))}</span></span><b style="color:${x.diff>0?'var(--red)':'var(--green)'}">${x.diff>0?'↑':'↓'} ${money(Math.abs(x.diff))}</b></div>`).join('')}`:''}
   <div class="sub">أكبر 5 مصاريف</div>${r.top.map(x=>`<div class="line"><span class="grow"><span>${esc(x.name)}</span></span><b class="num">${money(x.actual)}</b></div>`).join('')}
   <div class="line"><span class="grow"><span>حصة الروف</span></span><b class="num">${money(r.roof_total)}</b></div>
   <div class="line"><span class="grow"><span>أقساط اندفعت هالشهر</span><small>الباقي بالإجمالي ${money(r.installments.left)}</small></span><b class="num">${money(r.installments.paid)}</b></div></div>`;
}
async function paymentsScreen(oid){
  const o=(CAT.obligations||[]).find(x=>String(x.id)===String(oid));if(!o)return;const ch=await pendingChanges();
  openSheet(`${head(esc(o.name))}<div class="kpis"><div class="kpi"><small>المتبقي</small><b class="num">${money(o.remaining)}</b></div><div class="kpi"><small>الإجمالي</small><b class="num">${money(o.total)}</b></div></div>
   <div class="card"><div class="sub">آخر الدفعات</div>${(o.payments||[]).map(p=>{const c=ch['payment:'+p.id],x=withChange(p,c);return `<button class="line ${c?.type==='delete'?'gone':''}" data-pay="${p.id}"><span class="grow"><span>${dmy(x.paid_on)} ${tag(c)}</span><small>${esc(x.notes||'')}</small></span><b class="num">${money(x.amount)}</b></button>`}).join('')||'<div class="empty">ما في دفعات.</div>'}</div>
   <button class="btn white" id="backView">رجوع لبياناتي</button>`,'payments:'+oid);
  $('#backView').onclick=viewScreen;
  sheet.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>editRecord('payment',b.dataset.pay,o));
}
function findRecord(kind,id){const pid=String(VIEW.pid),eq=x=>String(x.id)===String(id);
  if(kind==='expense')return (CAT.expenses?.[pid]||[]).find(eq);if(kind==='period')return (CAT.periods||[]).find(eq);if(kind==='check')return (CAT.checks||[]).find(eq);
  if(kind==='payment')for(const o of [...(CAT.obligations||[]),...(CAT.archived_obligations||[])]){const p=(o.payments||[]).find(eq);if(p)return {...p,_ob:o}}
  return (CAT.readings?.[pid]?.[kind]||[]).find(eq)||(CAT.meters?.[kind]||[]).find(eq)}
// then: the screen to go back to after saving (the readings or debts screens pass their own).
async function editRecord(kind,id,then){
  const rec=findRecord(kind,id);if(!rec)return toast('ما لقيت البند',true);
  const ch=await pendingChanges(),old=ch[kind+':'+id],cur=withChange(rec,old),auto=kind==='expense'&&rec.auto_calculated;
  // Readings take more photos when edited (meter or bill); an edit not uploaded yet keeps its photos in the new one.
  const pics=['electricity','water','check'].includes(kind),kept=pics&&old?.type==='edit'?old.photos||[]:[];
  PHOTOS.forEach(p=>URL.revokeObjectURL(p.url));PHOTOS=[];
  const label=kind==='expense'?rec.name:kind==='period'?`شهر ${monthLabel(rec.period_date)}`:kind==='payment'?`${rec._ob?.name||'دفعة'} · ${dmy(rec.paid_on)}`:`${KIND_AR[kind]} · ${dmy(rec.record_date||rec.read_on)}`;
  const input=([k,l,t])=>{const v=cur[k]??'',dis=auto&&['name','actual','category'].includes(k)?'disabled':'';
    if(t==='section')return `<div class="field"><label>${l}</label><select id="e_${k}">${Object.entries(SECTIONS_AR).map(([a,b])=>`<option value="${a}" ${(v||'auto')===a?'selected':''}>${b}</option>`).join('')}</select></div>`;
    if(t==='category')return `<div class="field"><label>${l}</label><select id="e_${k}" ${dis}>${v?'':'<option value="" selected>—</option>'}${catOptions(v)}</select></div>`;
    if(t==='status')return `<div class="field"><label>${l}</label><select id="e_${k}">${['Paid','Unpaid','Partial','Not Due'].map(s=>`<option value="${s}" ${v===s?'selected':''}>${STATUS[s][0]}</option>`).join('')}</select></div>`;
    return `<div class="field"><label>${l}</label><input id="e_${k}" ${t==='num'?'type="number" inputmode="decimal" step="0.001"':t==='date'?'type="date"':''} value="${esc(t==='date'?String(v).slice(0,10):v)}" ${dis}></div>`};
  openSheet(`${head('تعديل '+KIND_AR[kind])}<div class="card"><p class="hint" style="margin-top:0">${esc(label)}</p>
   ${auto?'<p class="warn">هالمصروف محسوب تلقائياً من الفواتير، فالاسم والمبلغ ما بيتعدّلوا.</p>':''}
   ${old?`<p class="warn">${old.type==='delete'?'في طلب حذف لهالبند لسا ما انرفع.':'في تعديل لهالبند لسا ما انرفع، رح ينستبدل بهاد.'}</p>`:''}
   ${FORMS[kind].map(input).join('')}
   ${pics?photoBlock('أضف صور للعداد أو الفاتورة (اختياري)'):''}
   ${kept.length?`<p class="hint">في ${kept.length} ${kept.length===1?'صورة':'صور'} بالتعديل اللي لسا ما انرفع، بتنضاف مع هاد.</p>`:''}
   <button class="btn" id="eSave">احفظ التعديل</button>
   ${kind!=='period'&&!auto?'<button class="btn danger" id="eDel" style="margin-top:10px">احذف</button>':''}
   ${old?'<button class="btn white" id="eUndo" style="margin-top:10px">ألغِ الطلب اللي لسا ما انرفع</button>':''}</div>`,`edit:${kind}:${id}`);
  if(pics)bindPhotos();
  const back=typeof then==='function'?then:()=>kind==='payment'?paymentsScreen(rec._ob.id):viewScreen();
  const queue=async(type,data)=>{if(old)await delEntry(old.id);
    const photos=type==='edit'?[...kept,...PHOTOS.map(p=>({blob:p.blob,name:p.name}))]:[];
    await putEntry({id:crypto.randomUUID(),type,created_at:new Date().toISOString(),period_id:kind==='payment'||kind==='check'?null:Number(kind==='period'?rec.id:VIEW.pid),period_label:kind==='check'?'':periodLabel(VIEW.pid),
      data:{kind,id:Number(id),v:rec.v,label,...data},photos});PHOTOS.forEach(p=>URL.revokeObjectURL(p.url));PHOTOS=[];
    toast(type==='delete'?'انحفظ طلب الحذف ✓':'انحفظ التعديل ✓');await back();syncNow()};
  $('#eSave').onclick=async()=>{const changes={};
    for(const [k,,t] of FORMS[kind]){const el=$('#e_'+k);if(!el||el.disabled)continue;let v=el.value.trim();if(t==='num')v=v===''?null:Number(v);if(t==='date'&&v==='')v=null;
      const before=t==='section'?(rec[k]||'auto'):rec[k]??null,same=t==='num'?(before===null?v===null:v!==null&&Math.abs(Number(before)-v)<0.0005):String(before??'').slice(0,t==='date'?10:undefined)===String(v??'');
      if(!same)changes[k]=v}
    if(!Object.keys(changes).length&&!PHOTOS.length)return old?toast('ما في تغيير جديد'):toast('ما غيّرت شي');   // photos alone are an edit
    if(kind==='check'){const f=await followData(),why=Direct.checkProblem(f.bills,f.checks,{...rec,...changes},rec.id);if(why)return toast(why,true)}
    // The same rule as the program: paid can't be more than actual (an empty actual takes the budget when Paid).
    if(kind==='expense'){const after={...rec,...changes};let actual=Number(after.actual||0);const paid=Number(after.paid_amount||0);
      if(after.status==='Paid'&&actual<=0&&!rec.auto_calculated)actual=Number(after.budget||0);
      if(paid>actual+.001)return toast(`المدفوع (${paid}) أكبر من الفعلي (${actual})${rec.auto_calculated?' — الفعلي محسوب من القراءة وما بيتغيّر':''}`,true)}
    queue('edit',{changes,before:Object.fromEntries(Object.keys(changes).map(k=>[k,rec[k]??null]))})};
  $('#eDel')&&($('#eDel').onclick=()=>{if(confirm(`تحذف "${label}"؟ بينحذف من البرنامج أول ما يصير في نت.`))queue('delete',{before:{}})});
  $('#eUndo')&&($('#eUndo').onclick=async()=>{if(await takeBack(old.id))toast('انلغى الطلب');back()});
}

// ---------- readings history: every electricity and water reading, with all its numbers ----------
let METERS='electricity';
const num=(v,d=3)=>v==null||v===''?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:d});
const row=(a,b,cls='')=>`<div class="line ${cls}"><span class="grow"><span>${a}</span></span><b class="num" dir="ltr">${b}</b></div>`;
async function metersScreen(kind=METERS){
  if(!CAT)return toast('حدّث القوائم من Drive أول',true);
  if(!CAT.meters)return toast('حدّث القوائم من Drive عشان توصل القراءات',true);
  METERS=kind;const el=kind==='electricity',list=CAT.meters[kind]||[],unit=el?'kWh':'م³',ch=await pendingChanges(),following=el?await followCard():'';
  const total=x=>Number(x.apartment_amount||0)+Number(x.roof_amount||0);
  openSheet(`${head('القراءات')}
   <div class="seg"><button type="button" data-k="electricity" class="${el?'on':''}">⚡ الكهرباء</button><button type="button" data-k="water" class="${el?'':'on'}">💧 المياه</button></div>${following}
   <div class="card">${list.length?list.map((x,i)=>{const prev=list[i+1],c=ch[kind+':'+x.id],d=prev?Number(x.total_consumption||0)-Number(prev.total_consumption||0):null;
     const arrow=d==null||Math.abs(d)<0.0005?'':` · <small style="color:${d>0?'var(--red)':'var(--green)'}"><bdi dir="ltr">${d>0?'↑':'↓'} ${num(Math.abs(d),1)}</bdi></small>`;
     return `<button class="line ${c?.type==='delete'?'gone':''}" data-m="${x.id}"><span class="grow"><span>${dmy(x.record_date)}${x.period_date?` · شهر ${esc(monthLabel(x.period_date))}`:''} ${tag(c)}</span>
       <small><bdi>${num(x.total_consumption,1)} ${unit}</bdi>${arrow}${el&&Number(x.car_km)>0?` · 🚗 <bdi>${num(x.car_km,0)} كم</bdi>`:''}</small></span><span style="text-align:left"><b class="num">${money(total(x))}</b><br>${badge(x.status)}</span></button>`}).join('')
     :'<div class="empty">ما في قراءات.</div>'}</div>
   <p class="hint" style="text-align:center">السهم بيقارن الاستهلاك مع القراءة اللي قبلها.</p>`,'meters');
  if(el)$('#goFollow').onclick=followScreen;
  sheet.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>metersScreen(b.dataset.k));
  sheet.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>meterDetail(kind,b.dataset.m));
}
function meterDetail(kind,id){
  const x=(CAT.meters?.[kind]||[]).find(r=>String(r.id)===String(id));if(!x)return;const el=kind==='electricity';
  const meter=(n,what,a,b,use,u)=>row(n,`${num(a)} → ${num(b)}`)+row(`استهلاك ${what}`,`${num(use,1)} ${u}`);
  const body=el?`
     <div class="card"><div class="sub">العدادات</div>${meter('العداد الرئيسي','الكل',x.main_prev,x.main_current,x.total_consumption,'kWh')}${meter('عداد الروف','الروف',x.roof_prev,x.roof_current,x.roof_consumption,'kWh')}${meter('عداد السيارة','السيارة',x.car_prev,x.car_current,x.car_consumption,'kWh')}
       ${row('استهلاك الشقة (بدون الروف)',`${num(x.apartment_consumption,1)} kWh`)}${row('استهلاك البيت (بدون السيارة)',`${num(x.home_consumption,1)} kWh`)}</div>
     ${Number(x.car_km)>0?`<div class="card"><div class="sub">🚗 السيارة</div>${row('الكيلومترات',`${num(x.car_km,0)} كم`)}
       ${row('كهربا لكل 100 كم',`${num(Number(x.car_consumption||0)/Number(x.car_km)*100,1)} kWh`)}${row('تكلفة الكيلومتر',`${(Number(x.car_amount||0)/Number(x.car_km)).toFixed(3)} JOD`)}</div>`:''}
     <div class="card"><div class="sub">المبالغ</div>${row('البيت',money(x.home_amount))}${row('السيارة',money(x.car_amount))}${row('الشقة (البيت + السيارة)',money(x.apartment_amount))}${row('الروف',money(x.roof_amount))}
       ${row('الرسوم (مقسومة نصين)',money(x.fees))}${row('<b>المجموع</b>',money(Number(x.apartment_amount||0)+Number(x.roof_amount||0)))}</div>`
   :`<div class="card"><div class="sub">الاستهلاك</div>${row('استهلاك الفاتورة',`${num(x.total_consumption,1)} م³`)}${row('عداد الروف',`${num(x.roof_prev)} → ${num(x.roof_current)}`)}${row('استهلاك الروف',`${num(x.roof_consumption,1)} م³`)}${row('استهلاك الشقة',`${num(x.apartment_consumption,1)} م³`)}</div>
     <div class="card"><div class="sub">المبالغ</div>${row('مي الشقة',money(x.apartment_water))}${row('صرف صحي الشقة',money(x.apartment_sewer))}${row('<b>الشقة</b>',money(x.apartment_amount))}
       ${row('مي الروف',money(x.roof_water))}${row('صرف صحي الروف',money(x.roof_sewer))}${row('<b>الروف</b>',money(x.roof_amount))}${row('<b>المجموع</b>',money(Number(x.apartment_amount||0)+Number(x.roof_amount||0)))}</div>`;
  const diff=Number(x.validation_diff||0);
  openSheet(`${head(el?'⚡ قراءة كهرباء':'💧 قراءة مياه')}
   <div class="card">${row('تاريخ القراءة',dmy(x.record_date))}${row('تاريخ الفاتورة',dmy(x.bill_date))}${x.period_date?row('الشهر',esc(monthLabel(x.period_date))):''}${row('الحالة',badge(x.status))}</div>
   ${body}${el?billReadings(x):''}
   <div class="card"><div class="sub">الفاتورة</div>${row('مبلغ الفاتورة',x.invoice_amount?money(x.invoice_amount):'—')}${x.invoice_amount?row(Math.abs(diff)>0.01?'<span style="color:var(--amber)">الفرق عن الحساب</span>':'الفرق عن الحساب',money(diff)):''}
     ${x.notes?`<p class="hint">${esc(x.notes)}</p>`:''}</div>
   ${x.closed?'<p class="warn">هالشهر مسكّر، فالقراءة ما بتتعدّل من هون.</p>':'<button class="btn" id="mEdit">✏️ عدّل أو احذف</button>'}
   <button class="btn white" id="mBack" style="margin-top:10px">رجوع للقراءات</button>`,`meter:${kind}:${id}`);
  $('#mBack').onclick=()=>metersScreen(kind);
  $('#mEdit')&&($('#mEdit').onclick=()=>{VIEW.pid=x.period_id;editRecord(kind,x.id,()=>metersScreen(kind))});
}

// ---------- every device the TV box runs: its state now, its controls and what happened ----------
const AC_EVENTS={on:'اشتغل',off:'انطفى',fault:'عطل',voltage:'الفولت برّا الطبيعي',offline:'انقطع الاتصال',online:'رجع الاتصال',gap:'استهلاك ناقص',catchup:'استهلاك وقت الكمبيوتر مطفي'};
const phoneEvent=d=>d==='on'?'اشتغل من الآيفون':d==='off'?'انطفى من الآيفون':String(d).startsWith('setpoint ')?`الدرجة ${d.slice(9)}° من الآيفون`:'من الآيفون';
// A device switched from the phone: the command goes to the TV box over Drive (Direct.command); the box answers in
// 10–20 seconds. `again` redraws the screen with the state the box sent back.
let CMD_BUSY=false;
async function deviceCmd(cmd,ask,doneMsg,again){
  if(CMD_BUSY)return toast('في أمر لسا عم يتنفّذ، استنى شوي');
  if(ask&&!confirm(ask))return;
  if(!navigator.onLine)return toast('بدك إنترنت عشان يوصل الأمر للبوكس',true);
  const key=await kvGet('key');if(!key)return toast('اضغط "تحديث القوائم" أول عشان تدخل كلمة التشفير',true);
  const tok=await token('refresh');if(!tok)return;
  CMD_BUSY=true;toast('⏳ ببعث الأمر للبوكس…');
  try{const r=await Direct.command(tok,key,cmd,()=>toast('⏳ وصل الأمر، بستنى البوكس ينفّذه…'));
    if(r.status==='done'){CAT=Direct.applyLive(CAT,r.live);await kvSet('catalog',CAT);toast(doneMsg)}
    else if(r.status==='error')toast('البوكس ما قدر ينفّذ: '+r.error,true);
    else if(r.status==='expired')toast('الأمر وصل البوكس متأخر فانلغى، جرّب كمان مرة',true);
    else toast('البوكس ما رد لسا (يمكن مطفي أو بلا نت). إذا وصله خلال دقيقتين بينفّذه، وإلا بينلغى لحاله',true);
  }catch(e){if(e.reauth)signIn('refresh');else toast(e.message,true)}
  finally{CMD_BUSY=false;if(onPage('devices'))again()}}
// "Fix the box": the computer looks for the box on the home network and starts its hub (Direct.fixBox).
async function boxFix(btn,again){
  if(CMD_BUSY)return toast('في أمر لسا عم يتنفّذ، استنى شوي');
  if(!navigator.onLine)return toast('بدك إنترنت عشان يوصل الطلب للكمبيوتر',true);
  const key=await kvGet('key');if(!key)return toast('اضغط "تحديث القوائم" أول عشان تدخل كلمة التشفير',true);
  const tok=await token('refresh');if(!tok)return;
  CMD_BUSY=true;btn.disabled=true;btn.textContent='⏳ بستنى الكمبيوتر…';toast('⏳ بعثت الطلب للكمبيوتر…');
  try{const r=await Direct.fixBox(tok,key,()=>{btn.textContent='⏳ الكمبيوتر عم يدوّر على البوكس…';toast('⏳ الكمبيوتر استلم، عم يدوّر على البوكس (ممكن ياخذ دقيقة)…')});
    if(r.status==='ok'){toast(`تشبّك البوكس ✓${r.restarted?' ورجع اشتغل برنامجه':''}`);setTimeout(()=>refreshDevices(false),60000)}
    else if(r.status==='approve')toast('البوكس بيطلب موافقة: شغّل التلفزيون، اضغط "Always allow" وبعدين OK، وارجع اضغط الزر',true);
    else if(r.status==='asleep')toast('البوكس مش على شبكة البيت: يمكن نايم من الريموت أو مطفي. صحّيه بالريموت وجرّب كمان مرة',true);
    else if(r.status==='no_computer')toast('الكمبيوتر ما رد: لازم يكون شغّال والبرنامج مفتوح عشان يصلّح البوكس',true);
    else if(r.status==='waiting')toast('الكمبيوتر لسا عم يحاول. افتح الشاشة كمان شوي وشوف',true);
    else toast('ما قدر الكمبيوتر يشبّك البوكس'+(r.error?': '+r.error:''),true);
  }catch(e){if(e.reauth)signIn('refresh');else toast(e.message,true)}
  finally{CMD_BUSY=false;if(onPage('devices'))again()}}
const AC_FAULTS={ov_cr:'تيار زايد',ov_vol:'فولت عالي',ov_pwr:'حمل زايد',ls_cr:'تيار قليل',ls_vol:'فولت واطي',ls_pow:'حمل قليل'};
const AC_MODES={auto:'تلقائي',cool:'تبريد',dry:'تجفيف',wind:'مروحة بس',heat:'تدفئة'};
const HEATING=50;   // watts: the breakers stay on with the AC on standby or the heater's thermostat idle
const DEV_ORDER=['living','bedroom','geyser','dryer'],DEV_ICON={living:'❄️',bedroom:'❄️',geyser:'🔥',dryer:'👕'};
// What the box runs on each device's breaker or account: the power command's target.
const DEV_TARGET={living:'breaker',bedroom:'samsung',geyser:'geyser'};
// Minutes since the box last put its readings on Drive: every minute while it is awake.
const boxAge=()=>{const t=CAT?.box_at?new Date(String(CAT.box_at).replace(' ','T')).getTime():NaN;return isNaN(t)?null:Math.max(0,Math.round((Date.now()-t)/60000))};
const ago=m=>m<1?'هلأ':m<60?many(m,'دقيقة','دقيقتين','دقايق','دقيقة'):m<1440?many(Math.round(m/60),'ساعة','ساعتين','ساعات','ساعة'):days(Math.round(m/1440));
// The box's live file, fetched straight from Drive (a few KB) when the screen opens and on "refresh".
async function refreshDevices(interactive){
  if(!navigator.onLine)return interactive&&toast('بدك إنترنت لتحديث الحالة',true);
  const key=await kvGet('key');if(!key)return interactive&&toast('اضغط "تحديث القوائم" أول عشان تدخل كلمة التشفير',true);
  const tok=interactive?await token('refresh'):await validToken();if(!tok)return;
  try{const live=await Direct.liveNow(tok,key);if(!live)return interactive&&toast('ما لقيت قراءات البوكس على Drive',true);
    CAT=Direct.applyLive(CAT,live);await kvSet('catalog',CAT);if(sheet.innerHTML&&$('#devRefresh'))devicesScreen(true);if(interactive)toast('تحدّثت الحالة ✓')}
  catch(e){if(!interactive)return;if(e.reauth)signIn('refresh');else toast(e.message,true)}}
function devicesScreen(again=false){
  const en=CAT?.energy,devs=DEV_ORDER.map(k=>en?.devices?.find(x=>x.key===k)).filter(Boolean);
  if(!devs.length)return toast('ما في بيانات للأجهزة لسا',true);
  const age=boxAge();
  const box=age==null?row('📡 البوكس','<span class="hint">ما وصل منه إشي لسا</span>')
    :age<=3?row('📡 البوكس',`<span class="st done">صاحي</span> <small class="hint">آخر تحديث ${age<1?'هلأ':'قبل '+ago(age)}</small>`)
    :`${row('📡 البوكس',`<span class="st no">ما بيرد من ${ago(age)}</span>`)}<p class="hint" style="margin:4px 0 0">آخر إشي وصل منه ${esc(when(CAT.box_at))}. يمكن نايم من الريموت أو مطفي: الأوامر ما بتوصل لحد ما يصحى، والاستهلاك بيرجع ينحسب أول ما يصحى.</p>`;
  const st=(cls,t)=>`<span class="st ${cls}">${t}</span>`,W=v=>`<span dir="ltr">${num(v,0)} W</span>`;
  const status=x=>{const L=x.live;if(!L)return st('no','ما في قراءة');
    if(x.key==='dryer')return L.state==='run'?st('part',`شغّالة · ${W(L.power)}`):st('wait','واقفة');
    if(L.online===false)return st('no','مش متصل');if(!L.on)return st('wait','مطفي');
    if(x.key==='geyser')return L.power>=HEATING?st('part',`عم يسخّن · ${W(L.power)}`):st('done','شغّال · مش عم يسخّن');
    if(x.key==='living'&&L.power<HEATING)return st('wait','الكهربا واصلة · المكيف واقف');
    return st('done',`شغّال · ${W(L.power)}`)};
  const card=x=>{const L=x.live,ok=L&&L.online!==false;
    const own=!L?'':x.key==='bedroom'?`${L.on?`${row('الوضع',esc(AC_MODES[L.mode]||L.mode||'—'))}${row('الدرجة المضبوطة',`${num(L.setpoint,0)}°`)}`:''}${L.temperature!=null?row('حرارة الغرفة',`${num(L.temperature,0)}°`):''}${L.humidity!=null?row('الرطوبة',`${num(L.humidity,0)}%`):''}`
      :x.key==='dryer'?'':`${ok&&L.voltage!=null?row('الفولت',`<span dir="ltr">${num(L.voltage,1)} V</span>`):''}${(L.faults||[]).length?row('<span style="color:var(--red)">عطل</span>',esc(L.faults.map(f=>AC_FAULTS[f]||f).join('، '))):''}`;
    const name=x.key==='dryer'?'':x.key==='geyser'?'الجيزر':'المكيف';
    const ctl=!ok||!DEV_TARGET[x.key]?'':`<div style="display:flex;gap:8px;margin-top:10px">${x.key==='bedroom'&&L.on?`<button class="btn white" data-sp="-1" style="width:auto;padding:8px 16px" ${L.setpoint<=(L.min??16)?'disabled':''}>➖</button>
       <button class="btn white" data-sp="1" style="width:auto;padding:8px 16px" ${L.setpoint>=(L.max??30)?'disabled':''}>➕</button>`:''}
       <button class="btn ${L.on?'white':''}" data-pw="${x.key}">${L.on?'⏻ طفّي '+name:'⏻ شغّل '+name}</button></div>`;
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><b>${DEV_ICON[x.key]} ${EN_NAME[x.key]}</b>${status(x)}</div>
      ${own}<p class="hint" style="margin:6px 0 0">اليوم <span dir="ltr">${num(x.today_kwh,2)}</span> · هالشهر <span dir="ltr">${num(x.month_kwh,2)}</span> kWh${L?.at?` · آخر قراءة ${esc(clock(L.at))}`:''}${x.key==='dryer'?' · قراءة بس، بدون تحكم':''}</p>${ctl}</div>`};
  // Older lists (before device_events) still have the ACs' own events.
  const events=(CAT.device_events||[...(CAT.breaker?.events||[]).map(e=>({...e,device:'living'})),...(CAT.samsung?.events||[]).map(e=>({...e,device:'bedroom'}))]
    .sort((a,b)=>String(b.at).localeCompare(String(a.at)))).slice(0,15);
  const what=e=>e.kind==='phone'?phoneEvent(e.detail):e.kind==='fault'?`عطل: ${AC_FAULTS[e.detail]||e.detail}`:AC_EVENTS[e.kind]||e.kind;
  const today=devs.reduce((t,x)=>t+(x.today_kwh||0),0);
  openSheet(`${head('🏠 الأجهزة')}
   <div class="card">${box}<button class="btn white" id="devRefresh" style="margin-top:10px">🔄 حدّث الحالة</button>
    ${age==null||age>3?`<button class="btn" id="devFix" style="margin-top:8px">🛠️ صلّح البوكس</button><p class="hint" style="margin:6px 0 0">الكمبيوتر بيدوّر عليه على شبكة البيت وبيشغّل برنامجه إذا كان واقف. لازم الكمبيوتر يكون شغّال.</p>`:''}</div>
   <div class="kpis"><div class="kpi"><small>اليوم</small><b class="num"><span dir="ltr">${num(today,2)} kWh</span></b></div>
    <div class="kpi"><small>هالشهر</small><b class="num"><span dir="ltr">${num(en.month_kwh,2)} kWh</span></b></div></div>
   ${devs.map(card).join('')}
   ${events.length?`<div class="card"><div class="sub">شو صار</div>${events.map(e=>row(`${enDot(e.device)} ${EN_NAME[e.device]}: ${esc(what(e))}`,esc(when(e.at)))).join('')}</div>`:''}
   <p class="hint" style="text-align:center">الحالة من البوكس، بيبعثها كل دقيقة وهو صاحي. الأوامر من هون بتروح للبوكس عن طريق Drive وبتاخذ 10–20 ثانية. الأرقام والرسومات بصفحة الطاقة.</p>`,'devices');
  $('#devRefresh').onclick=e=>withBusy(e.currentTarget,()=>refreshDevices(true));
  $('#devFix')&&($('#devFix').onclick=e=>boxFix(e.currentTarget,()=>devicesScreen(true)));
  sheet.querySelectorAll('[data-pw]').forEach(b=>b.onclick=()=>{const x=devs.find(d=>d.key===b.dataset.pw),on=!x.live.on;
    deviceCmd({target:DEV_TARGET[x.key],kind:'power',value:on},`${on?'تشغّل':'تطفّي'} ${EN_NAME[x.key]}؟`,`${on?'اشتغل':'انطفى'} ${EN_NAME[x.key]} ✓`,()=>devicesScreen(true))});
  sheet.querySelectorAll('[data-sp]').forEach(b=>b.onclick=()=>{const L=devs.find(d=>d.key==='bedroom').live,v=Number(L.setpoint)+Number(b.dataset.sp);
    deviceCmd({target:'samsung',kind:'setpoint',value:v},null,`صارت الدرجة ${v}° ✓`,()=>devicesScreen(true))});
  if(!again)refreshDevices(false);
}

// ---------- energy: every appliance measured, in kWh (the computer's "Energy" page) ----------
const EN_NAME={living:'مكيف الصالون',bedroom:'مكيف غرفة النوم',dryer:'النشافة',geyser:'الجيزر'};
const EN_COLOR={living:'var(--brand,#5b5cf0)',bedroom:'#0ea5a4',dryer:'#f59e0b',geyser:'#e11d48'};
const EN={tab:'daily',device:'all',back:0,sel:null};   // back = how many periods before the current one; sel = the bar tapped
const enKw=v=>`<span dir="ltr">${num(v||0,2)} kWh</span>`;
const enDay=s=>new Date(s+'T00:00:00'),enIso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const enDm=s=>{const d=enDay(s);return `${d.getDate()}/${d.getMonth()+1}`};
// A label with words (a month name) keeps the page's direction, with only its dates left to right.
const enLabel=s=>/[ء-ي]/.test(s)?esc(s).replace(/\(([^)]*)\)/,(m,x)=>`(<bdi dir="ltr">${x}</bdi>)`):`<bdi dir="ltr">${esc(s)}</bdi>`;
const enDot=k=>`<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${EN_COLOR[k]}"></span>`;
// The periods of each tab, newest last: {label, items:[{label, tick, from/to | month}]} (same as static/js/energy.js).
function enPeriods(d){
  const months=d.months.filter(m=>m.first<=d.today);
  if(EN.tab==='hourly')return [{label:'اليوم',hourly:true}];
  if(EN.tab==='monthly'){
    // A month that starts late (on the 26th) is named after the calendar month most of its days are in.
    const name=(m,opt)=>enDay(d.month_start_day>=15?m.last:m.first).toLocaleDateString('ar-u-nu-latn',opt);
    return [{label:`${name(months[0],{month:'short',year:'numeric'})} – ${name(months[months.length-1],{month:'short',year:'numeric'})}`,
      items:months.map((m,i)=>({label:`${name(m,{month:'long',year:'numeric'})} (${enDm(m.first)} – ${enDm(m.last)})`,tick:months.length<9||(months.length-1-i)%2===0?name(m,{month:'short'}).slice(0,3):'',month:m}))}];
  }
  if(EN.tab==='weekly'){   // 12 weeks a page, weeks from Sunday
    const end=enDay(d.today);end.setDate(end.getDate()-end.getDay());const out=[];
    for(let p=0;p<4;p++){const items=[];for(let i=11;i>=0;i--){const a=new Date(end);a.setDate(a.getDate()-7*(i+12*p));const b=new Date(a);b.setDate(b.getDate()+6);
      items.push({label:`${enDm(enIso(a))} – ${enDm(enIso(b))}`,tick:i%3===0?enDm(enIso(a)):'',from:enIso(a),to:enIso(b)})}
      out.unshift({label:`${items[0].label.split(' – ')[0]} – ${items[11].label.split(' – ')[1]}`,items})}
    return out;
  }
  return months.map(m=>{const items=[];for(let x=enDay(m.first);enIso(x)<=m.last;x.setDate(x.getDate()+1))items.push({label:enDm(enIso(x)),from:enIso(x),to:enIso(x),future:enIso(x)>d.today});
    items.forEach((it,i)=>it.tick=i===0||i===items.length-1||(i%7===0&&items.length-1-i>3)?it.label:'');return {label:`${enDm(m.first)} – ${enDm(m.last)}`,items}});
}
const enTotal=(dict,from,to)=>{let t=0,any=false;for(const [k,v] of Object.entries(dict||{}))if(k>=from&&k<=to){t+=v;any=true}return any?t:null};
function energyScreen(){
  const d=CAT?.energy;if(!d||!d.devices.length)return toast('ما في بيانات للطاقة لسا',true);
  const series=d.devices.filter(x=>EN.device==='all'||x.key===EN.device);
  const ps=enPeriods(d),idx=Math.max(0,ps.length-1-EN.back),p=ps[idx];
  const items=p.hourly?[...Array(24).keys()].map(h=>({label:`الساعة ${hour12(h)}`,tick:[0,6,12,18,23].includes(h)?hour12(h):'',parts:series.map(s=>(d.hourly[s.key]||[])[h]??null)}))
    :p.items.map(it=>({...it,parts:series.map(s=>it.month?it.month[s.key]??null:enTotal(d.daily[s.key],it.from,it.to))}));
  const sums=items.map(x=>x.parts.reduce((t,v)=>t+(v||0),0)),tot=sums.reduce((a,b)=>a+b,0),top=Math.max(0.001,...sums);
  const counted=items.filter(x=>!x.future&&x.parts.some(v=>v!=null)).length,peak=sums.indexOf(Math.max(...sums));
  const unit={hourly:'بالساعة',daily:'باليوم',weekly:'بالأسبوع',monthly:'بالشهر'}[EN.tab];
  const sel=EN.sel!=null&&items[EN.sel]?EN.sel:null;
  const chart=`<div style="display:flex;align-items:flex-end;gap:${items.length>20?1:3}px;height:120px;direction:ltr;margin-top:8px">${items.map((x,i)=>{const op=x.future?.35:sel!=null&&sel!==i?.45:1;
      return `<button data-bar="${i}" aria-label="${esc(x.label)}" style="flex:1;height:100%;display:flex;flex-direction:column-reverse;padding:0;border:0;background:none;opacity:${op}">${sums[i]
        ?x.parts.map((v,j)=>v?`<span style="display:block;height:${Math.max(2,v/top*116)}px;background:${EN_COLOR[series[j].key]}"></span>`:'').join('')
        :'<span style="display:block;height:2px;background:var(--border,#e5e7eb)"></span>'}</button>`}).join('')}</div>
    <div style="display:flex;direction:ltr;font-size:13px;color:var(--muted)">${items.map(x=>`<span style="flex:1;text-align:center;white-space:nowrap;overflow:visible">${esc(x.tick||'')}</span>`).join('')}</div>`;
  const picked=sel==null?'<p class="hint" style="margin:6px 0 0">اكبس على أي عمود لتشوف رقمه.</p>'
    :`<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--soft,#f4f5fb)"><b>${enLabel(items[sel].label)}</b><br>${enKw(sums[sel])}
      ${series.length>1?`<br><small class="hint">${series.map((s,j)=>`${enDot(s.key)} ${EN_NAME[s.key]} ${items[sel].parts[j]==null?'—':num(items[sel].parts[j],2)}`).join(' · ')}</small>`:''}</div>`;
  const diff=d.month_kwh-d.same_period_last_month_kwh,most=[...d.devices].sort((a,b)=>b.month_kwh-a.month_kwh)[0],today=d.devices.reduce((t,x)=>t+(x.today_kwh||0),0);
  const live=x=>{const L=x.live;if(!L)return '';if(x.key==='dryer')return L.state==='run'?`<span class="st part">شغّالة · ${num(L.power,0)} W</span>`:'';
    // The water heater's breaker stays on while its thermostat has it idle: heating only above a few watts.
    if(x.key==='geyser')return L.online===false?'':!L.on?'<span class="st no">مطفي</span>':L.power>=50?`<span class="st wait">عم يسخّن · ${num(L.power,0)} W</span>`:'<span class="st done">شغّال</span>';
    // The breaker stays on with the AC on standby (a few watts): only real use counts as running.
    return L.online!==false&&L.on&&(x.key!=='living'||L.power>=50)?`<span class="st done">شغّال · ${num(L.power,0)} W</span>`:''};
  const tab=(k,l)=>`<button type="button" class="${EN.tab===k?'on':''}" data-tab="${k}">${l}</button>`;
  const chip=(k,l)=>`<button type="button" class="${EN.device===k?'on':''}" data-dev="${k}" style="font-size:13.5px;padding:8px 4px">${k!=='all'?enDot(k)+' ':''}${l}</button>`;
  const short={living:'الصالون',bedroom:'غرفة النوم',dryer:'النشافة',geyser:'الجيزر'};
  openSheet(`${head('⚡ الطاقة')}
   <div class="kpis"><div class="kpi"><small>هالشهر (<bdi dir="ltr">${enDm(d.month_first)} – ${enDm(d.month_last)}</bdi>)</small><b class="num">${enKw(d.month_kwh)}</b>
      <small>${d.same_period_last_month_kwh||d.month_kwh?`<span style="color:${diff>0?'var(--red)':'var(--green)'}">${diff>0?'▲':'▼'} ${num(Math.abs(diff),2)}</span> ${diff>0?'أكثر':'أقل'} من نفس الأيام بالشهر الماضي`:''}</small></div>
    <div class="kpi"><small>المتوقع لآخر الشهر</small><b class="num">${d.estimate_kwh==null?'—':enKw(d.estimate_kwh)}</b><small>على نفس المعدّل</small></div>
    <div class="kpi"><small>الشهر الماضي</small><b class="num">${enKw(d.last_month_kwh)}</b></div>
    <div class="kpi"><small>اليوم</small><b class="num">${enKw(today)}</b></div></div>
   <div class="card"><div class="sub">الأجهزة هالشهر</div>${most&&most.month_kwh>0?`<p class="hint" style="margin:0 0 4px">${EN_NAME[most.key]} الأكثر استهلاكاً</p>`:''}
    ${d.devices.map(x=>{const share=d.month_kwh?x.month_kwh/d.month_kwh*100:0;
      return `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">
        <span>${enDot(x.key)} <b>${EN_NAME[x.key]}</b> ${live(x)}</span><span>${enKw(x.month_kwh)} <small class="hint" dir="ltr">${num(share,0)}%</small></span></div>
        <div style="height:8px;border-radius:9px;background:var(--border,#eef0f5);margin-top:6px;overflow:hidden"><div style="height:100%;width:${share}%;background:${EN_COLOR[x.key]}"></div></div>
        <small class="hint">الشهر الماضي ${num(x.last_month_kwh,2)} · اليوم <bdi>${num(x.today_kwh,2)} kWh</bdi></small></div>`}).join('')}</div>
   <div class="card"><div class="sub">السجل</div>
    <div class="seg" style="margin-bottom:6px">${tab('hourly','ساعة')}${tab('daily','يوم')}${tab('weekly','أسبوع')}${tab('monthly','شهر')}</div>
    <div class="seg">${chip('all','الكل')}${d.devices.map(x=>chip(x.key,short[x.key])).join('')}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:10px 0 4px;direction:ltr">
     <button class="btn white" id="enOlder" style="width:auto;padding:6px 14px" ${idx===0?'disabled':''} aria-label="أقدم">‹</button>
     <b dir="rtl">${enLabel(p.label)}</b>
     <button class="btn white" id="enNewer" style="width:auto;padding:6px 14px" ${EN.back===0?'disabled':''} aria-label="أحدث">›</button></div>
    ${row('المجموع',`<b>${enKw(tot)}</b>`)}${counted?row(`المعدّل ${unit}`,enKw(tot/counted)):''}${tot>0?row('الأعلى',`${enKw(sums[peak])} <small class="hint">${enLabel(items[peak].label)}</small>`):''}
    ${chart}${picked}</div>
   <p class="hint" style="text-align:center">الأيام قبل ما يبلّش البرنامج يقيس الجهاز منقولة من سجل SmartThings. التكلفة بتنحسب بعدين على تعرفة البرنامج.</p>`,'energy');
  sheet.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{EN.tab=b.dataset.tab;EN.back=0;EN.sel=null;energyScreen()});
  sheet.querySelectorAll('[data-dev]').forEach(b=>b.onclick=()=>{EN.device=b.dataset.dev;energyScreen()});
  sheet.querySelectorAll('[data-bar]').forEach(b=>b.onclick=()=>{const i=+b.dataset.bar;EN.sel=EN.sel===i?null:i;energyScreen()});
  $('#enOlder').onclick=()=>{EN.back++;EN.sel=null;energyScreen()};
  $('#enNewer').onclick=()=>{EN.back=Math.max(0,EN.back-1);EN.sel=null;energyScreen()};
}

// ---------- debts and installments: the details and every payment ----------
const OB_KIND={installment:'قسط',owed_to_me:'إلي عند حدا',i_owe:'علي لحدا'};
const isLate=o=>!!o.open&&!!o.next_due_date&&o.next_due_date<today();   // of today, also when the lists are older
const findOb=oid=>[...(CAT.obligations||[]),...(CAT.archived_obligations||[])].find(x=>String(x.id)===String(oid));
async function debtsScreen(){
  if(!CAT)return toast('حدّث القوائم من Drive أول',true);
  const ch=await pendingChanges(),fresh=(await allEntries()).filter(e=>e.type==='obligation'&&!e.uploaded_at);
  const obs=(CAT.obligations||[]).slice().sort((a,b)=>(b.open-a.open)||String(a.next_due_date||'9').localeCompare(String(b.next_due_date||'9')));
  const sum=k=>obs.filter(o=>o.kind===k&&o.open).reduce((t,o)=>t+Number(o.remaining||0),0);
  const bar=p=>`<div style="height:6px;border-radius:9px;background:var(--border);margin-top:6px;overflow:hidden"><div style="height:100%;width:${Math.min(100,Math.max(0,Number(p)||0))}%;background:var(--green)"></div></div>`;
  const arch=CAT.archived_obligations||[];
  openSheet(`${head('الديون والأقساط')}
   <div class="kpis"><div class="kpi"><small>باقي الأقساط</small><b class="num">${money(sum('installment'))}</b></div><div class="kpi"><small>علي لحدا</small><b class="num">${money(sum('i_owe'))}</b></div>
    <div class="kpi wide"><small>إلي عند الناس</small><b class="num">${money(sum('owed_to_me'))}</b></div></div>
   <button class="btn" id="dNew" style="margin-bottom:12px">➕ دين أو قسط جديد</button>
   ${fresh.length?`<div class="card"><div class="sub">لسا ما انرفعوا</div>${fresh.map(e=>`<div class="line"><span class="grow"><span>${esc(e.data.name)} <span class="st edit">بانتظار الحفظ</span></span><small>${OB_KIND[e.data.kind]||''}</small></span><b class="num">${money(e.data.total_amount)}</b></div>`).join('')}</div>`:''}
   <div class="card">${obs.length?obs.map(o=>`<button class="line" data-ob="${o.id}" style="display:block"><span style="display:flex;justify-content:space-between;gap:8px"><span class="grow"><span>${esc(o.name)} <span class="st ${o.open?(isLate(o)?'wait':'part'):'done'}" style="display:inline-block">${o.open?(isLate(o)?'متأخر':OB_KIND[o.kind]||''):'خلص ✓'}</span> ${tag(ch['obligation:'+o.id])}</span>
      <small>${o.next_due_date?`الاستحقاق الجاي ${dmy(o.next_due_date)}`:o.counterparty?esc(o.counterparty):''}</small></span><span style="text-align:left"><b class="num">${money(o.remaining)}</b><br><small>باقي</small></span></span>${bar(o.progress)}</button>`).join('')
     :'<div class="empty">ما في ديون أو أقساط.</div>'}</div>
   ${arch.length?`<div class="card"><div class="sub">المؤرشفة (${arch.length})</div>${arch.map(o=>`<button class="line" data-ob="${o.id}"><span class="grow"><span>${esc(o.name)} ${tag(ch['obligation:'+o.id])}</span><small>${OB_KIND[o.kind]||''}</small></span><b class="num">${money(o.total)}</b></button>`).join('')}</div>`:''}`,'debts');
  $('#dNew').onclick=()=>obligationForm();
  sheet.querySelectorAll('[data-ob]').forEach(b=>b.onclick=()=>debtDetail(b.dataset.ob));
}
async function debtDetail(oid){
  const o=findOb(oid);if(!o)return;const ch=await pendingChanges(),mine=ch['obligation:'+o.id],arch=o.status==='archived';
  const inst=o.total_installments?`${o.paid_installments} / ${o.total_installments}`:'—';
  openSheet(`${head(esc(o.name))}
   ${arch?'<p class="warn">هالحساب مؤرشف. رجّعه لتسجّل عليه دفعات.</p>':''}
   ${mine?`<p class="warn">${mine.type==='delete'?'في طلب حذف لهالحساب لسا ما انرفع.':'في تعديل لهالحساب لسا ما انرفع.'}</p>`:''}
   <div class="kpis"><div class="kpi"><small>الباقي</small><b class="num">${money(o.remaining)}</b></div><div class="kpi"><small>المدفوع</small><b class="num">${money(o.paid)}</b></div>
    <div class="kpi wide"><small>الإجمالي · ${num(o.progress,1)}% انْدفع</small><b class="num">${money(o.total)}</b></div></div>
   <div class="card">${row('النوع',OB_KIND[o.kind]||o.kind)}${o.counterparty?row('مع مين',esc(o.counterparty)):''}${o.monthly_amount?row('القسط الشهري',money(o.monthly_amount)):''}
     ${o.kind==='installment'?row('الأقساط المدفوعة',inst):''}${o.first_due_date?row('أول استحقاق',dmy(o.first_due_date)):''}
     ${o.next_due_date?row(isLate(o)?'<span style="color:var(--red)">الاستحقاق الجاي (متأخر)</span>':'الاستحقاق الجاي',dmy(o.next_due_date)):''}
     ${o.notes?`<p class="hint">${esc(o.notes)}</p>`:''}</div>
   <div class="card"><div class="sub">كل الدفعات (${(o.payments||[]).length})</div>${(o.payments||[]).map(p=>{const c=ch['payment:'+p.id],x=withChange(p,c);return `<button class="line ${c?.type==='delete'?'gone':''}" data-pay="${p.id}"><span class="grow"><span>${dmy(x.paid_on)} ${tag(c)}</span><small>${esc(x.notes||'')}</small></span><b class="num">${money(x.amount)}</b></button>`}).join('')||'<div class="empty">ما في دفعات.</div>'}</div>
   ${o.open?'<button class="btn" id="dPay">💳 سجّل دفعة</button>':''}
   <button class="btn white" id="dEdit" style="margin-top:10px">✏️ عدّل</button>
   <button class="btn white" id="dArch" style="margin-top:10px">${arch?'↩️ رجّعه من الأرشيف':'📦 سكّره (أرشفة)'}</button>
   ${(o.payments||[]).length?'':'<button class="btn danger" id="dDel" style="margin-top:10px">🗑 احذف</button>'}
   ${mine?'<button class="btn white" id="dUndo" style="margin-top:10px">ألغِ الطلب اللي لسا ما انرفع</button>':''}
   <button class="btn white" id="dBack" style="margin-top:10px">رجوع للديون</button>`,'debt:'+oid);
  $('#dBack').onclick=debtsScreen;
  $('#dPay')&&($('#dPay').onclick=()=>payDebt(o.id));
  sheet.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>editRecord('payment',b.dataset.pay,()=>debtDetail(o.id)));
  $('#dEdit').onclick=()=>obligationForm(o);
  $('#dArch').onclick=()=>{const to=arch?'active':'archived';
    if(!arch&&o.remaining>.0005&&!confirm(`لسا باقي عليه ${money(o.remaining)}. تسكّره وتخبّيه من القائمة؟`))return;
    queueObligation(o,'edit',{changes:{status:to},before:{status:o.status}},to==='archived'?'انحفظ ✓ بيتسكّر أول ما يترفع':'انحفظ ✓ بيرجع أول ما يترفع')};
  $('#dDel')&&($('#dDel').onclick=()=>{if(confirm(`تحذف "${o.name}"؟ بينحذف من البرنامج أول ما يصير في نت.`))queueObligation(o,'delete',{before:{}},'انحفظ طلب الحذف ✓')});
  $('#dUndo')&&($('#dUndo').onclick=async()=>{if(await takeBack(mine.id))toast('انلغى الطلب');debtDetail(o.id)});
}
// The payment form with this debt chosen.
function payDebt(id){paymentForm();const s=$('#fOb');if(s){s.value=String(id);s.dispatchEvent(new Event('change'))}}
// An edit or delete of a debt, saved like the other edits (editRecord) and checked against the version the phone saw.
async function queueObligation(o,type,data,msg){
  if(!o.v)return toast('حدّث القوائم من Drive أول، وبعدين جرّب',true);
  const old=(await pendingChanges())['obligation:'+o.id];if(old)await delEntry(old.id);
  await putEntry({id:crypto.randomUUID(),type,created_at:new Date().toISOString(),period_id:null,period_label:'',data:{kind:'obligation',id:Number(o.id),v:o.v,label:o.name,...data},photos:[]});
  toast(msg);await (type==='delete'?debtsScreen():debtDetail(o.id));syncNow()}
// New debt or installment (o empty), or edit an existing one.
function obligationForm(o){
  const edit=!!o,locked=edit&&(o.payments||[]).length>0,k0=o?.kind||'installment';
  openSheet(`${head(edit?'تعديل '+esc(o.name):'دين أو قسط جديد')}<div class="card">
   <div class="field"><label>النوع</label><select id="oKind" ${locked?'disabled':''}>${Object.entries(OB_KIND).map(([k,l])=>`<option value="${k}" ${k===k0?'selected':''}>${l}</option>`).join('')}</select>
     ${locked?'<span class="hint">النوع ما بيتغيّر بعد ما انسجّلت دفعات.</span>':''}</div>
   <div class="field"><label>الاسم</label><input id="oName" value="${esc(o?.name||'')}" maxlength="140"></div>
   <div class="field"><label>مع مين (اختياري)</label><input id="oWho" value="${esc(o?.counterparty||'')}" maxlength="140"></div>
   <div class="field"><label>المبلغ الكلي (JOD)</label><input id="oTotal" type="number" inputmode="decimal" step="0.001" value="${o?.total_amount??''}">${edit&&o.paid>0?`<span class="hint">اندفع منه ${money(o.paid)}</span>`:''}</div>
   <div id="oInst"><div class="row"><div class="field"><label>القسط الشهري</label><input id="oMonthly" type="number" inputmode="decimal" step="0.001" value="${o?.monthly_amount||''}"></div>
     <div class="field"><label>عدد الأقساط (اختياري)</label><input id="oPlan" type="number" inputmode="numeric" step="1" value="${o?.planned_installments??''}"></div></div></div>
   <div class="field"><label id="oDueL">أول استحقاق</label><input id="oDue" type="date" value="${esc(String(o?.first_due_date||'').slice(0,10))}"></div>
   <div class="field"><label>ملاحظات</label><input id="oNotes" value="${esc(o?.notes||'')}"></div>
   <button class="btn" id="oSave">${edit?'احفظ التعديل':'احفظ'}</button>
   <button class="btn white" id="oBack" style="margin-top:10px">رجوع</button></div>`,edit?'debt_form:'+o.id:'debt_form');
  const kindNow=()=>$('#oKind').value,show=()=>{const inst=kindNow()==='installment';$('#oInst').classList.toggle('hidden',!inst);$('#oDueL').textContent=inst?'أول استحقاق':'موعد السداد (اختياري)'};show();
  $('#oKind').onchange=show;$('#oBack').onclick=closeSheet;
  $('#oSave').onclick=()=>{const inst=kindNow()==='installment',total=numv('oTotal'),plan=inst?numv('oPlan'):null;
    const d={name:val('oName'),kind:kindNow(),counterparty:val('oWho'),total_amount:total,monthly_amount:inst?(numv('oMonthly')||0):0,
      planned_installments:plan,first_due_date:val('oDue')||null,notes:val('oNotes')};
    if(!d.name)return toast('اكتب الاسم',true);if(!(total>0))return toast('اكتب المبلغ الكلي',true);
    if(d.monthly_amount<0)return toast('القسط الشهري غير صحيح',true);
    if(plan!==null&&!(Number.isInteger(plan)&&plan>=1&&plan<=1200))return toast('عدد الأقساط رقم صحيح بين 1 و 1200',true);
    if(!edit)return putEntry({id:crypto.randomUUID(),type:'obligation',created_at:new Date().toISOString(),period_id:null,period_label:'',data:d,photos:[]})
      .then(async()=>{toast(navigator.onLine?'انحفظ ✓ وبيترفع هلأ':'انحفظ على الآيفون ✓');await debtsScreen();syncNow()});
    if(total+.001<Number(o.paid||0))return toast(`المبلغ الكلي أقل من اللي اندفع (${money(o.paid)})`,true);
    const same=(a,b)=>typeof b==='number'||typeof a==='number'?(a==null||a==='')===(b==null||b==='')&&Math.abs(Number(a||0)-Number(b||0))<.0005:String(a??'')===String(b??'');
    const changes={};for(const [k,v] of Object.entries(d))if(!same(k==='first_due_date'?String(o[k]||'').slice(0,10)||null:o[k],v))changes[k]=v;
    if(!Object.keys(changes).length)return toast('ما غيّرت شي');
    queueObligation(o,'edit',{changes,before:Object.fromEntries(Object.keys(changes).map(k=>[k,o[k]??null]))},'انحفظ التعديل ✓')};
}

