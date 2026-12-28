// Month picker, photos, the general reader of meter photos, moving between the pages (with the bar at the bottom), and the
// add forms (expense, water, payment).
'use strict';
// ---------- months, lists and labels ----------
// A month is named by its own first day: one that starts on the 15th or later (25/12, the salary day) is the next one, 01.
// The settings have no say in it (the same rule as server/months.py on the computer).
function monthLabel(s){if(!s)return '—';let y=+s.slice(0,4),m=+s.slice(5,7);if(+s.slice(8,10)>=15&&++m>12){m=1;y++}return `${String(m).padStart(2,'0')}/${y}`}
const openPeriods=()=>(CAT?.periods||[]).filter(p=>p.status!=='closed');
function periodSelect(id='fPeriod'){const ps=openPeriods();if(!ps.length)return `<div class="warn" style="margin-bottom:12px">ما في شهر مفتوح بالقوائم. حدّث القوائم من Drive، أو افتح شهر عالكمبيوتر.</div><input type="hidden" id="${id}" value="">`;
  return `<div class="field"><label>الشهر</label><select id="${id}">${ps.map(p=>`<option value="${p.id}">${monthLabel(p.period_date)}</option>`).join('')}</select></div>`}
// The categories written in the computer's settings. A record keeps its own even when it is no longer in the list.
const catList=()=>CAT?.categories?.length?CAT.categories:['أخرى'];
const defaultCat=()=>catList().find(c=>c==='أخرى'||c==='Other')||catList()[0];
const catOptions=own=>(!own||catList().includes(own)?catList():[own,...catList()]).map(c=>`<option ${c===own?'selected':''}>${esc(c)}</option>`).join('');
const periodLabel=id=>{const p=(CAT?.periods||[]).find(x=>String(x.id)===String(id));return p?monthLabel(p.period_date):''};

// ---------- photos: shrunk on the phone so uploads stay small ----------
async function shrink(file){const url=URL.createObjectURL(file);try{const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
  const max=1600,s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);return await new Promise(res=>c.toBlob(b=>res(b||file),'image/jpeg',.82))}catch{return file}finally{URL.revokeObjectURL(url)}}
let PHOTOS=[];
function photoBlock(label){return `<div class="field"><label>${label}</label><div class="photos" id="photoList"></div><label class="pick">📷 صوّر أو اختار صورة<input type="file" accept="image/*" multiple id="photoInput"></label></div>`}
// ---------- meter numbers from a photo (Tesseract.js, bundled in ocr/ and run on the phone) ----------
// For drum meters and other print. The digital electricity meters have their own reader: meter_photo.js.
let OCR=null;
async function ocrWorker(){
  if(OCR)return OCR;
  if(!window.Tesseract)await new Promise((res,rej)=>{const s=document.createElement('script');s.src='ocr/tesseract.min.js';s.onload=res;s.onerror=rej;document.head.append(s)});
  OCR=Tesseract.createWorker('eng',1,{workerPath:'ocr/worker.min.js',corePath:'ocr/',langPath:'ocr/',gzip:true,workerBlobURL:false})
    .then(async w=>{await w.setParameters({tessedit_pageseg_mode:'11'});return w}).catch(e=>{OCR=null;throw e});
  return OCR;
}
async function readMeter(blob,previous,avgUse){
  const url=URL.createObjectURL(blob),img=await new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=url});
  // Black-and-white copy (threshold at the image's mean) so the digits stand out from the meter face.
  const draw=(invert,binary)=>{const c=document.createElement('canvas'),s=Math.min(1,700/img.naturalWidth);c.width=img.naturalWidth*s;c.height=img.naturalHeight*s;
    const g=c.getContext('2d');g.filter=`grayscale(1) contrast(1.6)${invert?' invert(1)':''}`;g.drawImage(img,0,0,c.width,c.height);
    if(binary){const d=g.getImageData(0,0,c.width,c.height),px=d.data;let sum=0;for(let i=0;i<px.length;i+=4)sum+=px[i];const mean=sum/(px.length/4);
      for(let i=0;i<px.length;i+=4){const v=px[i]>mean?255:0;px[i]=px[i+1]=px[i+2]=v}g.putImageData(d,0,0)}
    return c};
  // Digital meters have dark digits on light, drum meters light on black; each photo is read four ways and the readings pooled.
  const w=await ocrWorker(),found=[];
  for(const [inv,bin] of [[false,false],[true,false],[false,true],[true,true]]){const {data}=await w.recognize(draw(inv,bin));
    for(const word of data.words||[]){const t=(word.text||'').replace(/[Oo]/g,'0').replace(/[Il|]/g,'1').replace(/S/g,'5').replace(/B/g,'8').replace(/\D/g,'');if(t.length>=3&&t.length<=8)
      found.push({n:Number(t),h:word.bbox.y1-word.bbox.y0,conf:word.confidence})}}
  URL.revokeObjectURL(url);if(!found.length)return null;
  const p=Number(previous),known=previous!=null&&previous!==''&&!isNaN(p);
  // A sensible reading is at or above the last one and not far beyond normal use.
  const room=Math.max(10*(Number(avgUse)||0),known?p*0.2:0,500);
  const fits=known?found.filter(x=>x.n>=p&&x.n-p<=room):found;
  const pool=fits.length?fits:known?[]:found;if(!pool.length)return null;
  // Big digits first (the counter is the largest text on the meter), then confidence.
  pool.sort((a,b)=>b.h-a.h||b.conf-a.conf);return pool[0].n;
}
function zoom(url){const z=document.createElement('div');z.className='zoom';z.innerHTML=`<img src="${url}" alt="">`;z.onclick=()=>z.remove();document.body.append(z)}

function drawPhotos(){const box=$('#photoList');if(!box)return;box.innerHTML=PHOTOS.map((p,i)=>`<span class="ph"><img src="${p.url}" alt="" data-zoom="${i}"><button type="button" data-rm="${i}">✕</button></span>`).join('');
  box.querySelectorAll('[data-zoom]').forEach(im=>im.onclick=()=>zoom(PHOTOS[+im.dataset.zoom].url));
  box.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{URL.revokeObjectURL(PHOTOS[+b.dataset.rm].url);PHOTOS.splice(+b.dataset.rm,1);drawPhotos()})}
// `then` is given the photos just added, unless another screen was opened by then.
function bindPhotos(then){const inp=$('#photoInput');if(!inp)return;inp.onchange=async()=>{const pick=inp.closest('.pick'),txt=pick.firstChild.textContent;pick.firstChild.textContent='⏳ بجهّز الصور… ';
  try{const added=await addPhotos(inp);if(inp.isConnected)await then?.(added)}finally{pick.firstChild.textContent=txt}}}
async function addPhotos(inp){const added=[],page=topPage()?.key;for(const f of inp.files){if(PHOTOS.length>=6){toast('بكفي 6 صور',true);break}const blob=await shrink(f);if(!onPage(page))break;added.push(blob);PHOTOS.push({blob,name:f.name||'photo.jpg',url:URL.createObjectURL(blob)})}inp.value='';drawPhotos();return added}

// ---------- moving between the pages ----------
// Every page is drawn into #sheet, over the home page. TRAIL holds the open ones, the last on top: each one's key ("name" or
// "name:kind:id", drawn again through PAGES) and how far down it was. Back goes to the one before, at the place it was left,
// and so do the phone's own back button and swipe: every page is also a step in the browser's history. A phone that has the
// shopping list only (MODE 'shop') has that list as its first page, and no bar.
const sheet=$('#sheet');
let TRAIL=[],HOMEY=0,DRAWN=0,TYPED=false,GONE=null,LIVE=null;
// form: what is typed in it (or in the boxes named) and not saved is lost on leaving, so that is asked first. once: a form
// that is not come back to when another page is opened from it. live: it only shows the lists, so new ones draw it again.
const PAGES={
  expense:{open:()=>expenseForm(),form:true,once:true},water:{open:()=>waterForm(),form:true,once:true},payment:{open:()=>paymentForm(),form:true,once:true},
  edit:{form:true,once:true},debt_form:{form:true,once:true},gas:{open:()=>gasScreen(),form:true},follow:{open:()=>FTAB==='bill'?billScreen():followScreen(),form:true},
  my_data:{open:()=>viewScreen(),live:true},payments:{open:id=>paymentsScreen(id),live:true},meters:{open:()=>metersScreen(),live:true},meter:{open:(kind,id)=>meterDetail(kind,id),live:true},
  debts:{open:()=>debtsScreen(),live:true},debt:{open:id=>debtDetail(id),live:true},shopping:{open:()=>shoppingScreen(),live:true,form:'#sName,#sQty'},
  devices:{open:again=>devicesScreen(again),live:true},energy:{open:()=>energyScreen(),live:true},
  roof:{open:pid=>roofScreen(pid)},landlord:{open:()=>landlordScreen()},settings:{open:()=>openSettings(),form:'#sCid'}};
const topPage=()=>TRAIL[TRAIL.length-1],onPage=key=>topPage()?.key===key,pageOf=p=>PAGES[p?.key.split(':')[0]]||{};
const openPage=(key,again)=>{const [name,...ids]=key.split(':');return PAGES[name]?.open?.(...ids,again)};
const MOVED=new Error('another page was opened meanwhile');
// The key of the page on top draws it again where it stands, one that is under it goes back to that one, and any other opens
// from its top.
function openSheet(html,key='?'){
  const now=topPage(),same=onPage(key),at=TRAIL.findIndex(p=>p.key===key);
  if(LIVE===key&&!same)throw MOVED;
  if(now)now.y=sheet.scrollTop;else HOMEY=window.scrollY;
  if(at>=0)TRAIL.length=at+1;
  else{while(pageOf(topPage()).once&&!(onPage('payment')&&key==='debt_form'))TRAIL.pop();TRAIL.push({key,y:0})}   // a debt added from the payment form goes back to it
  leave(same);
  put(html);sheet.classList.remove('hidden');$('#home').classList.add('hidden');window.scrollTo(0,0);
  if($('#closeSheet'))$('#closeSheet').onclick=closeSheet;
  // Its place, and once more when the rest of it (the photo buttons under the boxes) is there.
  const p=topPage(),place=()=>{if(topPage()===p)sheet.scrollTop=p.y};place();queueMicrotask(place);
  drawTabs();syncHistory();
}
function dropPhotos(){PHOTOS.forEach(p=>URL.revokeObjectURL(p.url));PHOTOS=[]}
// What goes with a page that is left. One that is only drawn again keeps its photos.
function leave(same){if(!same){dropPhotos();addMenu(false)}GONE?.();GONE=null;DRAWN++;typing(false)}
// A box being typed in reports its change once more while it is taken away: nothing is typed only after that.
const put=html=>{sheet.innerHTML=html;TYPED=false};
const leaveOk=()=>!TYPED||MODE==='shop'||confirm('في إشي ما حفظته، وإذا طلعت بيضيع. تطلع؟');
// Nothing is typed, picked, sent or open over the page: the app can leave for a moment and lose nothing (signInAgain).
const atRest=()=>{const p=topPage(),at=document.activeElement;return document.visibilityState==='visible'&&!TYPED&&!PHOTOS.length&&!CMD_BUSY&&!uploading&&!document.querySelector('.zoom,.cover')
  &&adds.classList.contains('hidden')&&(!p||!!pageOf(p).live)&&!at?.matches('input,select,textarea')};
async function closeSheet(){if(leaveOk())await backTo(TRAIL.length-1)}
// Back to the first n pages. One that no longer opens (its record was deleted) is passed over.
async function backTo(n){
  for(const was=DRAWN;n>0;n--){try{await openPage(TRAIL[n-1].key)}catch(e){console.warn(e)}if(DRAWN!==was)return}
  return MODE==='shop'?shoppingScreen():goHome();
}
function goHome(y=HOMEY){
  TRAIL=[];VIEW.filter='all';VIEW.cat='';leave();put('');sheet.classList.add('hidden');$('#home').classList.remove('hidden');
  window.scrollTo(0,y);drawTabs();syncHistory();return renderHome();
}
// Only what a person did counts as typed, not what a page fills in by itself.
for(const kind of ['input','change'])sheet.addEventListener(kind,e=>{const own=pageOf(topPage()).form;
  if(e.isTrusted&&own)TYPED=own===true||[...sheet.querySelectorAll(own)].some(i=>i.value!==i.defaultValue)});
// New lists arrived: the open page shows them, unless something is being typed or chosen on it.
async function refreshOpen(){
  const p=topPage(),busy=document.activeElement;if(!p||!pageOf(p).live||LIVE||TYPED||CMD_BUSY||(sheet.contains(busy)&&busy.matches('input:not([type=checkbox]),select')))return;
  LIVE=p.key;try{await openPage(p.key,true)}catch(e){if(e!==MOVED)console.warn(e)}finally{LIVE=null}
}

// The browser's history: HIST is the step it is on, and it follows the trail. A step is added only once something was tapped:
// the phone's back button passes over steps that a page adds by itself (as after coming back from Google), so those wait for
// the first tap. Going back in it takes a moment (MOVING); `settled` is for who has to wait for that.
let HIST=0,MOVING=false,arrived=()=>{},settled=Promise.resolve();
const steps=()=>Math.max(0,TRAIL.length-(MODE==='shop'?1:0));
function travel(){
  MOVING=true;settled=new Promise(ok=>{const late=setTimeout(()=>{HIST=steps();arrived()},1000);arrived=()=>{clearTimeout(late);MOVING=false;ok();syncHistory()}});
  history.go(steps()-HIST)}
function syncHistory(){
  if(MOVING||HIST===steps())return;if(HIST>steps())return travel();
  if(navigator.userActivation?.hasBeenActive!==false)try{for(;HIST<steps();HIST++)history.pushState({step:HIST+1},'')}catch(e){console.warn(e)}}
history.scrollRestoration='manual';if(history.state?.step)history.replaceState(null,'');   // opened again on an inner step: the app starts from home
addEventListener('click',syncHistory,true);
addEventListener('popstate',e=>{
  HIST=e.state?.step||0;if(MOVING)return arrived();
  const now=steps();if(HIST===now)return;
  // Forward to a page that is closed by now, a photo or the menu over the page (back closes only that), or something typed
  // that is to be kept: the history returns to where we are.
  if(HIST>now||covered()||!leaveOk())return travel();
  backTo(TRAIL.length-(now-HIST))});
const covered=()=>{const photo=document.querySelector('.zoom'),menu=!adds.classList.contains('hidden');photo?.remove();addMenu(false);return !!photo||menu};
// Google's sign-in leaves the app, which then starts anew: the pages that were open come back, each at its place.
const placeNow=()=>{if(topPage())topPage().y=sheet.scrollTop;return {trail:TRAIL.filter(p=>!pageOf(p).once).map(p=>[p.key,p.y]),home:TRAIL.length?HOMEY:window.scrollY,view:VIEW,meters:METERS,energy:EN}};
async function comeBack(place){
  if(!place||MODE==='shop'||TRAIL.length)return;
  HOMEY=place.home;if(!place.trail.length)return window.scrollTo(0,HOMEY);
  Object.assign(VIEW,place.view);METERS=place.meters;Object.assign(EN,place.energy);
  TRAIL=[...place.trail.map(([key,y])=>({key,y})),{key:'?',y:0}];await backTo(TRAIL.length-1)}

// ---------- the bar at the bottom of every page ----------
const TABS=[['home','🏠','الرئيسية'],['my_data','📊','بياناتي'],['add','+','سجّل'],['shopping','🛒','الأغراض'],['devices','🔌','الأجهزة']];
const ADDS=[['expense','🧾','مصروف أو دفعة'],['follow','⚡','قراءة كهرباء'],['water','💧','قراءة مياه'],['payment','💳','دفعة قسط أو دين'],['gas','🔥','تبديل جرة غاز']];
const tabbar=document.createElement('nav'),adds=document.createElement('div');
tabbar.className='tabbar';tabbar.innerHTML=TABS.map(([k,i,l])=>`<button type="button" data-go="${k}"><i>${i}</i>${l}</button>`).join('');
adds.className='addmenu hidden';adds.innerHTML=`<div>${ADDS.map(([k,i,l])=>`<button type="button" data-add="${k}"><i>${i}</i>${l}</button>`).join('')}</div>`;
document.body.append(adds,tabbar);
function addMenu(on){adds.classList.toggle('hidden',!on);tabbar.querySelector('[data-go=add]').setAttribute('aria-expanded',String(on))}
// Lit: the last of the bar's own pages that is open, or home.
function drawTabs(){document.body.classList.toggle('full',MODE!=='shop');
  const lit=[...TRAIL].reverse().find(p=>TABS.some(([k])=>k===p.key))?.key||'home';
  tabbar.querySelectorAll('[data-go]').forEach(b=>{const on=b.dataset.go===lit;b.classList.toggle('on',on);on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')})}
// From the bar, its menu and the home page a page always opens from its top, and the electricity on its readings.
async function openTop(key){if(key==='follow')FTAB='read';await openPage(key);if(onPage(key))sheet.scrollTop=0}
function openForm(key){if(!CAT&&key!=='gas')toast('ما في قوائم لسا. حدّثها من Drive لما يصير عندك نت.',true);return openTop(key)}
const goTo=open=>{addMenu(false);if(leaveOk())return open()};
adds.onclick=e=>{const b=e.target.closest('[data-add]');b?goTo(()=>openForm(b.dataset.add)):addMenu(false)};
tabbar.onclick=e=>{const k=e.target.closest('[data-go]')?.dataset.go;if(!k)return;if(k==='add')return addMenu(adds.classList.contains('hidden'));
  if(k===(topPage()?.key||'home')){addMenu(false);return (TRAIL.length?sheet:window).scrollTo({top:0,behavior:'smooth'})}   // already there: to its top
  goTo(()=>k==='home'?goHome(0):openTop(k))};
// While something is typed the keyboard takes the bar's place. It is back a moment after, not under the finger that ends the typing.
let typingEnds;
function typing(on){clearTimeout(typingEnds);if(on)document.body.classList.add('typing');else typingEnds=setTimeout(()=>document.body.classList.remove('typing'),250)}
sheet.addEventListener('focusin',e=>typing(e.target.matches('input:not([type=checkbox]):not([type=file]),textarea')));
sheet.addEventListener('focusout',()=>typing(false));

// ---------- forms ----------
const head=t=>MODE==='shop'?`<div class="top"><h1>${t}</h1><button class="icon-btn" id="closeSheet" aria-label="رجوع">✕</button></div>`:`<div class="top"><button class="icon-btn" id="closeSheet" aria-label="رجوع">→</button><h1>${t}</h1></div>`;
const val=id=>($('#'+id)?.value||'').trim();
const numv=id=>{const v=val(id);return v===''?null:Number(v)};

const newEntry=(type,data,periodId)=>({id:crypto.randomUUID(),type,created_at:new Date().toISOString(),period_id:periodId?Number(periodId):null,period_label:periodId?periodLabel(periodId):'',data,photos:PHOTOS.map(p=>({blob:p.blob,name:p.name}))});
async function save(type,data,periodId){
  await putEntry(newEntry(type,data,periodId));await backTo(TRAIL.length-1);toast(navigator.onLine?'انحفظ ✓ وبيترفع هلأ':'انحفظ على الآيفون ✓');syncNow();
}

function expenseForm(){
  let mode='new',picked=false;
  openSheet(`${head('مصروف')}<div class="card">${periodSelect()}
   <div class="seg"><button type="button" class="on" data-mode="new">مصروف جديد</button><button type="button" data-mode="pay">دفعة على مصروف</button></div>
   <div id="newBox"><div class="field"><label>اسم المصروف</label><input id="fName" list="names" autocomplete="off"><datalist id="names">${(CAT?.names||[]).map(n=>`<option value="${esc(n.name)}">`).join('')}</datalist></div>
     <div class="row"><div class="field"><label for="fCat">الفئة</label><select id="fCat">${catOptions(defaultCat())}</select></div>
     <div class="field"><label>القسم</label><select id="fSection"><option value="auto">تلقائي</option><option value="apartment">الشقة</option><option value="car">السيارة</option><option value="roof">الروف</option></select></div></div></div>
   <div id="payBox" class="hidden"><div class="field"><label>المصروف</label><select id="fExpense"></select></div></div>
   <div class="row"><div class="field"><label>المبلغ (JOD)</label><input id="fAmount" type="number" inputmode="decimal" step="0.001"></div><div class="field"><label>التاريخ</label><input id="fDate" type="date" value="${today()}"></div></div>
   <label class="check" id="paidRow"><input type="checkbox" id="fPaid" checked> دفعته</label>
   <div class="field"><label>ملاحظات</label><input id="fNotes"></div>
   ${photoBlock('صورة الفاتورة أو الوصل (اختياري)')}
   <button class="btn" id="saveBtn">احفظ</button></div>`,'expense');
  const fillExpenses=()=>{const list=(CAT?.expenses?.[val('fPeriod')]||[]).filter(x=>Number(x.actual)-Number(x.paid_amount||0)>0.0005);
    $('#fExpense').innerHTML=list.length?list.map(x=>`<option value="${x.id}" data-rem="${(Number(x.actual)-Number(x.paid_amount||0)).toFixed(3)}">${esc(x.name)} — باقي ${money(Number(x.actual)-Number(x.paid_amount||0))}</option>`).join(''):'<option value="">ما في مصاريف عليها مبلغ باقي</option>';
    if(mode==='pay'){const o=$('#fExpense').selectedOptions[0];if(o?.dataset.rem)$('#fAmount').value=o.dataset.rem}};
  sheet.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;sheet.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b));
    $('#newBox').classList.toggle('hidden',mode!=='new');$('#payBox').classList.toggle('hidden',mode!=='pay');$('#paidRow').classList.toggle('hidden',mode!=='new');fillExpenses()});
  $('#fPeriod')?.addEventListener('change',fillExpenses);$('#fExpense').onchange=()=>{const o=$('#fExpense').selectedOptions[0];if(o?.dataset.rem)$('#fAmount').value=o.dataset.rem};
  $('#fName').onchange=()=>{const n=(CAT?.names||[]).find(x=>x.name===val('fName'));if(n){if(!picked&&n.category)$('#fCat').innerHTML=catOptions(n.category);if(n.section)$('#fSection').value=n.section}};
  $('#fCat').onchange=()=>{picked=true};   // chosen by hand: a known name no longer changes it
  bindPhotos();
  $('#saveBtn').onclick=()=>{const amount=numv('fAmount');if(!(amount>0))return toast('اكتب المبلغ',true);if(!val('fPeriod'))return toast('اختار الشهر',true);
    if(mode==='new'){if(!val('fName'))return toast('اكتب اسم المصروف',true);
      return save('expense',{mode:'new',name:val('fName'),category:val('fCat')||defaultCat(),section:val('fSection'),amount,paid:$('#fPaid').checked,date:val('fDate'),notes:val('fNotes')},val('fPeriod'))}
    const o=$('#fExpense').selectedOptions[0];if(!o?.value)return toast('اختار المصروف',true);
    save('expense',{mode:'pay',expense_id:Number(o.value),name:o.textContent.split(' — ')[0],amount,date:val('fDate'),notes:val('fNotes')},val('fPeriod'))};
}

// "Read from photo" under a meter's box, a new photo or one from the album: it is kept with the reading, and the number is
// only a suggestion. `digital` reads the digital electricity meters (follow.js); what it finds nothing in goes to readMeter.
function photoNumber(id,previous,avgUse,digital){const inp=$('#'+id),b=document.createElement('label');b.className='ocrbtn';
  b.innerHTML='📷 اقرأ الرقم من صورة<input type="file" accept="image/*">';inp.after(b);
  b.querySelector('input').onchange=async ev=>{const f=ev.target.files[0];ev.target.value='';if(!f)return;
    b.firstChild.textContent='⏳ عم بقرأ الرقم… ';
    const page=topPage()?.key,blob=await shrink(f);if(!onPage(page))return;PHOTOS.push({blob,name:`${id}.jpg`,url:URL.createObjectURL(blob)});drawPhotos();
    try{if(!inp.isConnected||await digital?.([blob],id))return;
      const n=await readMeter(blob,previous,avgUse);if(n==null)toast('ما قدرت أقرأ الرقم، اكتبه بإيدك',true);
      else{inp.value=n;inp.classList.add('ocr');inp.dispatchEvent(new Event('input'));toast('انقرأ الرقم من الصورة — تأكد منه')}}
    catch(e){toast('القراءة من الصورة بتحتاج نت أول مرة',true)}
    finally{b.firstChild.textContent='📷 اقرأ الرقم من صورة'}};
  inp.addEventListener('input',e=>{if(e.isTrusted)inp.classList.remove('ocr')})}

// Electricity has its own screen: follow.js.
function waterForm(){
  const last=CAT?.last_water,avg=CAT?.avg_use?.water_roof;
  openSheet(`${head('قراءة مياه')}<div class="card">${periodSelect()}
   <div class="row"><div class="field"><label>تاريخ القراءة</label><input id="fDate" type="date" value="${today()}"></div><div class="field"><label>تاريخ الفاتورة</label><input id="fBill" type="date" value="${today()}"></div></div>
   <div class="row"><div class="field"><label>عداد الروف الحالي</label><input id="fRoof" type="number" inputmode="decimal" step="0.001">${last?.roof_current!=null?`<span class="hint">السابقة: <span class="num">${last.roof_current}</span></span>`:''}</div>
   <div class="field"><label>استهلاك الفاتورة (م³)</label><input id="fTotal" type="number" inputmode="decimal" step="0.001"></div></div>
   <div class="field"><label>إجمالي الفاتورة (اختياري)</label><input id="fInvoice" type="number" inputmode="decimal" step="0.001"></div>
   <div class="field"><label>ملاحظات</label><input id="fNotes"></div>
   <div id="readWarn" class="warn" style="margin-bottom:10px"></div>
   <div id="calcBox" style="margin-bottom:10px"></div>
   ${photoBlock('صور العدادات والفاتورة')}
   <button class="btn" id="saveBtn">احفظ</button></div>`,'water');
  // The reading a new one is measured from, by the same rule as saving (Home.previous in direct.js):
  // the latest reading of an earlier month than the one chosen.
  const prevOf=()=>{const p=(CAT?.periods||[]).find(x=>String(x.id)===String(val('fPeriod'))),list=CAT?.meters?.water;if(!p||!list)return last||{};
    return list.filter(x=>x.period_date&&x.period_date<p.period_date).sort((a,b)=>b.period_date.localeCompare(a.period_date)||String(b.record_date).localeCompare(String(a.record_date)))[0]||{}};
  // Live bill preview with the same formulas the PC uses; nothing is saved until "احفظ".
  const check=()=>{const v=numv('fRoof'),use=v==null||last?.roof_current==null?null:v-Number(last.roof_current);
    $('#readWarn').textContent=use==null?'':use<0?'عداد الروف أقل من القراءة السابقة':avg>0&&use>2*avg?`عداد الروف: الاستهلاك ${Math.round(use)} أكثر من ضعف المعدّل (${Math.round(avg)})`:'';
    const box=$('#calcBox'),t=CAT?.tariffs?.water||undefined,L=prevOf(),k3=x=>`${(+x).toFixed(3)} JOD`,q=x=>Math.round(+x*1000)/1000,tot=numv('fTotal');if(tot==null){box.innerHTML='';return}
    const c=Direct.calcWater({total_consumption:tot,roof_prev:L.roof_current,roof_current:v??L.roof_current,invoice_amount:numv('fInvoice')},t);
    const rows=[['البيت',`${q(c.apartment_consumption)} م³ · ${k3(c.apartment_amount)}`],['الروف',`${q(c.roof_consumption)} م³ · ${k3(c.roof_amount)}`],['المجموع',k3(c.calculated_bill)]];
    if(numv('fInvoice')!=null)rows.push(['الفرق عن الفاتورة',k3(c.check_diff)]);
    box.innerHTML=`<div class="card" style="padding:10px"><b>🧮 الحساب</b>${rows.map(([a,b])=>`<div style="display:flex;justify-content:space-between;gap:8px"><span>${a}</span><span class="num">${b}</span></div>`).join('')}${t?'':'<small class="hint">بالتعرفة الافتراضية — حدّث القوائم من Drive لتاخذ تعرفتك</small>'}</div>`};
  $('#fPeriod')?.addEventListener('change',check);sheet.querySelectorAll('input[type=number]').forEach(i=>i.addEventListener('input',check));
  photoNumber('fRoof',last?.roof_current,avg);
  bindPhotos();
  $('#saveBtn').onclick=()=>{if(!val('fPeriod'))return toast('اختار الشهر',true);
    const data={record_date:val('fDate'),bill_date:val('fBill'),roof_current:numv('fRoof'),total_consumption:numv('fTotal'),invoice_amount:numv('fInvoice'),notes:val('fNotes')};
    if(data.total_consumption==null&&data.roof_current==null)return toast('اكتب القراءة',true);
    if(!PHOTOS.length&&!confirm('ما في صورة للعداد. تحفظ بدون صورة؟'))return;
    save('water',data,val('fPeriod'))};
}

function paymentForm(){
  const obs=(CAT?.obligations||[]).filter(o=>o.open!==false);
  openSheet(`${head('دفعة قسط أو دين')}<div class="card">
   ${obs.length?`<div class="field"><label>الحساب</label><select id="fOb">${obs.map(o=>`<option value="${o.id}" data-m="${o.monthly_amount||''}">${esc(o.name)} — باقي ${money(o.remaining)}</option>`).join('')}</select></div>`:'<div class="warn" style="margin-bottom:12px">ما في أقساط مفتوحة بالقوائم. حدّث القوائم من Drive.</div>'}
   <button type="button" class="btn white" id="fNewOb" style="margin-bottom:12px">➕ الحساب مش موجود؟ زيد دين أو قسط جديد</button>
   <div class="row"><div class="field"><label>المبلغ (JOD)</label><input id="fAmount" type="number" inputmode="decimal" step="0.001"></div><div class="field"><label>تاريخ الدفع</label><input id="fDate" type="date" value="${today()}"></div></div>
   <label class="check"><input type="checkbox" id="fLink" checked> سجّلها كمصروف بالشهر</label>
   <div id="linkBox">${periodSelect()}</div>
   <div class="field"><label>ملاحظات</label><input id="fNotes"></div>
   ${photoBlock('صورة الوصل (اختياري)')}
   <button class="btn" id="saveBtn" ${obs.length?'':'disabled'}>احفظ</button></div>`,'payment');
  let filled='';   // the installment of the debt chosen; one without it leaves the box empty, not with the one before
  const fill=()=>{const m=$('#fOb')?.selectedOptions[0]?.dataset.m||'',a=$('#fAmount');if(m||a.value===filled)a.value=filled=m};fill();
  $('#fOb')&&($('#fOb').onchange=fill);$('#fNewOb').onclick=()=>CAT?goTo(()=>obligationForm()):toast('حدّث القوائم من Drive أول',true);$('#fLink').onchange=()=>$('#linkBox').classList.toggle('hidden',!$('#fLink').checked);
  bindPhotos();
  $('#saveBtn').onclick=()=>{const amount=numv('fAmount');if(!(amount>0))return toast('اكتب المبلغ',true);const o=$('#fOb').selectedOptions[0];
    const link=$('#fLink').checked;if(link&&!val('fPeriod'))return toast('اختار الشهر',true);
    save('payment',{obligation_id:Number(o.value),obligation_name:o.textContent.split(' — ')[0],amount,paid_on:val('fDate'),link_to_expenses:link,notes:val('fNotes')},link?val('fPeriod'):null)};
}

