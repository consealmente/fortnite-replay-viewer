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
function normalizedEpicId(raw) {
  const id = String(raw || '').trim().toLowerCase();
  return /^[0-9a-f]{32}$/.test(id) || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
    ? id.replaceAll('-', '') : '';
}
function matchClaim(claim, roster) {
  const id = normalizedEpicId(claim.id);
  if (id) {
    const exact = roster.filter(player => normalizedEpicId(player.epicId) === id);
    if (exact.length) return exact;
  }
  const name = (claim.name || '').trim().toLowerCase();
  return roster.filter(player => name && (!id || !normalizedEpicId(player.epicId))
    && player.name.trim().toLowerCase() === name);
}
function showDropMap(data) {
  const box=$('drop-results');
  box.replaceChildren(); dropShapes=[]; outsideDropPlayers.clear();
  if (!data) { $('drop-status').textContent=''; return; }
  const teams = new Map();
  const areas=[];
  const notes=[];
  let matched=0;
  for (const claim of data.claims) {
    const valid=Array.isArray(claim.shape) && claim.shape.length>=3 && claim.shape.every(pair=>
      Array.isArray(pair) && pair.length===2 && pair.every(Number.isFinite));
    const poly=valid ? claim.shape.map(dropWorld) : null;

    const matches = matchClaim(claim, model.roster);
    if (poly) {
      dropShapes.push(poly);
      const team = matches.length === 1 ? matches[0].team : null;
      const owner = claim.name || claim.id || 'Unnamed claim';
      areas.push({poly, owner: team != null && team >= 0 ? owner + ' (Team ' + team + ')' : owner});
    }
    if (matches.length!==1 || !poly) { notes.push((claim.name||'Unnamed claim')+' · '+(!poly?'no area boundary':'unmatched claim')); continue; }
    const p=matches[0], group=!model.isSolo && p.team!=null && p.team>=0 ? model.teams.get(p.team) : [p];
    const key=group[0].id;
    if (!teams.has(key)) teams.set(key,{group,polys:[],names:[]});
    teams.get(key).polys.push(poly); teams.get(key).names.push(claim.name); matched++;
  }
  $('drop-status').textContent=data.name+' · '+matched+'/'+data.claims.length+' claims matched. Verify map alignment and lobby before ruling.';
  for (const {group,polys,names} of teams.values()) for (const p of group) {
    const s=touchdown(p);
    const outside = s && polys.length === 1 && !containsLanding(polys[0],s[1],s[2]);
    if (outside) outsideDropPlayers.add(p.id);
    const label=!s?'Landing unknown':polys.length>1?'Multiple claims · verify':outside?'Outside claim · review':'Inside claim';
    const el=document.createElement(s?'button':'p');
    const owners = s ? areas.filter(area => containsLanding(area.poly,s[1],s[2])).map(area => area.owner) : [];
    let destination='Touchdown unknown';
    if (s) destination=owners.length>1 ? 'Overlapping claims: '+owners.join(' / ') :
      owners.length===1 ? 'Landed in: '+owners[0] : 'Outside all mapped claims';
    el.textContent=p.name+' · '+label+(s?' · '+fmtGriefTime(gameClock(s[0])):'')+' · Assigned: '+names.join(' / ')+' · '+destination;
    if (s) el.onclick=()=>{ $('land-dialog').close(); selectPlayer(p); play.t=s[0]; play.follow=p; syncFollowBtn(); holdCam=true; camTween=null; framePending=false; cam.x=s[1];cam.y=s[2];cam.zoom=Math.max(cam.zoom,KILL_ZOOM); };
    box.append(el);
  }
  if ($('land-dialog').open) openLandingMap();
  for(const note of notes){const el=document.createElement('p');el.textContent=note;box.append(el);}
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
