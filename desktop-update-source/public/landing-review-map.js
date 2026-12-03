'use strict';
let landingSides = null;
function openWkeyLandings(w) {
  jumpToKill(w.e, w.tc - 4, w.A);
  $('land-outside').checked=false;
  landingSides = [w.A,w.B];
  openLandingMap();
}
function openLandingMap() {
  const dialog = $('land-dialog');
  if (!dialog.open) { setPlaying(false); dialog.showModal(); }
  const svg = $('land-plot'), list = $('land-roster');
  svg.replaceChildren(); list.replaceChildren();
  function node(tag, attrs) {
    const n = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) n.setAttribute(key,value);
    svg.append(n); return n;
  }
  const b = MAP_BOUNDS;
  const point = (x,y) => [1000*(x-b.minX)/(b.maxX-b.minX),1000*(y-b.minY)/(b.maxY-b.minY)];
  const view = (x,y,w) => svg.setAttribute('viewBox',[x,y,w,w].join(' '));
  view(0,0,1000);
  node('image',{href:mapImg.src || MAP_SRC,width:1000,height:1000,preserveAspectRatio:'none'});
  if ($('drop-overlay').checked) for (const poly of dropShapes)
    node('polygon',{points:poly.map(([x,y])=>point(x,y).join(',')).join(' '),fill:'none',stroke:'#f4c660','stroke-width':1.5});
  const groups = landingSides ? landingSides.map(p=> !model.isSolo && p.team!=null && p.team>=0 ? model.teams.get(p.team)||[p] : [p]) :
    [...model.teams.values()];
  const filter=$('land-outside');
  filter.disabled=!dropShapes.length;
  filter.title=filter.disabled?'Load an assigned drop map first.':'';
  const outsideOnly=filter.checked && !filter.disabled;
  const coords=[];
  $('land-title').textContent=landingSides?'W-key · team landings':'Landing map';
  for (const [index,group] of groups.entries()) {
    const visible=outsideOnly ? group.filter(p=>outsideDropPlayers.has(p.id)) : group;
    if (!visible.length) continue;
    const color=landingSides ? ['#49d6ff','#ff9172'][index] : teamColor(group[0].team);
    const heading=document.createElement('h3');
    heading.textContent=(landingSides ? ['Pushing side · ','Target side · '][index] : '') + teamName(group[0].team);
    heading.style.color=color; list.append(heading);
    for (const p of visible) {
      const s=touchdown(p);
      const row=document.createElement('button');
      row.textContent=p.name+' · '+(s?fmtGriefTime(gameClock(s[0])):'Landing unknown');
      row.disabled=!s; list.append(row);
      if (!s) continue;
      const [x,y]=point(s[1],s[2]); coords.push([x,y]);
      const dot=node('circle',{cx:x,cy:y,r:5,fill:color,stroke:'#111','stroke-width':1.5});
      const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=row.textContent;dot.append(title);
      const label=node('text',{x:x+7,y:y-6,fill:'white',stroke:'#101520','stroke-width':2,'paint-order':'stroke','font-size':12});
      label.textContent=p.name; label.style.display=landingSides?'':'none';
      row.onclick=()=>{view(x-90,y-90,180);label.style.display='';};
      dot.onclick=row.onclick;
    }
  }
  if (outsideOnly && !coords.length) list.textContent='No recorded outside landings for the selected teams.';
  if (landingSides && coords.length) {
    const xs=coords.map(p=>p[0]), ys=coords.map(p=>p[1]);
    const left=Math.min(...xs), top=Math.min(...ys);
    const w=Math.max(150,Math.max(...xs)-left+110,Math.max(...ys)-top+110);
    view(left-35,top-35,w);
  }
}
document.getElementById('btn-landmap').onclick=document.getElementById('land-all').onclick=()=>{
  landingSides=null;openLandingMap();
};
document.getElementById('land-close').onclick=()=>document.getElementById('land-dialog').close();
document.getElementById('drop-overlay').onchange=openLandingMap;

document.getElementById('land-outside').onchange=openLandingMap;
