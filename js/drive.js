// Google sign-in, Drive folders, the lists from the computer, and uploading entries.
'use strict';
// ---------- Google: sign in by redirect (works in Safari; the token lasts about an hour) ----------
// Shopping-only mode (someone else's phone) needs to see the folder shared with them, so it asks for Drive access;
// the full notebook keeps the narrower "files this app made" access.
let MODE='full',MYNAME='';
const SCOPE_FULL='https://www.googleapis.com/auth/drive.file',SCOPE_SHOP='https://www.googleapis.com/auth/drive';
// Always the folder address (".../" not ".../index.html"), so it matches the one redirect URI saved in Google Cloud.
const appUrl=()=>location.origin+location.pathname.replace(/index\.html$/,'');
async function signIn(next){const cid=await kvGet('client_id');if(!cid){openSettings();return toast('حط رقم Google Client ID بالإعدادات أول',true)}
  const state=crypto.getRandomValues(new Uint32Array(2)).join('-'),who=await kvGet('who'),quiet=next==='quiet';await settled;await kvSet('oauth',{state,next,place:placeNow()});
  const url='https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:cid,redirect_uri:appUrl(),response_type:'token',scope:MODE==='shop'?SCOPE_SHOP:SCOPE_FULL,include_granted_scopes:'true',state,...(who&&{login_hint:who}),...(quiet&&{prompt:'none'})});
  quiet?location.replace(url):location.href=url}
async function takeRedirect(){if(!location.hash.includes('access_token')&&!location.hash.includes('error='))return null;
  const h=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'',appUrl());const saved=await kvGet('oauth');await kvDel('oauth');
  const back=()=>comeBack(saved?.place).catch(e=>{console.warn(e);goHome()});
  if(h.get('error'))return await back(),saved?.next==='quiet'||toast('ما تم الربط مع Google: '+h.get('error'),true),null;
  if(!saved||saved.state!==h.get('state'))return await back(),toast('رد Google غير متوقع، جرّب مرة ثانية',true),null;
  await kvSet('token',{value:h.get('access_token'),exp:Date.now()+(Number(h.get('expires_in')||3000)-120)*1000});
  if(saved.next==='quiet'||(await kvGet('quiet'))?.works)await kvSet('quiet',{works:true,no:0,next:Date.now()+6e5});await back();return saved.next||null}
// Opened after the hour is over, the app gets a new sign-in by itself: Google answers without a page of its own (prompt=none)
// and the phone comes back where it was, now with fresh lists. Only from a page that is just being read, and once Google
// was reached quickly, or the phone would be left waiting, or on an error page. If Google has something to ask, or the phone
// does not come back, it is not tried again that day, and after three such days for a month; or, where it worked before (`works`),
// until a sign-in with the buttons, which work as always.
let asking=false;
async function signInAgain(){
  if(asking)return;asking=true;const cover=document.createElement('div');cover.className='cover';cover.innerHTML='<span class="chip busy" role="status">عم يحدّث</span>';
  try{
    const now=Date.now(),{works,no=0,next=0}=await kvGet('quiet')||{};
    if(!navigator.onLine||now<next||!atRest()||await validToken()||!(await kvGet('client_id'))||!(await kvGet(MODE==='shop'?'shopData':'key')))return;
    await fetch('https://accounts.google.com/generate_204',{mode:'no-cors',cache:'no-store',signal:AbortSignal.timeout(2000)});
    await entryLock;if(!atRest())return;
    document.body.append(cover);await kvSet('quiet',{works,no:no+1,next:now+(no<2?1:30)*864e5});await signIn('quiet');
    await new Promise(r=>setTimeout(r,6000));window.stop();   // still here
  }catch(e){console.warn(e)}finally{cover.remove();asking=false}
}
// The account, kept once its Drive had the lists, so that Google does not ask which one.
async function knowAccount(tok){if(await kvGet('who'))return;
  try{const {user}=await (await gapi(tok,'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).json();if(user?.emailAddress){await kvSet('who',user.emailAddress);if(!(await kvGet('quiet'))?.works)await kvDel('quiet')}}catch(e){console.warn(e)}}
// Another account, or another use of the phone: signed in from the start.
const forgetAccount=async()=>{for(const k of ['token','who','quiet'])await kvDel(k)};
// Google's answer brought to the page that is still open, not to a new start of the app: it starts anew with it. So does the
// page left for Google with the cover on, when the phone's back shows it again as it was.
addEventListener('hashchange',()=>{if(/[#&](access_token|error)=/.test(location.hash))location.reload()});
addEventListener('pageshow',e=>{if(e.persisted&&document.querySelector('.cover'))location.reload()});
async function validToken(){const t=await kvGet('token');return t&&t.exp>Date.now()?t.value:null}
async function token(next){const t=await kvGet('token');if(t&&t.exp>Date.now())return t.value;await signIn(next);return null}
async function gapi(tok,url,opt={}){const r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+tok,...(opt.headers||{})}});
  if(r.status===401){await kvDel('token');throw Object.assign(new Error('انتهت جلسة Google'),{reauth:true})}
  if(!r.ok)throw new Error('Drive: '+r.status+' '+(await r.text()).slice(0,160));return r}
const q=s=>s.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
async function findFolder(tok,name,parent){const query=`name = '${q(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`+(parent?` and '${parent}' in parents`:'');
  const r=await gapi(tok,'https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q:query,fields:'files(id,name)',pageSize:'10'}));return (await r.json()).files?.[0]?.id||null}
async function inboxFolder(tok){const root=await findFolder(tok,'Home Monthly System');const inbox=root&&await findFolder(tok,'Phone Inbox',root);
  if(!inbox)throw new Error('ما لقيت مجلد الآيفون على Drive. من البرنامج عالكمبيوتر افتح "من الآيفون" واضغط "تحديث" مرة أول.');return inbox}

// ---------- lists: read straight from the database copy on Drive ----------
let CAT=null;
// The key comes from the sync password and the salt of the Drive copy; asked once, then kept on the phone.
async function driveKey(tok,silent){
  const salt=await Direct.salt(tok);let key=await kvGet('key');
  if(key&&key.salt===salt)return key;if(silent)return null;
  const pass=prompt('اكتب كلمة تشفير المزامنة (نفس اللي بالبرنامج عالكمبيوتر):');if(!pass)return null;
  toast('بجهّز المفتاح… لحظة');return {salt,raw:await deriveRaw(pass,salt)}}
// silent: the automatic run — no Google page, no password prompt, no messages unless something arrived.
async function refreshCatalog(silent=false){
  if(!navigator.onLine)return silent?null:toast('بدك إنترنت لتحديث القوائم',true);
  if(silent&&!(await kvGet('key')))return;
  const tok=silent?await validToken():await token('refresh');if(!tok)return;
  try{
    const key=await driveKey(tok,silent);if(!key)return;
    let data;try{data=await Direct.lists(tok,key,CAT)}catch(err){if(err.badKey)await kvDel('key');throw err}
    // The other phone's shopping changes come in here too; a problem there never blocks the lists.
    try{data=await Direct.shopExchange(tok,key,data)}catch(err){if(err.reauth)throw err;console.warn('shared shopping',err)}
    const changed=!CAT||JSON.stringify({...CAT,generated_at:0})!==JSON.stringify({...data,generated_at:0});
    await kvSet('key',key);await kvSet('catalog',data);CAT=data;knowAccount(tok);await pruneShopping();renderHome();if(changed)refreshOpen();
    // By itself it doesn't cover a message still being read.
    if(!silent||(changed&&!$('#toast').classList.contains('show')))toast('تم تحديث القوائم ✓');
  }catch(e){if(e.reauth){if(!silent)signIn('refresh');else renderHome()}else if(!silent)toast(e.message,true)}
}

// ---------- saving: entries go straight into the database copy on Drive ----------
// Changes to saved entries go one at a time, so a quick second tap never writes over the first.
let entryLock=Promise.resolve();
function withEntries(fn){const run=entryLock.then(()=>fn());entryLock=run.catch(()=>{});return run}
// What was added to the program leaves the phone by itself, straight after the upload. This is for what older versions left.
// A shopping change stays until the lists show it (pruneShopping).
async function dropAdded(){for(const e of await allEntries())if(e.uploaded_at&&e.type!=='shopping')await delEntry(e.id)}
// Entries being uploaded right now: new shopping changes go into a fresh entry instead of these.
const inFlight=new Set();
// Takes back a record that is still only on the phone. One that is going up right now, or went up meanwhile, stays.
async function takeBack(id){
  const going=inFlight.has(id),there=!going&&(await allEntries()).some(e=>e.id===id&&!e.uploaded_at);
  if(there)await delEntry(id);else toast(going?'عم ينرفع هلأ، جرّب بعد لحظة':'انضاف للبرنامج قبل ما تلغيه. بتقدر تعدّله أو تحذفه من مكانه.',true);return there}
let uploading=false,uploadAgain=false;
async function upload(silent=false){
  // Something saved while an upload runs goes up straight after it, not never.
  if(uploading){uploadAgain=true;return}
  uploading=true;
  try{return await uploadOnce(silent)}
  finally{inFlight.clear();uploading=false;if(uploadAgain){uploadAgain=false;upload(true)}}
}
async function uploadOnce(silent){
  const pending=await withEntries(async()=>{const p=(await allEntries()).filter(e=>!e.uploaded_at&&!e.rejected);p.forEach(e=>inFlight.add(e.id));return p});
  if(!pending.length)return silent?null:toast('ما في شي جديد للرفع');
  if(!navigator.onLine)return silent?null:toast('بدك إنترنت للرفع',true);
  const key=await kvGet('key');if(!key)return silent?null:toast('اضغط "تحديث القوائم" أول عشان تدخل كلمة التشفير',true);
  const tok=silent?await validToken():await token('upload');if(!tok)return renderHome();
  const btn=$('#uploadBtn');btn.disabled=true;btn.textContent=`⬆️ بحفظ ${pending.length}…`;
  try{
    const res=await Direct.run(tok,pending,key),now=new Date().toISOString();let done=0;
    for(const e of pending)if(res.applied.includes(e.id)){await (e.type==='shopping'?putEntry({...e,uploaded_at:now}):delEntry(e.id));done++}
    if(res.catalog){CAT=res.catalog;await kvSet('catalog',CAT)}
    // A refusal (closed month, paid above actual, changed meanwhile) stays on the phone with the reason.
    for(const e of pending)if(res.failed[e.id]){e.rejected=res.failed[e.id];await putEntry(e)}
    const failed=Object.keys(res.failed).length;
    if(done||failed)toast((done?`انحفظ بالبرنامج ✓ (${done})`:'')+(failed?`${done?' · ':''}${failed} ما انضافوا، شوف السبب تحت`:''),!done);
  }catch(err){if(err.reauth&&!silent)signIn('upload');else if(!silent||!err.reauth)toast(err.message,true)}
  finally{btn.disabled=false;renderHome();refreshOpen()}
}
// Right after saving something: upload now; if the Google sign-in has run out, sign in again straight away
// (the person just tapped Save, so going to Google is expected), and the upload continues on return.
// next: what to do then, 'follow' to come back to the electricity readings.
async function syncNow(next='upload'){if(!navigator.onLine)return toast('انحفظ عالآيفون، وبيترفع لحاله أول ما يرجع النت');
  if(await validToken())return autoSync(true);if(!(await kvGet('key')))return autoSync(true);await signIn(next)}
// Automatic: upload, then fresh lists — when the app opens, when the internet comes back, and right after saving.
let lastAuto=0;
async function autoSync(force=false){
  if(!navigator.onLine||(!force&&Date.now()-lastAuto<20000))return;lastAuto=Date.now();
  if(MODE==='shop')return withBusy(null,()=>sharedSync());
  await withBusy(null,async()=>{await upload(true);await refreshCatalog(true)});
}

