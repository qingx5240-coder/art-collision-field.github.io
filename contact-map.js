import { mapData } from './field-map-data.js';
const svg=document.querySelector('#contact-map');
let project, liveLayer, lastDraw=0;
function shape(tag,attrs,parent){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  parent.append(el);
  return el;
}
function drawTrail(points, lane, parent){
  if(!points?.length)return;
  shape('polyline',{points:points.map(p=>project(...p).join(',')).join(' '),fill:'none',
    stroke:'#1b1b1b','stroke-width':lane?1.45:1.9,'stroke-linecap':'round','stroke-linejoin':'round',
    'stroke-dasharray':lane?'3 3.5':'.15 3.1'},parent);
}
function mark(point,hollow,parent){
  const [cx,cy]=project(...point);
  shape('circle',{cx,cy,r:3,fill:hollow?'white':'#171717',stroke:'#171717','stroke-width':1},parent);
}
export function drawContactMap(entries,movements,modules,portrait){
  svg.replaceChildren();
  shape('image',{class:'glb-plan',href:'assets/field-plan/glb.png',x:5,y:4,width:310,height:220},svg);
  const extent=axis=>Math.max(...modules.map(m=>Math.abs(m.position[axis])+m.diameter/2))+.8;
  const overlay=shape('g',{class:'contact-traces'},svg);
    // Place contact offsets around the matching GLB modules. Smooth distance
    // weights keep a continuous projection between the two different layouts.
    const [w,h]=mapData.size;
    const fit=Math.min(310/w,220/h);
    const anchors=mapData.anchors.map(([x,y])=>[160+(x-w/2)*fit,114+(y-h/2)*fit]);
    const localScale=Math.min(310/(2*extent('x')),220/(2*extent('z')));
    project=(x,z)=>{
      let sx=0, sy=0, sum=0;
      modules.forEach(({position},i)=>{
        const dx=x-position.x, dz=z-position.z;
        const weight=1/Math.max(.001,dx*dx+dz*dz)**2;
        sx+=(anchors[i][0]+dx*localScale)*weight;
        sy+=(anchors[i][1]+dz*localScale)*weight;
        sum+=weight;
      });
      return [sx/sum,sy/sum];
    };
  const recent=entries.filter(({entry})=>(entry.portrait===undefined||entry.portrait===portrait)&&(entry.point||entry.pointOffset)).slice(0,8);
  for(const item of recent.slice().reverse()){
    const {entry,a,type}=item;
    const group=shape('g',{opacity:item===recent[0]?1:.60},overlay);
    (entry.trails||[]).forEach((trail,i)=>drawTrail(trail,i,group));
    const p=entry.point||[modules[a].position.x+entry.pointOffset[0],modules[a].position.z+entry.pointOffset[1]];
    mark(p,type==='offspring',group);
  }
  liveLayer=shape('g',{},overlay);
  svg.setAttribute('aria-label','Top view of 32 field modules and recorded collision paths');
  lastDraw=0;
}
export function updateContactRoute(run,movements){
  if(!run||!liveLayer||performance.now()-lastDraw<100)return;
  lastDraw=performance.now();liveLayer.replaceChildren();
  for(const [path,actor,i] of [[run.pathA,run.actorA,0],[run.pathB,run.actorB,1]]){
    drawTrail(path.map(p=>[p.x,p.z]),i,liveLayer);
    mark([actor.position.x,actor.position.z],i,liveLayer);
  }
}
