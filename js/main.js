// Settings, the home screen, theme, and app start-up. Loaded last.
'use strict';
// ---------- settings ----------
async function openSettings(){
  const cid=await kvGet('client_id')||'',key=await kvGet('key');
  openSheet(`${head('الإعدادات')}<div class="card"><h2>الربط مع Google</h2>
   <div class="field"><label>Google Client ID (نوع Web)</label><input id="sCid" dir="ltr" value="${esc(cid)}" placeholder="....apps.googleusercontent.com"></div>
   <p class="hint">رابط هالصفحة اللي لازم تحطه بـ Google: <code>${esc(appUrl())}</code></p>
   <button class="btn" id="sSave">احفظ</button></div>
   <div class="card"><h2>مين بيستعمل هالموبايل؟</h2>
    <div class="seg"><button type="button" data-mode="full" class="${MODE==='full'?'on':''}">أنا (كل الدفتر)</button><button type="button" data-mode="shop" class="${MODE==='shop'?'on':''}">شخص ثاني (الأغراض بس)</button></div>
    <div class="field"><label>الاسم اللي بيبيّن جنب الأغراض</label><input id="sMyName" value="${esc(MYNAME)}" placeholder="مثلاً سارة"></div>
    <p class="hint">"الأغراض بس": بيفتح على قائمة الأغراض، بحساب Google تبع الشخص نفسه، وما بيشوف أي مصاريف أو مبالغ. لازم صاحب البرنامج يشارك معه القائمة أول.</p></div>
   <div class="card"><h2>المظهر</h2><div class="seg">${[['auto','تلقائي'],['light','فاتح'],['dark','غامق']].map(([k,l])=>`<button type="button" data-th="${k}" class="${(localStorage.getItem('hm-theme')||'auto')===k?'on':''}">${l}</button>`).join('')}</div></div>
   <div class="card"><h2>التشفير</h2><p class="hint">${key?'كلمة التشفير محفوظة على هالآيفون.':'لسا ما دخلت كلمة التشفير. بتنطلب أول مرة بتحدّث القوائم.'}</p>
   <button class="btn white" id="sForget">انسَ كلمة التشفير</button></div>`,'settings');
  $('#sSave').onclick=async()=>{const v=val('sCid');if(v&&!v.endsWith('.apps.googleusercontent.com'))return toast('الرقم لازم يخلص بـ .apps.googleusercontent.com',true);await kvSet('client_id',v);await forgetAccount();TYPED=false;toast('انحفظ ✓')};
  $('#sMyName').onchange=async()=>{MYNAME=val('sMyName');await kvSet('myName',MYNAME)};
  sheet.querySelectorAll('[data-mode]').forEach(b=>b.onclick=async()=>{if(b.dataset.mode===MODE)return;
    MYNAME=val('sMyName');await kvSet('myName',MYNAME);MODE=b.dataset.mode;await kvSet('mode',MODE);
    // Switching changes the Google access asked for, so the old sign-in is dropped.
    await forgetAccount();toast(MODE==='shop'?'صار الموبايل للأغراض بس':'رجع الدفتر كامل');
    if(MODE==='shop'){SHOPDATA=await kvGet('shopData');SHOPOPS=await kvGet('shopOps')||[];TRAIL=[];shoppingScreen()}else goHome(0)});
  sheet.querySelectorAll('[data-th]').forEach(b=>b.onclick=()=>{try{localStorage.setItem('hm-theme',b.dataset.th)}catch{}applyTheme();sheet.querySelectorAll('[data-th]').forEach(x=>x.classList.toggle('on',x===b))});
  $('#sForget').onclick=async()=>{await kvDel('key');toast('انمسحت كلمة التشفير من الآيفون');openSettings()};
}

// ---------- home ----------
// Drawn again only when it says something else: a tap on it is not lost when new lists arrive.
const draw=(e,html)=>{if(e.drawn!==html)e.innerHTML=e.drawn=html};
// The top of the home page, from the numbers of the lists: the month, what is late, the electricity, the next installment,
// the gas and the shopping. What was settled here counts at once: an expense marked paid, a payment on a debt.
async function homeSummary(pending){
  if(!$('#month'))return;   // right after an update the phone can briefly have the new code with the old page
  const show=(id,on)=>$('#'+id).classList.toggle('hidden',!on),box=(id,...parts)=>[...$('#'+id).children].forEach((x,i)=>draw(x,parts[i]));
  const p=CAT?.periods?.[0],S=CAT?.summary?.[p?.id],none='حدّث القوائم أول';show('month',S);
  if(S){
    const due=(await expensesOf(p.id)).map(e=>e.gone?0:toPay(e.x)).filter(v=>v>0),pays=Number(S.salary)>0,over=S.remaining<0;
    draw($('#openView'),`<span class="ends"><b>شهر ${monthLabel(p.period_date)}${p.status==='closed'?' 🔒':''}</b><span class="go">التفاصيل ‹</span></span>
     <small>${!pays?'المصروف':over?'المصروف زايد عن الدخل بـ':'باقي معك'}</small><b class="num"${pays&&over?' style="color:var(--red)"':''}>${money(pays?Math.abs(S.remaining):S.actual)}</b>
     ${pays?`<span class="bar"><i style="width:${Math.min(100,S.actual/S.salary*100)}%${over?';background:var(--red)':''}"></i></span>`:''}
     <span class="ends"><span>${pays?`المصروف <bdi>${num(S.actual,2)}</bdi> من <bdi>${num(S.salary,2)}</bdi>`:'اكتب دخل الشهر بالتفاصيل، وبيطلعلك الباقي'}</span>${S.actual>0&&!due.length?'<span class="st done">كله مدفوع ✓</span>':''}</span>`);
    show('openUnpaid',due.length);draw($('#openUnpaid'),`${many(due.length,'مصروف واحد لسا ما اندفع','مصروفين لسا ما اندفعوا','مصاريف لسا ما اندفعوا','مصروف لسا ما اندفعوا')} · ${money(due.reduce((a,b)=>a+b,0))}\u00a0‹`)}
  const debts=(CAT?.obligations||[]).filter(o=>o.open&&o.next_due_date).sort((a,b)=>a.next_due_date.localeCompare(b.next_due_date));
  const paid=pending.filter(e=>e.type==='payment').map(e=>e.data.obligation_id),late=debts.filter(o=>isLate(o)&&!paid.includes(o.id));
  // An installment, or all that is left of a debt without one.
  const part=o=>o.kind==='installment'&&o.monthly_amount>0?Math.min(o.monthly_amount,o.remaining):o.remaining;
  const said=o=>{const v=`<bdi>${num(part(o))} JOD</bdi>`,old=Date.now()-Date.parse(o.next_due_date)>3e10,d=(old?dmy:dayMonth)(o.next_due_date);return o.kind==='installment'?`قسط ${v} متأخر من ${d}`:`${o.kind==='i_owe'?'عليك':'إلك'} ${v}، كان موعدها ${d}`};
  show('late',late.length);draw($('#late'),`<b>⚠️ بدها انتباه</b>${late.map(o=>`<div class="line"><button data-open="debt:${o.id}"><span class="grow"><span>${esc(o.name)}</span><small>${said(o)}</small></span></button><button class="btn soft" data-pay="${o.id}">سجّل دفعة</button></div>`).join('')}`);
  const next=debts.filter(o=>!isLate(o)&&o.kind!=='owed_to_me'),first=next.filter(o=>o.next_due_date===next[0].next_due_date);
  box('openNext','💳 القسط الجاي',first.length?money(first.reduce((t,o)=>t+part(o),0)):'—',first.length?`${first.map(o=>esc(o.name)).join(' + ')} · ${dayMonth(first[0].next_due_date)}`:CAT?'ما في أقساط جاي':none);
  $('#openNext').dataset.open=first.length===1?'debt:'+first[0].id:'debts';
  const {total,expected,readings}=(await followData()).now;
  box('openFollow',`⚡ الكهربا${total?` لحد ${dayMonth(total.day)}`:''}`,total?jd(total.cost.total):'—',expected?`الفاتورة المتوقعة حوالي <bdi>${num(expected.total,0)}</bdi>`:!CAT?none:total?'الفاتورة المتوقعة بتبيّن بعد كم يوم':readings.length?'اقرأ العداد الرئيسي كمان':'ما في قراءات من آخر فاتورة');
  // The cylinder that runs out first.
  const gas=(await gasState()).sort((a,b)=>(a.left??1e9)-(b.left??1e9)),g=gas[0];
  box('openGas',`🔥 الغاز${gas.length>1?` · ${esc(g.cylinder)}`:''}`,!g.last?'—':g.left==null?swapped(g):g.left>0?`باقي ${days(g.left)}`:'غالباً خلصت',!g.last?'سجّل تبديل الجرة':g.left==null?'آخر تبديل للجرة':`${g.left>0?'تقريباً · ':''}تبدّلت ${swapped(g)}`);
  $('#openGas b').classList.toggle('low',g.left!=null&&g.left<=3);
  const items=(await shopView()).items,left=items.filter(x=>!x.in_cart).length;
  box('openShop','🛒 الأغراض',left,left?'باقي بالقائمة':items.length?'كله صار بالسلة':'القائمة فاضية');
  show('energyLink',CAT?.energy?.devices?.length);
}
// The month on the home page, in "my data": all of it, or straight at what is not paid yet.
async function openMonth(filter='all'){
  Object.assign(VIEW,{pid:CAT?.periods?.[0]?.id??null,filter,cat:''});await openTop('my_data');
  if(filter!=='all'&&onPage('my_data'))sheet.scrollTop=$('#vList').offsetTop-sheet.querySelector('.top').offsetHeight-12}
// Under the name of the app: how old the numbers are. A tap brings new ones.
function lastUpdate(){const m=Math.floor((Date.now()-Date.parse(CAT?.generated_at))/6e4);
  $('#catInfo').textContent=!CAT?'لسا ما في قوائم — حدّثها من Drive':isNaN(m)?`آخر تحديث ${dmy(CAT.generated_at)}`:`آخر تحديث ${m<1?'هلأ':'قبل '+ago(m)}`}
setInterval(()=>{if(!document.hidden&&!TRAIL.length)lastUpdate()},6e4);
// The list holds only what still needs something: waiting to go up, or refused (with the reason, until it is deleted). What
// was added to the program is not in it any more (drive.js).
async function renderHome(){
  const every=(await allEntries()).filter(e=>!e.uploaded_at).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const pending=every.filter(e=>!e.rejected),list=every.filter(e=>e.type!=='shopping'),refused=list.filter(e=>e.rejected).length;
  await homeSummary(pending).catch(e=>console.warn(e));   // a number that can't be shown never stops the rest
  $('#pendingInfo').textContent=[pending.length&&`${pending.length} بانتظار الرفع`,refused&&(refused===1?'واحد ما انضاف':`${refused} ما انضافوا`)].filter(Boolean).join(' · ');
  $('#uploadBtn').textContent=pending.length?`⬆️ ارفع على Drive (${pending.length})`:'⬆️ ارفع على Drive';
  // Reminder when entries wait: a sign-in button if Google needs it, otherwise after two days.
  const oldest=pending.reduce((m,e)=>Math.min(m,Date.parse(e.created_at)),Date.now()),tok=await validToken(),hasKey=!!(await kvGet('key'));
  const needLogin=pending.length&&navigator.onLine&&hasKey&&!tok,stale=pending.length&&Date.now()-oldest>2*864e5;
  $('#syncBar').classList.toggle('hidden',!(needLogin||stale));
  $('#syncText').textContent=`عندك ${pending.length} ${pending.length===1?'تسجيل':'تسجيلات'} ما انرفعت`+(stale?' من أكثر من يومين':'');
  $('#syncBtn').textContent=needLogin?'سجّل دخول للرفع':'ارفع هلأ';
  lastUpdate();
  const title=e=>{const d=e.data||{};if(e.type==='edit'||e.type==='delete')return `${TYPES[e.type].name}: ${d.label||''}`;if(e.type==='expense')return `${d.mode==='pay'?'دفعة: ':''}${d.name||'مصروف'}`;if(e.type==='payment')return d.obligation_name||'دفعة قسط';if(e.type==='obligation')return `${TYPES.obligation.name}: ${d.name||''}`;if(e.type==='electricity'&&d.approve)return 'فاتورة كهرباء';return TYPES[e.type].name};
  const sub=e=>{const d=e.data||{};if(e.rejected)return `<span style="color:var(--red)">${esc(e.rejected)}</span>`;if(e.type==='gas')return esc(`${d.cylinder} · ${dmy(d.swapped_on)}`);if(e.type==='edit')return esc(Object.keys(d.changes||{}).length+' حقول تغيّرت');if(e.type==='delete')return esc(KIND_AR[d.kind]||'');const amt=e.type==='check'?dials(d):e.type==='electricity'&&d.approve?money(d.invoice_amount):e.type==='obligation'?money(d.total_amount):d.amount?money(d.amount):e.type==='electricity'?`رئيسي ${d.main_current??'—'}`:`روف ${d.roof_current??'—'}`;
    const ph=e.photos?.length?` · 📷 ${e.photos.length}`:'';return `<span class="${e.type==='check'?'':'num'}">${esc(amt)}</span>${e.type==='check'?' · '+dmy(d.read_on):''}${e.period_label?' · '+esc(e.period_label):''}${ph}`};
  $('#list').innerHTML=list.length?list.slice(0,40).map(e=>`<div class="it"><span class="ai ${TYPES[e.type].cls}">${TYPES[e.type].icon}</span>
    <div class="grow"><b>${esc(title(e))}</b><small>${sub(e)}</small></div>${e.rejected?'<span class="st no">ما انضاف</span>':'<span class="st wait">بالآيفون</span>'}<button class="del" data-del="${e.id}" aria-label="حذف">🗑</button></div>`).join('')
    :'<div class="empty">ما في شي بانتظار الرفع. اللي بتسجّله بيضل هون لحد ما ينضاف للبرنامج.</div>';
  $('#list').querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{const e=list.find(x=>x.id===b.dataset.del);
    if(confirm(`تحذف هالتسجيل (${title(e)})؟ لسا ما انحفظ، فرح يضيع.`)){await takeBack(e.id);renderHome()}});
}
function applyTheme(){let t='auto';try{t=localStorage.getItem('hm-theme')||'auto'}catch{}
  const dark=t==='dark'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelector('meta[name=theme-color]').setAttribute('content',dark?'#0f1220':'#5b5cf0')}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',applyTheme);applyTheme();
// A spinner on the button that started the work; the status chip also shows that Drive is being used.
let working=0;
async function withBusy(btn,fn,label){
  const old=btn?.innerHTML;if(btn){btn.classList.add('busy');if(label)btn.textContent=label}
  working++;net();
  try{return await fn()}finally{working--;net();if(btn&&btn.isConnected){btn.classList.remove('busy');if(label)btn.innerHTML=old}}
}
function net(){const on=navigator.onLine;document.querySelectorAll('[data-net]').forEach(c=>{c.textContent=working?'عم يتزامن':on?'متصل':'بدون نت';c.classList.toggle('off',!on&&!working);c.classList.toggle('busy',!!working)})}
addEventListener('online',net);addEventListener('offline',net);

// Each box of the home page opens its page (data-open), and the button of a late debt its payment.
$('#home').addEventListener('click',e=>{const b=e.target.closest('[data-open],[data-pay]');if(b)b.dataset.pay?payDebt(b.dataset.pay):openTop(b.dataset.open)});
$('#openView').onclick=()=>openMonth();$('#openUnpaid')&&($('#openUnpaid').onclick=()=>openMonth('unpaid'));
$('#uploadBtn').onclick=e=>withBusy(e.currentTarget,()=>upload());$('#syncBtn').onclick=e=>withBusy(e.currentTarget,()=>upload());
addEventListener('online',()=>autoSync(true));
// Opened again, maybe days later: what is late and the days left are of today, also without internet.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;if(MODE!=='shop'&&!TRAIL.length)renderHome();autoSync().then(signInAgain)});$('#refreshBtn').onclick=e=>withBusy(e.currentTarget,()=>refreshCatalog(),'بحدّث القوائم…');$('#catInfo').onclick=()=>withBusy(null,()=>refreshCatalog());$('#openSettings').onclick=openSettings;

(async()=>{
  net();CAT=await kvGet('catalog')||null;await dropAdded();
  // A link ending in ?shop=1 sets the phone up for shopping only.
  const qs=new URLSearchParams(location.search);
  if(qs.get('cid')?.endsWith('.apps.googleusercontent.com')&&!(await kvGet('client_id')))await kvSet('client_id',qs.get('cid'));
  if(qs.get('shop')==='1'&&!(await kvGet('mode')))await kvSet('mode','shop');
  if(qs.has('shop')||qs.has('cid'))history.replaceState(null,'',appUrl());
  MODE=await kvGet('mode')||'full';MYNAME=await kvGet('myName')||'';drawTabs();
  if(MODE==='shop'){SHOPDATA=await kvGet('shopData');SHOPOPS=await kvGet('shopOps')||[];await shoppingScreen()}else await renderHome();
  const next=await takeRedirect();if(next==='upload')await upload();else if(next==='follow'){if(!onPage('follow'))await followScreen();await upload();if(onPage('follow')&&!TYPED)await followScreen()}else if(next==='refresh')await refreshCatalog();else if(next==='shopsync')await withBusy(null,()=>sharedSync(true));
  autoSync(true).then(signInAgain);
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
