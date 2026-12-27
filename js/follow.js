// Following the electricity between two bills, as on the computer (static/js/follow.js): readings typed at the meter, what
// home and the roof used since the last bill, and the bill itself when it arrives. The numbers come from Direct.followUp.
// Nothing is counted in a month before its bill is approved, and a bill never changes the expenses.
'use strict';
const DIALS=[['main','fMain','العداد الرئيسي','رئيسي'],['roof','fRoof','عداد الروف','روف'],['car','fCar','عداد السيارة','سيارة']];
const kw=v=>v==null?'—':`<bdi dir="ltr">${num(v,1)} kWh</bdi>`;
const jd=(v,d=2)=>v==null?'—':`<bdi dir="ltr">${Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})} JOD</bdi>`;
const dials=x=>DIALS.filter(([m])=>x[m]!=null).map(([m,,,n])=>`${n} ${num(x[m])}`).join(' · ');
// The month a bill counts for is the one it covers: read on 06/01, it is month 12's (billMonth on the computer).
const billMonth=day=>{const d=new Date(day+'T12:00:00');d.setDate(d.getDate()-15);return `${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`};
const billPeriod=day=>(CAT?.periods||[]).find(p=>monthLabel(p.period_date)===billMonth(day))||null;

// The bills and readings of the lists together with what was saved on this phone and is not uploaded yet, and where the
// month stands. `own` holds the entries of the readings that are still only on the phone, `ch` the waiting changes.
async function followData(){
  const t=CAT?.tariffs?.electricity||undefined,own={},ch={},waiting=(await allEntries()).filter(e=>!e.uploaded_at&&!e.rejected).sort((a,b)=>a.created_at.localeCompare(b.created_at));
  for(const e of waiting)if(e.type==='edit'||e.type==='delete')ch[`${e.data.kind}:${e.data.id}`]=e;
  const used=b=>({...b,total_consumption:Math.max(Number(b.main_current)-Number(b.main_prev??b.main_current),0)});
  const now=(kind,list,redo=x=>x)=>list.filter(x=>ch[`${kind}:${x.id}`]?.type!=='delete').map(x=>{const c=ch[`${kind}:${x.id}`];return c?redo(withChange(x,c)):x});
  const bills=now('electricity',CAT?.meters?.electricity||[],used),checks=now('check',CAT?.checks||[]);
  waiting.forEach((e,i)=>{const id=1e12+i;
    if(e.type==='check'){own[id]=e;checks.push({...e.data,id,photos:e.photos.length})}
    if(e.type==='electricity')bills.push({...used(e.data),id,period_id:e.period_id,period_date:(CAT?.periods||[]).find(p=>p.id===e.period_id)?.period_date})});
  return {bills,checks,own,ch,tariff:t,rule:Direct.feeRule(bills),now:Direct.followUp(bills,checks,t,CAT?.reading_day||6)};
}
const tabs=on=>`<div class="seg">${[['read','قراءة متابعة'],['bill','نزلت الفاتورة']].map(([k,l])=>`<button type="button" data-tab="${k}" class="${on===k?'on':''}">${l}</button>`).join('')}</div>`;
let FTAB='read';   // the one that is open
const bindTabs=()=>sheet.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>goTo(b.dataset.tab==='read'?followScreen:billScreen));
// Boxes for the three meters, the main one on its own line. `hint` gives the small line under each, `start` its first number.
const dialBoxes=(hint,start=()=>null)=>{const box=([m,id,n])=>`<div class="field"><label>${n}</label><input id="${id}" type="number" inputmode="decimal" step="0.001" min="0" value="${start(m)??''}"><span class="hint" id="${id}Hint">${hint(m)}</span></div>`;
  return `${box(DIALS[0])}<div class="row">${box(DIALS[1])}${box(DIALS[2])}</div>`};
// A meter's last number, up to a day when one is given: from the readings of the list, or from the bill they start from.
const lastDial=(now,m,day)=>[...now.readings].reverse().find(x=>x[m]!=null&&(!day||x.read_on<=day))?.[m]??now.start?.[m];
const lastHint=v=>v==null?'':`آخر رقم: <span class="num">${num(v)}</span>`;
const asFilled=id=>$('#'+id).value===$('#'+id).defaultValue;   // still the number the box started with

// ---------- the numbers from photos (meter_photo.js) ----------
// What a meter can show: from its last number up to four times its usual use in those days, and no more than its next
// reading. This also tells whose photo it is, as the three meters' numbers are far apart.
const dialRange=(m,last,days,next)=>{const daily=(CAT?.avg_use?.[m]||600)/30;return last==null?null:{from:last,to:Math.min(last+Math.max(150,4*daily*(days+5)),next??Infinity),usual:daily*days}};
function dialRangeOn(now,m,day){const seen=now.readings.filter(x=>x[m]!=null),before=[...seen].reverse().find(x=>x.read_on<=day);
  return dialRange(m,lastDial(now,m,day),Math.max(0,(new Date(day)-new Date(before?.read_on||now.start?.day||day))/864e5),seen.find(x=>x.read_on>day)?.[m])}
// Reads the photos and writes each number in the box of the meter it suits, for the user to check: nothing is saved here.
// `range` gives what a meter can show, `own` is the box a photo was picked under. false = no display of this kind in it.
// When the last readings are old, a number can suit two meters (the roof's and the car's). It goes to the one whose usual
// use it is much closer to, with a head start for the box that was pressed; when neither stands out, nothing is written.
async function dialPhotos(blobs,range,own){
  const box=$('#fMain'),got=new Map(),odd=[],unsure=[];let dim=0,none=0;
  for(const blob of blobs){
    await new Promise(r=>setTimeout(r,30));   // the word "reading" shows first
    const url=URL.createObjectURL(blob),seen=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url}).then(MeterPhoto.read).catch(()=>[]).finally(()=>URL.revokeObjectURL(url));
    if(!seen.length){none++;continue}
    const suits=seen.map(r=>DIALS.flatMap(([m,id,n])=>{const g=range(m),v=g?MeterPhoto.between(r,g.from,g.to):id===own?MeterPhoto.plain(r):null;
      return v==null?[]:[{id,n,v:Math.max(v,g?.from??0),off:(g?Math.abs(Math.log((v-g.from+20)/(g.usual+20))):0)-(id===own)}]}).sort((a,b)=>a.off-b.off)).filter(l=>l.length);
    for(const [x,y] of suits)if(!own&&y&&y.off-x.off<.7)unsure.push([x,y]);else if(!(got.get(x.id)?.v>x.v))got.set(x.id,x);
    if(!suits.length){const v=seen.map(MeterPhoto.plain).find(v=>v!=null);if(v==null)dim++;else odd.push(v)}
  }
  if(!box?.isConnected||(own&&none))return !box?.isConnected;
  for(const {id,v} of got.values()){const i=$('#'+id);i.value=v;i.classList.add('ocr');i.dispatchEvent(new Event('input'))}
  const list=[...got.values()].map(x=>`${x.n} ${num(x.v)}`).join('، '),bad=dim+none,said=[];
  if(list)said.push(own&&!got.has(own)?`هاي مش صورة ${DIALS.find(d=>d[1]===own)[2]}. حطّيت الرقم بخانته: ${list}. تأكد منه قبل ما تحفظ.`:`انقرأ: ${list}. تأكد قبل ما تحفظ.`);
  for(const [x,y] of unsure)said.push(`الرقم ${num(x.v)} بيركب على ${x.n} وعلى ${y.n}. اختار الصورة من الزر اللي تحت العداد الصح.`);
  if(odd.length)said.push(`بالصورة ${odd.map(v=>num(v)).join(' و')}، وما بيركب على آخر أرقامك. تأكد من الصورة والتاريخ.`);
  if(bad)said.push(`${bad===1?'في صورة':bad===2?'في صورتين':`في ${bad} صور`} ما قدرت أقرأ منها. صوّر الشاشة من قدّامها وعن قريب، أو اكتب الرقم بإيدك.`);
  if(said.length)toast(said.join(' '),!list,7000);return true;
}

// ---------- the list ----------
// Home without the car, as a bill splits it (the car pays by its share of home's kWh); unknown while the car isn't read.
const alone=split=>split?.used.car==null?null:{kwh:Math.max(split.used.home-split.used.car,0),jod:Math.max(split.cost.home-split.cost.car,0)};
function figures({split,total,expected,readings}){
  const apart=alone(split),noCar=split&&'اقرأ عداد السيارة كمان',tile=(label,value,...small)=>`<div class="kpi"><small>${label}</small><b>${value}</b>${small.filter(Boolean).map(x=>`<small>${x}</small>`).join('')}</div>`;
  if(!split&&!total)return `<p class="hint">${readings.length?'اقرأ العداد الرئيسي كمان، وبتطلع المبالغ هون.':'ما في قراءات بعد آخر فاتورة. اكتب أرقام العدادات تحت، وبيطلعلك قديش صرفت إنت وقديش صرف الروف.'}</p>`;
  return `<div class="kpis" style="margin-bottom:6px">${tile('البيت (الشقة + السيارة)',jd(split?.cost.home),split?kw(split.used.home):'اقرأ عداد الروف مع الرئيسي')}${tile('البيت (مستقل)',jd(apart?.jod),apart?kw(apart.kwh):noCar)}
    ${tile('السيارة (مستقل)',jd(apart&&split.cost.car),apart?kw(split.used.car):noCar)}${tile('الروف (مستقل)',jd(split?.cost.roof),split&&kw(split.used.roof))}${tile('المجموع لحد هسا',jd(total?.cost.total),total&&kw(total.used.total))}
    ${tile('الفاتورة المتوقعة',jd(expected?.total,0),!expected?'بتبيّن بعد 3 أيام من الفاتورة':expected.home!=null&&`البيت ${jd(expected.home,0)}`,expected?.roof!=null&&`الروف ${jd(expected.roof,0)}`)}</div>
   <p class="hint" style="margin:0">${split&&total&&split.day!==total.day?`البيت والروف لحد قراءة ${dmy(split.day)}، والمجموع لحد ${dmy(total.day)}.`:`محسوبة لحد قراءة ${dmy((total||split).day)}، ومعها حصة كل واحد من الرسوم.`}</p>`;
}
// What each meter added since its last number before a reading, and home (the main meter less the roof's) since the last
// time both were read: `by`, and `from` the day of that number (null: the bill the list starts from). With no bill, the
// first reading has nothing before it. The `_jod` ones are what it cost: the amount at this reading less the one at the
// reading before, both as they are written in the list, so that they add up to it. The car has none: it pays a share of
// home's amount, which moves also when it was not charged.
const written=v=>v==null?null:Number(Number(v).toLocaleString('en-US',{maximumFractionDigits:2,useGrouping:false}));
const ADDED=[['main',x=>x.used.total,['main']],['roof',x=>x.used.roof,['roof']],['car',x=>x.used.car,['car']],['home',x=>x.used.home,['main','roof']],
  ['home_jod',x=>written(x.cost.home),['main','roof']],['roof_jod',x=>written(x.cost.roof),['main','roof']],['total_jod',x=>written(x.cost.total),['main']]];
function added(readings,bill){
  const last={};
  return readings.map(x=>{const add={};
    for(const [k,value,meters] of ADDED){const v=value(x),was=last[k]||(bill?{v:0,day:null}:null);if(v==null)continue;
      if(was&&meters.some(m=>x[m]!=null))add[k]={by:Math.round((v-was.v)*1000)/1000,from:was.day};
      last[k]={v,day:x.read_on}}
    return {...x,added:add}});
}
// It in words, "الفرق عن 10/05: رئيسي 40 · روف 10 · سيارة 0 · البيت 30", and where the list has amounts, what it cost:
// "كلّف: البيت 3.00 · الروف 1.00 · المجموع 4.00 JOD". A number that is not of the first one's day says its own.
const addedLine=(x,bill,cost)=>{const a=x.added||{},known=list=>list.filter(([k])=>a[k]),kwh=known([...DIALS.map(([m,,,n])=>[m,n]),['home','البيت']]),jod=cost?known([['home_jod','البيت'],['roof_jod','الروف'],['total_jod','المجموع']]):[];if(!kwh.length)return '';
  const dm=s=>dmy(s).slice(0,5),since=k=>a[k].from===null?(bill?`فاتورة ${dm(bill)}`:'الفاتورة اللي قبلها'):a[k].from===x.read_on?'قراءة قبلها بنفس اليوم':dm(a[k].from),head=since(kwh[0][0]);
  const words=(list,text)=>list.map(([k,n],i)=>`<span>${n} <b>${text(a[k].by,i===list.length-1)}</b>${since(k)===head?'':` (عن ${since(k)})`}${i<list.length-1?' ·':''}</span>`).join(' ');
  return `<small class="added">الفرق عن ${head}: ${words(kwh,v=>`<bdi dir="ltr">${num(v,1)}</bdi>`)}${jod.length?`<br>كلّف: ${words(jod,(v,last)=>last?jd(v):jd(v).replace(' JOD',''))}`:''}</small>`};
// One reading: its day and meters, what home and the roof used up to it (with the cost, in the running list), and what it
// added to the one before (and what that cost). `bill` is the day of the bill the list starts from.
const checkLine=(x,{own={},ch={},photos=0,cost=true,bill=null}={})=>{const side=(n,k)=>`<span class="ck"><small>${n} ${kw(x.used[k])}</small>${cost?`<b>${jd(x.cost[k])}</b>`:''}</span>`;
  return `<${cost?'button type="button"':'div'} class="line" data-ck="${x.id}"><span class="grow"><span>${dmy(x.read_on)}${photos?' 📷':''} ${own[x.id]?'<span class="st wait">بالآيفون</span>':tag(ch['check:'+x.id])}</span>
   <small>${dials(x)}</small>${x.over?`<small style="color:var(--amber)">${x.over==='roof'?'الروف أكثر من المجموع':'السيارة أكثر من البيت'}، تأكد من الأرقام.</small>`:''}</span>
   <span>${x.used.home==null?`<span class="ck"><small>المجموع ${kw(x.used.total)}</small>${cost?`<b>${jd(x.cost.total)}</b>`:''}</span>`:side('البيت','home')+side('الروف','roof')}</span>${addedLine(x,bill,cost)}</${cost?'button':'div'}>`};
async function followScreen(){
  const f=await followData(),{now}=f,s=now.start,shots=Object.fromEntries(f.checks.map(x=>[x.id,x.photos]));FTAB='read';
  openSheet(`${head('⚡ الكهرباء')}${tabs('read')}
   <div class="card"><h2 style="margin-bottom:2px">${now.bill_day?`شهر ${billMonth(now.bill_day)}`:'متابعة الكهرباء'}</h2>
    <p class="hint" style="margin:0 0 10px">${s?.bill_id?`من فاتورة ${dmy(s.day)} · الفاتورة الجاي بتنقرأ حوالي ${dmy(now.bill_day)}`:'ما في فاتورة لسا، فالحساب من أول قراءة.'}</p>${figures(now)}</div>
   <div class="card"><h2>قراءة جديدة</h2>${dialBoxes(m=>lastHint(lastDial(now,m)),m=>lastDial(now,m))}
    <div class="field"><label>تاريخ القراءة</label><input id="fDate" type="date" max="${today()}" value="${today()}"></div>
    <div id="readWarn" class="warn" style="margin-bottom:10px"></div>
    ${photoBlock('صور العدادات: بيقرأ الأرقام منها (اختياري)')}
    <p class="hint" style="margin-top:0">${s?'الخانات معبّاية بآخر أرقامك: غيّر العدادات اللي قرأتها، وامسح رقم أي عداد ما قرأته.':'اكتب العدادات اللي قرأتها واترك الباقي فاضي.'} القراءات بتضل هون، وما بينحسب شي قبل ما تعتمد الفاتورة. من الصور بتضل صور آخر قراءة بس، وبتنضاف للفاتورة لما تعتمدها.</p>
    <button class="btn" id="saveBtn">احفظ القراءة</button></div>
   ${now.readings.length?`<div class="card"><div class="sub">القراءات من آخر فاتورة</div>${added(now.readings,s.bill_id).reverse().map(x=>checkLine(x,{...f,photos:shots[x.id],bill:s.day})).join('')}
    <p class="hint">المبلغ جنب كل قراءة مجموع من الفاتورة لحد يومها، و«كلّف» هو مبلغ الفرق لحاله. اكبس على القراءة عشان تصلّحها أو تحذفها.</p></div>`:''}`,'follow');
  const range=m=>dialRangeOn(now,m,val('fDate')||today()),digital=(blobs,own)=>dialPhotos(blobs,range,own);
  bindTabs();bindPhotos(digital);drawPhotos();
  for(const [m,id] of DIALS)photoNumber(id,lastDial(now,m),CAT?.avg_use?.[m],digital);
  // Another day starts from the numbers before that day. defaultValue leaves alone what was typed or cleared.
  $('#fDate').onchange=()=>{for(const [m,id] of DIALS){const v=lastDial(now,m,val('fDate'));$('#'+id).defaultValue=v??'';$(`#${id}Hint`).innerHTML=lastHint(v)}};
  // A digit too many (typed or read from a photo) shows as far more than the usual use.
  sheet.querySelectorAll('input[type=number]').forEach(i=>i.addEventListener('input',()=>{$('#readWarn').textContent=DIALS.flatMap(([m,id,n])=>{const v=numv(id),avg=CAT?.avg_use?.[m],use=v-s?.[m];
    return v!=null&&!asFilled(id)&&s?.[m]!=null&&avg>0&&use>2*avg?[`${n}: ${Math.round(use)} kWh من آخر فاتورة، أكثر من ضعف المعدّل (${Math.round(avg)}). تأكد من الرقم.`]:[]}).join(' ')}));
  $('#saveBtn').onclick=async()=>{
    const btn=$('#saveBtn'),data={read_on:val('fDate'),main:numv('fMain'),roof:numv('fRoof'),car:numv('fCar')};
    // A number left as it was filled in says that meter did not move (unless a photo says the same). The car may well not
    // have been charged, but home and the roof use some every day, so that is asked first: the use of a meter that was not
    // read would go to the other one.
    const read=DIALS.filter(([m])=>data[m]!=null),same=read.filter(([,id])=>asFilled(id)&&!$('#'+id).classList.contains('ocr'));
    if(read.length&&same.length===read.length){const none='ما غيّرت ولا رقم. اكتب أرقام العدادات هلأ.';$('#readWarn').textContent=none;return toast(none,true)}
    for(const [m,id,n] of same)if(m!=='car'&&!confirm(`${n} لسا على آخر رقم (${num(data[m])})، يعني ما صرف شي من وقتها. إذا ما قرأته، ارجع وامسح رقمه.\n\nتحفظ القراءة هيك؟`)){$('#'+id).focus();$('#'+id).select();return}
    btn.disabled=true;
    const {bills,checks}=await followData(),why=Direct.checkProblem(bills,checks,data);if(why){btn.disabled=false;$('#readWarn').textContent=why;return toast(why,true)}
    await putEntry(newEntry('check',data));dropPhotos();await followScreen();sheet.scrollTop=0;toast('انحفظت القراءة ✓ وبتضل هون لحد ما تنزل الفاتورة');
    // Once uploaded, the list shows it like the others, unless another reading is being typed by then.
    await syncNow('follow');if($('[data-tab="read"].on')&&!PHOTOS.length&&DIALS.every(([,id])=>asFilled(id)))followScreen()};
  sheet.querySelectorAll('[data-ck]').forEach(b=>b.onclick=async()=>{const id=Number(b.dataset.ck);if(!leaveOk())return;if(!f.own[id])return editRecord('check',id,followScreen);
    const e=(await allEntries()).find(x=>x.id===f.own[id].id);if(!e||e.uploaded_at)return followScreen();
    if(inFlight.has(e.id))return toast('عم تنرفع هلأ، جرّب بعد لحظة');
    if(confirm(`قراءة ${dmy(e.data.read_on)} لسا ما انرفعت. تحذفها؟`)){await delEntry(e.id);followScreen()}});
}

// ---------- the bill ----------
async function billScreen(){
  const f=await followData(),{now,bills,tariff,rule}=f,month=billPeriod(now.bill_day||today()),label=billMonth(now.bill_day||today()),open=openPeriods(),ready=month&&month.status!=='closed';
  FTAB='bill';const shots=now.readings.some(x=>f.checks.find(c=>c.id===x.id)?.photos),period=()=>open.find(p=>String(p.id)===val('fPeriod')),any=(id,l)=>`<div class="field"><label>${l}</label><input id="${id}" type="number" inputmode="decimal" step="0.001" min="0"></div>`;
  openSheet(`${head('⚡ الكهرباء')}${tabs('bill')}
   <div class="card"><h2 style="margin-bottom:2px">فاتورة الكهرباء</h2><p class="hint" id="billFrom" style="margin:0 0 10px"></p>
    ${any('fInvoice','مبلغ الفاتورة (JOD)')}
    <div class="row"><div class="field"><label>لشهر</label><select id="fPeriod">${ready?'':'<option value="">اختار الشهر</option>'}${open.map(p=>`<option value="${p.id}" ${ready&&p===month?'selected':''}>${monthLabel(p.period_date)}</option>`).join('')}</select></div>
     <div class="field"><label>تاريخ القراءة</label><input id="fDate" type="date"></div></div>
    ${dialBoxes(()=>'')}
    <div id="billCheck"></div><div id="calcBox" style="margin-bottom:10px"></div>
    <details class="more"><summary>تفاصيل أكثر: الرسوم، الكيلومترات، ملاحظات</summary>
     <div class="row">${any('fFees','الرسوم')}${any('fKm','كيلومترات السيارة')}</div><p class="hint" style="margin-top:0">الرسوم بتنحسب من المبلغ، إلا إذا كتبتها بإيدك.</p>
     <div class="field"><label>تاريخ الفاتورة</label><input id="fBill" type="date" value="${today()}"></div><div class="field"><label>ملاحظات</label><input id="fNotes"></div></details>
    ${photoBlock('صور العدادات والفاتورة')}${shots?'<p class="hint" style="margin-top:0">📷 صور آخر قراءة بتنضاف للفاتورة لحالها.</p>':''}
    <button class="btn" id="saveBtn" disabled></button><p class="hint" style="text-align:center;margin-bottom:0">المصاريف ما بتتغيّر لما تعتمد الفاتورة.</p></div>`,'follow');
  bindTabs();bindPhotos();drawPhotos();
  let feesTyped=false,filled={},prev={},from=null;
  // What the form starts from: the running list for the month being followed, the bill before it for any other month.
  const numbers=()=>{const p=period();
    if(!p||p===month){const day=[now.bill_day||today(),today()].sort()[0],read=now.bill?.read_on;
      return {prev:now.start||{},from:now.bill,fDate:read>day?read:day,fMain:now.bill?.main?.value,fRoof:now.bill?.roof?.value,fCar:now.bill?.car?.value??now.start?.car}}
    const b=bills.filter(x=>x.period_date&&x.period_date<p.period_date).sort((a,b)=>b.period_date.localeCompare(a.period_date)||String(b.record_date).localeCompare(String(a.record_date)))[0]||{};
    const [m,y]=monthLabel(p.period_date).split('/').map(Number),n=Math.max(1,Math.min(28,CAT?.reading_day||6));   // read in the month after it
    return {prev:{main:b.main_current,roof:b.roof_current,car:b.car_current},from:null,fDate:`${m===12?y+1:y}-${String(m%12+1).padStart(2,'0')}-${String(n).padStart(2,'0')}`,fCar:b.car_current}};
  const fill=()=>{const n=numbers();   // what was typed over the numbers stays
    for(const id of ['fDate','fMain','fRoof','fCar'])if(val(id)===String(filled[id]??''))$('#'+id).value=n[id]??'';
    filled=n;prev=n.prev;from=n.from;$('#billFrom').textContent=from?`أرقام العدادات من قراءة ${dmy(from.read_on)}. اكتب مبلغ الفاتورة بس.`:'اكتب أرقام العدادات ومبلغ الفاتورة.';
    for(const [m,id] of DIALS){const at=from?.[m]?.on;$(`#${id}Hint`).innerHTML=`السابقة: <span class="num">${num(prev[m])}</span>${from&&!at?' · ما انقرأ بعدها':at&&at!==from.read_on?` · الحالي من قراءة ${dmy(at)}`:''}`}
    calc()};
  let ok=false;
  const calc=()=>{
    const p=period(),name=p?monthLabel(p.period_date):label,typed=numv('fMain')!=null&&numv('fRoof')!=null,amount=numv('fInvoice')>0,out=[];ok=false;
    const warn=(text,main)=>out.push(`<div class="syncbar"><span>${text}</span>${main==null?'':`<button type="button" class="btn" id="useMain">استعمل <bdi>${num(main,0)}</bdi></button>`}</div>`);
    if(!p)warn(month?.status==='closed'?`شهر ${label} مسكّر. افتحه من الكمبيوتر أول، أو اختار شهر ثاني.`:`شهر ${label} لسا مش مفتوح. افتحه من الكمبيوتر أول وحدّث القوائم، وقراءاتك بتضل محفوظة.`);
    else if(bills.some(b=>b.period_id===p.id&&Number(b.invoice_amount)>0))warn(`شهر ${name} إله فاتورة محفوظة. إذا بدك تصلّحها، افتحها من "القراءات".`);
    let c=null,main=null;
    if(typed||(amount&&prev.main!=null)){
      const d={main_prev:prev.main,main_current:numv('fMain'),roof_prev:prev.roof,roof_current:numv('fRoof'),car_prev:prev.car,car_current:numv('fCar')??prev.car,invoice_amount:numv('fInvoice')};
      const g=feesTyped?null:Direct.billGuess(d,tariff,rule),fees=g?g.fees:numv('fFees')||0;c=Direct.calcElectric({...d,fees},tariff);
      if(g)$('#fFees').value=amount&&typed?g.fees:'';
      if(g&&!amount)out.push(`<p class="hint">حسب القراءات الفاتورة لازم تطلع حوالي ${jd(g.amount)}.</p>`);
      else if(g?.fits&&c.valid&&typed)out.push(`<p class="hint" style="color:var(--green)">✓ الرسوم ${jd(g.fees,3)}، والمبلغ راكب على القراءات.</p>`);
      else if(g&&!g.fits){main=g.main;warn((typed?`المبلغ مش راكب على القراءات: الرسوم بتطلع ${jd(g.fees,3)}، والعادي حوالي ${jd(g.usual,3)}. `:'')+(main==null?'تأكد من الأرقام.':'إذا المبلغ صح، العداد الرئيسي لازم يكون هيك:'),main)}
      if(typed){const line=(n,use,cost)=>row(n,`${use==null?'':`${num(use,1)} kWh · `}${Number(cost).toFixed(3)} JOD`);
        $('#calcBox').innerHTML=`<div class="card" style="padding:10px 14px;margin:0"><b>🧮 الحساب</b>${line('الشقة',c.home_consumption,c.home_amount)}${line('السيارة',c.car_consumption,c.car_amount)}${line('الروف',c.roof_consumption,c.roof_amount)}${line('الرسوم (مقسومة نصين)',null,fees)}${line('<b>المجموع</b>',c.total_consumption,c.apartment_amount+c.roof_amount)}
          ${amount&&!c.valid?line('<span style="color:var(--amber)">الفرق عن الفاتورة</span>',null,c.check_diff):''}${tariff?'':'<small class="hint">بالتعرفة الافتراضية. حدّث القوائم من Drive لتاخذ تعرفتك.</small>'}</div>`}
    }
    if(!typed)$('#calcBox').innerHTML='';
    $('#billCheck').innerHTML=out.join('');
    // The reading was taken after the company's: the bill ended on its usual day.
    if(main!=null)$('#useMain').onclick=()=>{$('#fMain').value=main;if(from&&from.read_on>now.bill_day&&main<from.main?.value&&val('fDate')===from.read_on)$('#fDate').value=now.bill_day;calc()};
    ok=!!(p&&typed&&amount&&val('fDate'));$('#saveBtn').disabled=!ok;$('#saveBtn').textContent=`${typed&&amount&&!c.valid?'احفظها مسودة لشهر':'اعتمدها لشهر'} ${name}`};
  sheet.querySelectorAll('input[type=number]').forEach(i=>i.addEventListener('input',()=>{if(i.id==='fFees')feesTyped=val('fFees')!=='';calc()}));
  $('#fPeriod').onchange=fill;$('#fDate').onchange=()=>{const b=billPeriod(val('fDate'));if(open.includes(b)&&String(b.id)!==val('fPeriod')){$('#fPeriod').value=b.id;fill()}else calc()};
  fill();const digital=(blobs,own)=>dialPhotos(blobs,m=>dialRange(m,prev[m],30),own);for(const [m,id] of DIALS)photoNumber(id,prev[m],CAT?.avg_use?.[m],digital);
  $('#saveBtn').onclick=()=>{if(!ok)return;if(!PHOTOS.length&&!shots&&!confirm('ما في صورة للعداد. تحفظ بدون صورة؟'))return;$('#saveBtn').disabled=true;
    save('electricity',{approve:true,record_date:val('fDate'),bill_date:val('fBill')||val('fDate'),main_prev:prev.main??0,main_current:numv('fMain'),roof_prev:prev.roof??0,roof_current:numv('fRoof'),car_prev:prev.car??0,car_current:numv('fCar')??prev.car??0,
      invoice_amount:numv('fInvoice'),fees:numv('fFees')||0,car_km:numv('fKm'),notes:val('fNotes')},val('fPeriod'))};
}

// ---------- in the readings screen ----------
// The month being followed, on top of the bills.
async function followCard(){const {now}=await followData(),{split,total,expected}=now,apart=alone(split),line=(n,kwh,cost)=>`<div class="line"><span class="grow"><span>${n}</span></span><b>${kwh==null?'':kw(kwh)+' · '}${cost}</b></div>`;
  return `<div class="card"><div class="sub">${now.bill_day?`شهر ${billMonth(now.bill_day)} لحد هسا`:'متابعة الكهرباء'}</div>
   ${split?line('البيت (الشقة + السيارة)',split.used.home,jd(split.cost.home))+line('البيت (مستقل)',apart?.kwh,jd(apart?.jod))+line('السيارة (مستقل)',split.used.car,jd(apart&&split.cost.car))+line('الروف (مستقل)',split.used.roof,jd(split.cost.roof)):total?line('المجموع',total.used.total,jd(total.cost.total)):'<p class="hint" style="margin-top:0">ما في قراءات بعد آخر فاتورة.</p>'}
   ${expected?line('الفاتورة المتوقعة',null,jd(expected.total,0)):''}<button type="button" class="btn soft" id="goFollow" style="margin-top:8px">➕ قراءة جديدة أو فاتورة</button></div>`}
// The readings that led to a saved bill: what each had used by then, from the numbers of the bill before it.
function billReadings(x){const bill=(CAT?.meters?.electricity||[]).find(b=>b.id!==x.id&&Number(b.invoice_amount)>0&&Number(b.main_current)===Number(x.main_prev))?.record_date,list=Direct.measure({main:x.main_prev,roof:x.roof_prev,car:x.car_prev},Direct.billChecks(CAT?.meters?.electricity||[],CAT?.checks||[],x.id),null);
  return list.length?`<div class="card"><div class="sub">القراءات اللي قبل هالفاتورة</div>${added(list,true).reverse().map(c=>checkLine(c,{cost:false,bill})).join('')}</div>`:''}
