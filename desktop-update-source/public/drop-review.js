'use strict';
let dropShapes = [];
const outsideDropPlayers = new Set();
let dropRequest = 0;
function dropWorld([lat,lng]) {
  const b = MAP_BOUNDS;
  return [b.minX + lng / 256 * (b.maxX-b.minX), b.minY - lat / 256 * (b.maxY-b.minY)];
}
function containsLanding(poly,x,y) {
  let inside = false;
  for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const [a,b]=poly[i], [c,d]=poly[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function touchdown(p) {
  let previous, airborneTime, candidate;
  let samples = 0;
  for (const s of p.track) {
    if (!s.slice(0,5).every(Number.isFinite) || s.length < 5) {
      previous = candidate = undefined;
      continue;
    }
    if (s[4] & AIRBORNE) {
      airborneTime = (s[4] & (2 | 4)) ? s[0] : undefined;
      candidate = undefined;
    } else if (airborneTime != null && previous) {
      const dt = s[0] - previous[0];
      if (dt > 5 || s[0] - airborneTime > 20) return null;
      if (dt > 0) {
        // Movement flags can clear during the descent. Wait for a low vertical speed
        // and a stable altitude across multiple samples before accepting a position.
        if (Math.abs(s[3]-previous[3])/dt > 180 ||
            (candidate && Math.abs(s[3]-candidate[3]) > 150)) {
          candidate = undefined;
        } else {
          if (!candidate) { candidate = s; samples = 0; }
          samples++;
          if (samples >= 3 && s[0]-candidate[0] >= 2) return candidate;
        }
      }
    }
    previous=s;
  }
  return null;
}
function normalizedEpicId(raw){const id=String(raw||"").trim().toLowerCase();return /^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(id)?id.replaceAll("-",""):""}
function normalizedName(raw){return String(raw||"").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g,"").trim().replace(/\s+/g," ").toLowerCase()}
function dropTeamKey(p,solo){return !solo&&p.team!=null&&p.team>=0?"t:"+p.team:"p:"+p.id}
function resolveDropClaim(claim,roster,solo){
 const id=normalizedEpicId(claim.id),name=normalizedName(claim.name);
 const result=(matches,method)=>{const keys=[...new Set(matches.map(p=>dropTeamKey(p,solo)))];return keys.length===1?{key:keys[0],method,reason:null}: {key:null,method:null,reason:keys.length>1?"Ambiguous roster match":"No roster match"}};
 if(id){const matches=roster.filter(p=>normalizedEpicId(p.epicId)===id);if(matches.length)return result(matches,"Epic ID")}
 if(!name)return {key:null,method:null,reason:"No usable owner name or ID"};
 const matches=roster.filter(p=>normalizedName(p.name)===name);
 if(!matches.length)return {key:null,method:null,reason:"Owner not found in replay"};
 if(id&&matches.some(p=>normalizedEpicId(p.epicId)&&normalizedEpicId(p.epicId)!==id))return {key:null,method:null,reason:"Name matches, but Epic IDs conflict"};
 return result(matches,"Normalized name");
}
function classifyDrop(assigned,landed,sample){
 if(!sample)return "unknown";
 if(!assigned.length)return "unassigned";
 if(assigned.some(a=>landed.includes(a)))return "inside";
 return "outside";
}
let dropReview = null;
let dropData = null;
let dropManual = {};
function dropManualKey(data) {
  return 'vital-drop-manual:'+model.__code+':'+JSON.stringify([data.name,data.claims.map(c=>[c.id,c.name,c.shape])]);
}
function setManualDrop(index,key) {
  if (!dropData) return;
  if(key) dropManual[index]=key; else delete dropManual[index];
  try { localStorage.setItem(dropManualKey(dropData),JSON.stringify(dropManual)); } catch {}
  showDropMap(dropData);
}
function showDropMap(data) {
  dropData=data;
  dropShapes=[]; outsideDropPlayers.clear(); dropReview=null;
  if(!data) {
    dropManual={}; $('drop-status').textContent='Import a Vital lobby map to review assignments.';
    if($('land-dialog').open) openLandingMap();
    return;
  }
  try { dropManual=JSON.parse(localStorage.getItem(dropManualKey(data))||'{}'); } catch { dropManual={}; }
  const groups=new Map();
  for(const p of model.roster) {
    const key=dropTeamKey(p,model.isSolo);
    if(!groups.has(key)) groups.set(key,{key,team:p.team,players:[],claims:[]});
    groups.get(key).players.push(p);
  }
  const claims=data.claims.map((claim,index)=>{
    const valid=Array.isArray(claim.shape)&&claim.shape.length>=3&&claim.shape.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite));
    const poly=valid?claim.shape.map(dropWorld):null;
    const auto=resolveDropClaim(claim,model.roster,model.isSolo);
    const manual=groups.has(dropManual[index])?dropManual[index]:null;
    const key=manual||auto.key;
    const area={index,owner:claim.name||claim.id||'Unnamed claim',poly,key,method:manual?'Manual team assignment':auto.method,reason:!poly?'Missing or invalid boundary':!key?auto.reason:null,manual:!!manual,occupants:[]};
    if(poly) dropShapes.push(poly);
    if(poly&&key) groups.get(key).claims.push(area);
    return area;
  });
  const players=new Map();
  for(const group of groups.values()) for(const p of group.players) {
    const s=touchdown(p);
    const landed=s?claims.filter(c=>c.poly&&containsLanding(c.poly,s[1],s[2])):[];
    const state=classifyDrop(group.claims,landed,s);
    const row={p,s,key:group.key,assigned:group.claims,landed,state,contested:false};
    players.set(p.id,row);
    for(const c of landed)c.occupants.push(row);
    if(state==='outside')outsideDropPlayers.add(p.id);
  }
  for(const c of claims)c.contested=new Set(c.occupants.map(r=>r.key)).size>1;
  for(const r of players.values())r.contested=r.landed.some(c=>c.contested);
  dropReview={data,claims,groups,players};
  const matched=claims.filter(c=>c.poly&&c.key).length;
  $('drop-status').textContent=(data.name||'Vital lobby')+' · '+matched+'/'+claims.length+' claims matched. Verify lobby and map alignment.';
  if($('land-dialog').open)openLandingMap();
}
function restoreDropMap() {
  $('land-outside').checked=false;
  dropRequest++; $('drop-url').value=''; showDropMap(null);
  try { const saved=JSON.parse(localStorage.getItem('vital-drops:'+model.__code)); if(saved){showDropMap(saved.data);$('drop-url').value=saved.url;} } catch {}
}
document.getElementById('drop-saved').onclick=async()=>{
  const version=++dropRequest;
  const url='https://vitalscrims.com/maps/961825b5-c7fc-5ee6-9201-f8a9b408028a';
  try {
    const response=await fetch('/saved-vital-lobby.json');
    if (!response.ok) throw Error('Could not open the saved lobby map.');
    const data=await response.json();
    if(version!==dropRequest)return;
    showDropMap(data);
    $('drop-url').value=url;
    try { localStorage.setItem('vital-drops:'+model.__code,JSON.stringify({url,data})); }
    catch { showToast('Map loaded for this session only.'); }
  } catch(err){ if(version===dropRequest) showToast(err.message); }
};
document.getElementById('drop-import').onclick=async()=>{
  const version=++dropRequest;
  try {
    const url=new URL($('drop-url').value.trim());
    const match=/^\/maps\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(url.pathname);
    if(url.origin!=='https://vitalscrims.com'||!match) throw Error('Paste a Vital /maps/ lobby link.');
    $('drop-status').textContent='Loading assignments…';
    const r=await fetch('/api/vital-drop/'+match[1]);const data=await r.json();
    if(version!==dropRequest)return;
    if(!r.ok) throw Error(data.error||'Import failed.');
    showDropMap(data);
    try{localStorage.setItem('vital-drops:'+model.__code,JSON.stringify({url:url.href,data}));}catch{showToast('Map loaded for this session only.');}
  }catch(err){if(version===dropRequest)showToast(err.message);if(version===dropRequest && $('drop-status').textContent==='Loading assignments…')$('drop-status').textContent='Import failed. Previous assignments retained.';}
};
function drawDropClaims() {
  if(!dropShapes.length||!$('drop-overlay').checked)return;
  ctx.save();ctx.strokeStyle='#f4c660';ctx.lineWidth=2;
  for(const poly of dropShapes){ctx.beginPath();poly.forEach(([x,y],i)=>{const s=worldToScreen(x,y);if(i)ctx.lineTo(...s);else ctx.moveTo(...s);});ctx.closePath();ctx.stroke();}
  ctx.restore();
}
