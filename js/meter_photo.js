// Reads the number of a digital electricity meter from a photo, on the phone itself: the photo is sent nowhere for it.
// The display is a dark rectangle on a light plate. It is found, straightened, and each of the seven bars of every digit is
// checked for being dark. Made for displays of six digits and a tenth (012345.6); of another kind of meter read() finds nothing.
'use strict';
const MeterPhoto=(()=>{
const W=440,H=106,RIM=4;                               // a straightened display, and its outermost points, which are left out
const LAYOUT={x:48,y:6,pitch:56.2,digits:7},WHOLE=6;   // where the digits stand in it, and how many are before the point
// A digit is 37 wide and 80 high. The inner part of its bars (top, upper right, lower right, bottom, lower left, upper left,
// middle), then what is never dark: its two holes and the space after it.
const BARS=[[10,1.5,27,8],[29.5,10,36,33],[29.5,47,36,70],[10,72,27,78.5],[1,47,7.5,70],[1,10,7.5,33],[10,36.5,27,43.5]];
const CLEAR=[[13,14,24,31],[13,50,24,66],[42,12,51,62]];
const DIGITS=['1111110','0110000','1101101','1111001','0110011','1011011','1011111','1110000','1111111','1111011'].map(s=>[...s].map(Number));
const between01=(v,a,b)=>v<a?a:v>b?b:v,middle=l=>[...l].sort((a,b)=>a-b)[l.length>>1];

// ---------- finding the display ----------
function gray(src,max){
  const w0=src.naturalWidth||src.width,h0=src.naturalHeight||src.height,s=Math.min(1,max/Math.max(w0,h0)),c=document.createElement('canvas');
  c.width=Math.round(w0*s);c.height=Math.round(h0*s);const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(src,0,0,c.width,c.height);
  const p=g.getImageData(0,0,c.width,c.height).data,d=new Float32Array(c.width*c.height);
  for(let i=0,j=0;i<d.length;i++,j+=4)d[i]=.3*p[j]+.59*p[j+1]+.11*p[j+2];
  return {w:c.width,h:c.height,d};
}
const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
const area=q=>Math.abs(q.reduce((t,p,i)=>{const n=q[(i+1)%q.length];return t+p[0]*n[1]-n[0]*p[1]},0))/2;
function hull(pts){
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const half=list=>{const r=[];for(const p of list){while(r.length>1&&cross(r[r.length-2],r[r.length-1],p)<=0)r.pop();r.push(p)}r.pop();return r};
  return half(pts).concat(half([...pts].reverse()));
}
// The smallest rectangle around a hull: the direction of its long side (always to the right), and its two lengths.
function tight(h){
  let best=null;
  h.forEach((a,i)=>{const b=h[(i+1)%h.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1e-6)return;const u=[(b[0]-a[0])/l,(b[1]-a[1])/l];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
    for(const p of h){const x=p[0]*u[0]+p[1]*u[1],y=p[1]*u[0]-p[0]*u[1];x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
    const A=(x1-x0)*(y1-y0);if(!best||A<best.A)best={A,u,long:x1-x0,short:y1-y0}});
  if(best&&best.long<best.short)best={A:best.A,u:[-best.u[1],best.u[0]],long:best.short,short:best.long};
  if(best&&best.u[0]<0)best.u=best.u.map(z=>-z);return best;
}
// The straight line most of the points are on (n·p=e): least squares, then again without the points far from it.
function line(pts){
  for(let use=pts,round=0;;round++){let mx=0,my=0,a=0,b=0,c=0;for(const p of use){mx+=p[0]/use.length;my+=p[1]/use.length}for(const p of use){const x=p[0]-mx,y=p[1]-my;a+=x*x;b+=x*y;c+=y*y}
    const t=.5*Math.atan2(2*b,a-c),n=[-Math.sin(t),Math.cos(t)],e=n[0]*mx+n[1]*my,off=pts.map(p=>Math.abs(p[0]*n[0]+p[1]*n[1]-e)),lim=Math.max(.8,2.5*middle(off)),next=pts.filter((_,i)=>off[i]<=lim);
    if(round===3||next.length<4)return {n,e};use=next}
}
const meet=(p,q)=>{const d=p.n[0]*q.n[1]-p.n[1]*q.n[0];return Math.abs(d)<1e-6?null:[(p.e*q.n[1]-q.e*p.n[1])/d,(p.n[0]*q.e-q.n[0]*p.e)/d]};
// Dark regions shaped like a display (a rectangle 2.6 to 7.5 times as long as it is high), at one brightness after another:
// at some of them the display stands alone on its plate, whatever the light is.
function displays(g){
  const {w,h,d}=g,out=[],seen=new Uint8Array(w*h),own=new Int32Array(w*h);
  for(let t=36;t<=212;t+=11){
    seen.fill(0);
    for(let s=0;s<d.length;s++){
      if(seen[s]||d[s]>=t)continue;
      let n=0,end=1,x0=w,x1=0,y0=h,y1=0;seen[s]=1;own[0]=s;
      while(n<end){const i=own[n++],x=i%w,y=(i-x)/w;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
        if(x>0&&!seen[i-1]&&d[i-1]<t){seen[i-1]=1;own[end++]=i-1}if(x<w-1&&!seen[i+1]&&d[i+1]<t){seen[i+1]=1;own[end++]=i+1}
        if(y>0&&!seen[i-w]&&d[i-w]<t){seen[i-w]=1;own[end++]=i-w}if(y<h-1&&!seen[i+w]&&d[i+w]<t){seen[i+w]=1;own[end++]=i+w}}
      const bw=x1-x0+1,bh=y1-y0+1;if(Math.max(bw,bh)<w*.07||Math.min(bw,bh)<8||x0===0||y0===0||x1===w-1||y1===h-1||n<bw*bh*.2)continue;
      // Its edge: the first and last point of every row and column.
      const L=new Int32Array(bh).fill(1e9),R=new Int32Array(bh).fill(-1),T=new Int32Array(bw).fill(1e9),B=new Int32Array(bw).fill(-1),edge=[];
      for(let j=0;j<n;j++){const i=own[j],x=i%w-x0,y=((i/w)|0)-y0;if(x<L[y])L[y]=x;if(x>R[y])R[y]=x;if(y<T[x])T[x]=y;if(y>B[x])B[x]=y}
      for(let y=0;y<bh;y++)edge.push([L[y]+x0-.5,y+y0],[R[y]+x0+.5,y+y0]);for(let x=0;x<bw;x++)edge.push([x+x0,T[x]+y0-.5],[x+x0,B[x]+y0+.5]);
      const hl=hull([...edge]),r=tight(hl),ha=area(hl);if(!r||r.long/r.short<2.6||r.long/r.short>7.5||ha/r.A<.8||n/ha<.55)continue;
      // Its corners: the farthest points along the diagonals, then where the lines through its four sides meet.
      const far=(a,b)=>hl.reduce((m,p)=>{const k=a*(p[0]*r.u[0]+p[1]*r.u[1])/r.long+b*(p[1]*r.u[0]-p[0]*r.u[1])/r.short;return !m||k>m[0]?[k,p]:m},null)[1];
      let q=[far(-1,-1),far(1,-1),far(1,1),far(-1,1)];
      const sides=q.map((a,i)=>{const b=q[(i+1)%4],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/l,(b[1]-a[1])/l];
        const near=edge.filter(p=>{const x=(p[0]-a[0])*u[0]+(p[1]-a[1])*u[1],y=(p[1]-a[1])*u[0]-(p[0]-a[0])*u[1];return x>l*.08&&x<l*.92&&Math.abs(y)<r.short*.12});return near.length>5?line(near):null});
      if(sides.every(Boolean)){const m=q.map((_,i)=>meet(sides[(i+3)%4],sides[i]));if(m.every((p,i)=>p&&Math.hypot(p[0]-q[i][0],p[1]-q[i][1])<r.short*.35))q=m}
      const fit=ha/area(q);if(fit>=.85&&fit<=1.15)out.push({q,fit:Math.min(fit,1/fit)*Math.min(1,n/ha+.1),long:r.long,short:r.short,x:(x0+x1)/2,y:(y0+y1)/2});
    }
  }
  return out;
}
// The display as seen from straight ahead: q is its corners in the photo, from the upper left one round.
function straighten(g,q){
  const A=[];[[0,0],[W,0],[W,H],[0,H]].forEach(([x,y],i)=>{const [X,Y]=q[i];A.push([x,y,1,0,0,0,-x*X,-y*X,X],[0,0,0,x,y,1,-x*Y,-y*Y,Y])});
  for(let i=0;i<8;i++){let p=i;for(let r=i+1;r<8;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];if(Math.abs(A[i][i])<1e-9)return null;
    for(let r=0;r<8;r++)if(r!==i){const f=A[r][i]/A[i][i];for(let c=i;c<9;c++)A[r][c]-=f*A[i][c]}}
  const m=A.map((r,i)=>r[8]/r[i]),o=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=x+.5,b=y+.5,z=m[6]*a+m[7]*b+1,X=between01((m[0]*a+m[1]*b+m[2])/z-.5,0,g.w-1.001),Y=between01((m[3]*a+m[4]*b+m[5])/z-.5,0,g.h-1.001),i=X|0,j=Y|0,f=X-i,e=Y-j,p=j*g.w+i;
    o[y*W+x]=(g.d[p]*(1-f)+g.d[p+1]*f)*(1-e)+(g.d[p+g.w]*(1-f)+g.d[p+g.w+1]*f)*e}
  return o;
}

// ---------- reading the digits ----------
// The brightness around every point with the digits taken out: along its row (a shadow along the frame is not a bar) and
// down its column (a shiny spot on a lying bar does not hide it). What reaches the rim is taken to go on beyond it.
function around(g){
  const t=new Float32Array(W*H),pad=48;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0,n=0;for(let j=Math.max(0,y-1);j<=Math.min(H-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(W-1,x+1);i++){v+=g[j*W+i];n++}t[y*W+x]=v/n}
  // The darkest or the lightest within r points, one round on the result of the other.
  const run=(a,at,step,n,rounds)=>{const m=n+2*pad,q=new Int32Array(m);let buf=new Float32Array(m),out=new Float32Array(m);for(let i=0;i<m;i++)buf[i]=a[at+between01(i-pad,RIM,n-1-RIM)*step];
    for(const [r,light] of rounds){let head=0,end=0,next=0;for(let i=0;i<m;i++){while(next<=Math.min(m-1,i+r)){while(end>head&&(light?buf[q[end-1]]<=buf[next]:buf[q[end-1]]>=buf[next]))end--;q[end++]=next++}while(q[head]<i-r)head++;out[i]=buf[q[head]]}[buf,out]=[out,buf]}
    for(let i=0;i<n;i++)a[at+i*step]=buf[i+pad]};
  const row=t.slice(),col=t;for(let y=0;y<H;y++)run(row,y*W,1,W,[[3,0],[3,1],[22,1],[22,0]]);for(let x=0;x<W;x++)run(col,x,W,H,[[2,0],[2,1],[9,1],[9,0]]);
  return row.map((v,i)=>Math.max(v,col[i]));
}
// How dark every point is against what is around it, as running sums, with the digits' slant taken out: as a share of it
// (right in a shadow), as a difference (right under a reflection, which adds the same light to a bar and to what is around
// it), or the two together.
function inks(R){
  const b=around(R),diff=[],kept={};for(let y=8;y<H-14;y+=3)for(let x=40;x<W-10;x+=3)diff.push(b[y*W+x]-R[y*W+x]);diff.sort((p,q)=>p-q);const full=Math.max(6,diff[Math.floor(diff.length*.93)]);
  const share=i=>Math.max(0,1-R[i]/Math.max(b[i],8)),more=i=>between01((b[i]-R[i])/full,0,1.2),two=new Float32Array(W*H),one=[share,more].map(f=>two.map((_,i)=>f(i)));for(let i=0;i<two.length;i++)two[i]=(one[0][i]+one[1][i])/2;
  const sums=(a,slant)=>{const s=new Float32Array((W+1)*(H+1));for(let y=0;y<H;y++){const by=slant/1000*(H/2-y);let l=0;for(let x=0;x<W;x++){const X=between01(x+by,0,W-1.001),i=X|0,f=X-i,p=(y+1)*(W+1)+x+1;l+=a[y*W+i]*(1-f)+a[y*W+i+1]*f;s[p]=s[p-W-1]+l}}return s};
  return {both:slant=>kept[slant]||(kept[slant]=sums(two,slant)),each:slant=>one.map(a=>sums(a,slant))};
}
let part=0; // how much of the last rectangle asked about is inside the display
function mean(s,x0,y0,x1,y1){
  const a=(x1-x0)*(y1-y0);x0=Math.round(Math.max(RIM,x0));y0=Math.round(Math.max(RIM,y0));x1=Math.round(Math.min(W-RIM,x1));y1=Math.round(Math.min(H-RIM,y1));if(x1<=x0||y1<=y0){part=0;return 0}
  const k=W+1,n=(x1-x0)*(y1-y0);part=Math.min(1,n/a);return (s[y1*k+x1]-s[y0*k+x1]-s[y1*k+x0]+s[y0*k+x0])/n;
}
// How well a digit standing at x,y looks like some number.
const v=new Float64Array(7),vis=new Float64Array(7);
function looks(s,x,y,sx,sy){
  let clear=0,m1=0,m2=0;for(const r of CLEAR)clear+=mean(s,x+r[0]*sx,y+r[1]*sy,x+r[2]*sx,y+r[3]*sy)/3;
  for(let i=0;i<7;i++){const r=BARS[i];v[i]=mean(s,x+r[0]*sx,y+r[1]*sy,x+r[2]*sx,y+r[3]*sy);vis[i]=part;if(v[i]>m1){m2=m1;m1=v[i]}else if(v[i]>m2)m2=v[i]}
  const on=(m1+m2)/2-clear;if(on<.04)return on-clear;
  let best=99;for(const d of DIGITS){let e=0;for(let i=0;i<7;i++)if(vis[i]>=.45){const z=between01((v[i]-clear)/on,-.15,1.15)-d[i];e+=z*z}if(e<best)best=e}
  return on*(1-best*.5)-clear;
}
// The digits of a straightened display: how far each one is from every number (0 = the very same bars).
function decode(R){
  const dark=inks(R),N=LAYOUT.digits,P=LAYOUT.pitch;
  // Ink before the first digit says the digits are not where they should be (upside down, or another display).
  const score=p=>{const s=dark.both(p.slant);let t=-2*mean(s,Math.max(12,p.x-P+6),p.y+8,p.x-9,p.y+72);for(let i=0;i<N;i++)t+=looks(s,p.x+i*P*p.sx,p.y,p.sx,p.sy);return t};
  // First everywhere they may stand (they are behind the glass, so the angle of the photo moves them), then in small steps
  // from the three best places.
  const list=[],starts=[];for(const sx of [.97,1,1.03])for(let x=LAYOUT.x-22;x<=LAYOUT.x+22;x+=4)for(let y=LAYOUT.y-14;y<=LAYOUT.y+20;y+=4){const p={x,y,sx,sy:1,slant:80};p.s=score(p);list.push(p)}
  list.sort((a,b)=>b.s-a.s);if(list[0].s<.8)return null;
  for(const p of list)if(starts.length<3&&!starts.some(q=>Math.abs(q.x-p.x)<6&&Math.abs(q.y-p.y)<6))starts.push(p);
  for(const p of starts){let step={x:2,y:2,sx:.015,sy:.03,slant:20};
    for(let round=0;round<14;round++){let moved=false;
      for(const k in step)for(const way of [1,-1]){const q={...p,[k]:p[k]+way*step[k]};if(q.slant<50||q.slant>115||Math.abs(q.sx-1)>.07||Math.abs(q.sy-1)>.13||Math.abs(q.x-LAYOUT.x)>26||q.y<LAYOUT.y-18||q.y>LAYOUT.y+24)continue;q.s=score(q);if(q.s>p.s+1e-6){Object.assign(p,q);moved=true;break}}
      if(moved)continue;if(step.x<1)break;step={x:step.x/2,y:step.y/2,sx:step.sx/2,sy:step.sy/2,slant:10}}}
  const p=starts.reduce((a,b)=>b.s>a.s?b:a),J=dark.each(p.slant);
  const see=[0,1].map(k=>Array.from({length:N},(_,i)=>{const X=p.x+i*P*p.sx,box=r=>mean(J[k],X+r[0]*p.sx,p.y+r[1]*p.sy,X+r[2]*p.sx,p.y+r[3]*p.sy),clear=CLEAR.reduce((t,r)=>t+box(r)/3,0),bars=BARS.map(r=>[box(r)-clear,part]),top=bars.map(b=>b[0]).sort((a,b)=>b-a);return {clear,bars,top:(top[0]+top[1])/2}}));
  // What a dark bar comes to in this photo, both ways. A bar is dark when either way says so; one that is partly behind the
  // frame counts for less.
  const full=[Math.max(.12,middle(see[0].map(d=>d.top))),Math.max(.2,middle(see[1].map(d=>d.top)))];let clean=0;
  const digits=see[0].map((a,i)=>{const b=see[1][i],bars=a.bars.map(([z,in_],j)=>[Math.max(z/full[0],b.bars[j][0]/full[1]),in_<.3?0:in_]),top=bars.filter(z=>z[1]).map(z=>z[0]).sort((x,y)=>y-x),on=Math.min(1.1,(top[0]+top[1])/2);
    const far=on>.3?DIGITS.map(d=>bars.reduce((t,[z,in_],j)=>{const m=between01(z/on,-.15,1.15)-d[j];return t+in_*m*m},0)):Array(10).fill(1.5);
    clean+=Math.max(-1,on>.3?1-Math.min(...far)-Math.max(0,a.clear/full[0]):-1)/N;return far.map(z=>Math.min(1.5,z))});
  return {digits,clean};
}
// The same display read from several outlines: what they say of every digit is averaged.
function vote(all){
  const clean=Math.max(...all.map(r=>r.clean)),use=all.filter(r=>r.clean>clean-.25);
  return {clean,digits:use[0].digits.map((_,i)=>{const far=DIGITS.map((_,d)=>use.reduce((t,r)=>t+r.digits[i][d],0)/use.length),s=far.map((z,d)=>[z,d]).sort((a,b)=>a[0]-b[0]);return {d:s[0][1],margin:s[1][0]-s[0][0],far}})};
}
// Every meter display in a photo, the clearest first: its digits (d the number, margin how much surer than the next one, far
// how far from each number) and `clean`, how much it looks like a display at all (1 = perfectly).
function read(src){
  const small=gray(src,800),big=gray(src,2400),k=big.w/small.w,places=[],out=[];
  // The same display is found at several brightnesses, with a slightly different outline each time.
  for(const c of displays(small).sort((a,b)=>b.fit-a.fit)){const p=places.find(p=>Math.hypot(p[0].x-c.x,p[0].y-c.y)<c.short*.6);
    if(!p){if(places.length<8)places.push([c])}else if(p.length<4&&p.every(u=>Math.abs(u.long-c.long)>=1||Math.abs(u.short-c.short)>=.6))p.push(c)}
  const look=(p,turn)=>{const all=[];p.forEach((c,i)=>{if(i>1&&!all.length)return;const R=straighten(big,c.q.map((_,j)=>c.q[(j+turn)%4].map(z=>z*k))),r=R&&decode(R);if(r)all.push(r)});return all.length?{...vote(all),x:p[0].x,y:p[0].y,long:p[0].long}:null};
  const best=(p,turns)=>{for(const r of turns.map(t=>look(p,t)).filter(Boolean).sort((a,b)=>b.clean-a.clean).slice(0,1))if(r.clean>.2)out.push(r)};
  // A photo taken with the phone on its side is tried both ways up, and one that shows nothing, upside down.
  for(const p of places){const [a,b]=p[0].q;best(p,Math.abs(b[1]-a[1])>Math.abs(b[0]-a[0])?[0,2]:[0])}
  if(!out.some(r=>r.clean>.5))for(const p of places)best(p,[2]);
  // Small print on the plate can look like a display too, but a much shorter one.
  const long=Math.max(...out.map(r=>r.long));
  return out.filter(r=>r.long>long*.5).sort((a,b)=>b.clean-a.clean).filter((r,i,all)=>!all.slice(0,i).some(b=>Math.hypot(b.x-r.x,b.y-r.y)<b.long*.5));
}
// The whole number from `from` to `to` that a display shows. null when none of them suits it (another meter, the wrong
// photo) or when two suit it almost as well. Knowing the meter's last number settles the first digits.
function between(r,from,to){
  const far=r.digits.slice(0,WHOLE).map(d=>d.far),free=far.reduce((t,f)=>t+Math.min(...f),0);let best=null,e1=Infinity,e2=Infinity;
  for(let n=Math.floor(from);n<=to&&n<10**WHOLE;n++){let e=0;for(let i=WHOLE-1,x=n;i>=0;i--){e+=far[i][x%10];x=Math.floor(x/10)}if(e<e1){e2=e1;e1=e;best=n}else if(e<e2)e2=e}
  return r.clean>.5&&e2-e1>=.25&&e1-free<=.5&&e1<=.25*WHOLE?best:null;
}
// The number with nothing known about the meter: only when every digit of it is clear.
const plain=r=>r.clean>.6&&r.digits.slice(0,WHOLE).every(d=>d.margin>=.35)?Number(r.digits.slice(0,WHOLE).map(d=>d.d).join('')):null;
return {read,between,plain};
})();
