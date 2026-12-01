import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {createHorseArtTexture,paintHorse} from './horse-art.js';

const STORAGE_KEY='art-pixel-offspring-v1';
const WALK_POSES=[3,2,0,2];
const ivory=new THREE.Color(0xe8e3dc);
const ease=t=>t*t*(3-2*t);

export function createOffspringHorses(scene,loader,data,movements,planRoute,safeFieldPoint,getHistory,onContact){
  let template=null,clipName=null,focusedChild=null;
  let resolveReady;
  const ready=new Promise(resolve=>{resolveReady=resolve});
  const children=[],waiting=[],contactRings=[],contactLabels=[];
  const pairCooldown=new Map();
  let contactClock=0;
  const fragmentGeometry=new THREE.BoxGeometry(.065,.065,.065);
  const ringGeometry=new THREE.RingGeometry(.24,.27,48);
  let loadError=null;
  let lastSavedAt=0;
  const saved=(()=>{try{const records=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');return Array.isArray(records)?records:[]}catch{return []}})();

  function saveState(){
    try{
      localStorage.setItem(STORAGE_KEY,JSON.stringify(children.map(child=>({id:child.id,a:child.a,b:child.b,x:child.root.position.x,z:child.root.position.z,yaw:child.root.rotation.y,phase:child.walkPhase,tone:child.tone,encounters:child.encounters}))));
    }catch(error){console.warn('Pixel offspring could not be saved',error)}
  }
  function clearBirthEffects(child){
    if(child.fragments){
      scene.remove(child.fragments);
      for(const fragment of child.fragments.children)fragment.material.dispose();
      child.fragments.clear();child.fragments=null;
    }
    if(child.ring){scene.remove(child.ring);child.ring.material.dispose();child.ring=null}
  }
  function clearBirthLabel(child){
    if(!child.birthLabel)return;
    child.root.remove(child.birthLabel);
    child.birthLabel.material.map.dispose();child.birthLabel.material.dispose();
    child.birthLabel=null;
  }
  function clearAll(){
    clearFocus();
    saved.length=0;waiting.length=0;
    for(const child of children){
      clearBirthEffects(child);clearBirthLabel(child);
      scene.remove(child.root);
      child.texture.dispose();child.material.dispose();
    }
    children.length=0;
    for(const ring of contactRings){scene.remove(ring);ring.geometry.dispose();ring.material.dispose()}
    contactRings.length=0;pairCooldown.clear();
    for(const label of contactLabels){scene.remove(label);label.material.map.dispose();label.material.dispose()}
    contactLabels.length=0;
    document.documentElement.dataset.offspringCount='0';
    try{localStorage.removeItem(STORAGE_KEY)}catch{}
  }
  function createNameLabel(title,subtitle){
    const canvas=document.createElement('canvas');
    canvas.width=512;canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.strokeStyle='#534b4966';ctx.lineWidth=3;
    ctx.strokeRect(5,7,502,112);
    ctx.fillStyle='#aa7182';ctx.fillRect(22,25,5,76);
    ctx.fillStyle='#55515a';
    let fontSize=32;
    do{ctx.font=`600 ${fontSize--}px Arial`}while(ctx.measureText(title).width>445&&fontSize>19);
    ctx.fillText(title,43,57);
    ctx.fillStyle='#77727a';ctx.font='22px Arial';ctx.fillText(subtitle,43,91);
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,opacity:0,depthTest:false}));
    sprite.position.set(0,1.44,0);sprite.scale.set(1.55,.39,1);
    return sprite;
  }
  function createBirthLabel(a,b){
    const name=data.collisions[`${a+1}-${b+1}`]?.englishName||`${movements[a].englishName} × ${movements[b].englishName}`;
    return createNameLabel(name,`${String(a+1).padStart(2,'0')} × ${String(b+1).padStart(2,'0')} · NEW HORSE`);
  }
  function paintContactImprints(canvas,encounters){
    const ctx=canvas.getContext('2d'),size=canvas.width;
    for(const [index,entry] of encounters.slice(-4).entries()){
      const palette=movements[entry.b-1]?.basePalette;
      if(!palette?.length)continue;
      let seed=(Number(entry.seed)||Number(entry.time)||index+1)>>>0;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
      ctx.save();ctx.filter=`blur(${Math.max(2,Math.round(size*.012))}px)`;
      for(let mark=0;mark<3;mark++){
        const pigment=new THREE.Color(palette[Math.floor(random()*palette.length)]).lerp(ivory,.3);
        const x=(.12+random()*.76)*size,y=(.1+random()*.8)*size;
        ctx.globalAlpha=.21;ctx.fillStyle=`#${pigment.getHexString()}`;
        ctx.beginPath();ctx.ellipse(x,y,(.045+random()*.09)*size,(.015+random()*.035)*size,random()*Math.PI,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
  }
  function make(a,b,point,history,tone,restored=null,birthId=null){
    // Birth sites and saved positions can fall inside a larger island after a layout change.
    point=safeFieldPoint(point);
    const texture=createHorseArtTexture(256);
    const encounters=Array.isArray(restored?.encounters)?restored.encounters.filter(entry=>Number.isInteger(entry.b)&&movements[entry.b-1]).slice(-24):[];
    paintHorse(movements[a],[...history,...encounters],data,texture);
    paintContactImprints(texture.image,encounters);
    const material=new THREE.MeshStandardMaterial({color:0xffffff,map:texture,roughness:.72,metalness:0,transparent:true,opacity:.05,side:THREE.DoubleSide,depthWrite:false});
    material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vPixelPosition;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvPixelPosition=position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vPixelPosition;')
        .replace('#include <map_fragment>',`vec2 pixelUv=clamp(vec2((vPixelPosition.x+16.0)/32.0,vPixelPosition.z/24.0),0.0,1.0);
          vec4 pigment=texture2D(map,pixelUv);
          diffuseColor.rgb=mix(vec3(.91,.89,.86),pigment.rgb,clamp(pigment.a*1.22,.0,.94));`);
    };
    material.customProgramCacheKey=()=> 'offspring-watercolor-pixel-v1';
    const model=cloneSkeleton(template);
    model.scale.setScalar(1.64/22);
    model.position.y=3.5*model.scale.y;
    model.traverse(mesh=>{if(mesh.isMesh){mesh.material=material;mesh.castShadow=true}});
    const timeline=model.getObjectByName('sketchfab.timeframe')||model.getObjectByName('sketchfab_timeframe')||model.children[0]?.children[0];
    const frames=timeline?.children.slice(0,4).reverse()||[];
    frames.forEach((frame,index)=>{frame.scale.setScalar(1);frame.visible=index===WALK_POSES[0]});
    const unusedFrames=timeline?.children.slice(4)||[];
    unusedFrames.forEach(frame=>{frame.visible=false});
    const root=new THREE.Group();root.add(model);root.position.copy(point).setY(0);root.scale.setScalar(restored?1:.03);root.rotation.y=restored?.yaw||0;scene.add(root);
    const birthLabel=restored?null:createBirthLabel(a,b);if(birthLabel)root.add(birthLabel);
    const palette=[...movements[a].basePalette,...movements[b].basePalette].map(hex=>new THREE.Color(hex).lerp(ivory,.48));
    const fragments=restored?null:new THREE.Group();if(fragments){fragments.position.copy(point);scene.add(fragments)}
    const seed=(a+1)*117+(b+1)*43+children.length*7;
    for(let i=0;fragments&&i<16;i++){
      const part=new THREE.Mesh(fragmentGeometry,new THREE.MeshBasicMaterial({color:palette[i%palette.length],transparent:true,opacity:.72,depthWrite:false}));
      const angle=i*2.399+seed*.17,radius=.45+(i%5)*.12;
      part.userData.from=new THREE.Vector3(Math.cos(angle)*radius,.04+(i%7)*.035,Math.sin(angle)*radius);
      part.userData.to=new THREE.Vector3((i%4-1.5)*.23,.16+Math.floor(i/4)*.2,(i%3-1)*.13);
      part.position.copy(part.userData.from);fragments.add(part);
    }
    const ring=restored?null:new THREE.Mesh(ringGeometry,new THREE.MeshBasicMaterial({color:palette[0],transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false}));
    if(ring){ring.rotation.x=-Math.PI/2;ring.position.copy(point).setY(-.052);scene.add(ring)}
    const walkPhase=restored?.phase||0;
    const pose=restored?WALK_POSES[Math.floor(walkPhase/.34)%WALK_POSES.length]:WALK_POSES[0];
    frames.forEach((frame,index)=>{frame.visible=index===pose});
    material.opacity=restored ? .92 : .05;
    const child={id:restored?.id||birthId||crypto.randomUUID(),a,b,root,model,frames,material,texture,fragments,ring,birthLabel,age:restored?10:0,tone,route:null,heading:seed*.37,walkPhase,pose,origin:point.clone(),encounters};
    children.push(child);
    document.documentElement.dataset.offspringCount=String(children.length);
    return child;
  }
  function reconcilePositions(){
    let moved=false;
    for(const child of children){
      const safe=safeFieldPoint(child.root.position);
      if(child.root.position.distanceToSquared(safe)<.0001)continue;
      child.root.position.copy(safe);child.route=null;moved=true;
      if(child.fragments)child.fragments.position.copy(safe);
      if(child.ring)child.ring.position.copy(safe).setY(-.052);
    }
    if(moved)saveState();
  }
  loader.load('assets/models/offspring/horse-pixel.glb',gltf=>{
    template=gltf.scene;clipName=gltf.animations[0]?.name||null;
    for(const record of saved){
      if(!Number.isInteger(record.a)||!Number.isInteger(record.b)||!movements[record.a]||!movements[record.b]||!Number.isFinite(record.x)||!Number.isFinite(record.z))continue;
      make(record.a,record.b,new THREE.Vector3(record.x,0,record.z),getHistory(record.a),record.tone||'natural',record);
    }
    const pending=waiting.splice(0);
    for(const args of pending)make(...args);
    if(saved.length||pending.length)saveState();
    document.documentElement.dataset.offspringModel='ready';
    window.offspringLoadStatus={loaded:true,animation:clipName};
    resolveReady(true);
  },undefined,error=>{loadError=String(error);waiting.length=0;document.documentElement.dataset.offspringModel='failed';window.offspringLoadStatus={loaded:false,error:loadError};resolveReady(false);console.error('Pixel offspring model failed',error)});

  function spawn(a,b,point,history,tone){
    if(loadError)return null;
    const id=crypto.randomUUID();
    const args=[a,b,point.clone(),history.map(entry=>({...entry})),tone,null,id];
    if(!template){waiting.push(args);return {id,root:null}}
    const child=make(...args);saveState();return child;
  }
  function find(id,a,b,occurrence=0){
    const exact=children.find(child=>id&&(child.id===id||child.id.startsWith(id)));
    if(exact)return exact;
    const lineage=children.filter(child=>child.a===a&&child.b===b);
    return lineage[occurrence]||lineage.at(-1)||null;
  }
  function clearFocus(){
    if(!focusedChild?.focusLabel)return;
    const label=focusedChild.focusLabel;
    focusedChild.root.remove(label);label.material.map.dispose();label.material.dispose();focusedChild.focusLabel=null;focusedChild=null;
  }
  function focus(id,a,b,occurrence=0){
    clearFocus();
    const child=find(id,a,b,occurrence);if(!child)return null;
    const name=data.collisions[`${child.a+1}-${child.b+1}`]?.englishName||`${movements[child.a].englishName} × ${movements[child.b].englishName}`;
    const label=createNameLabel(name,'GENERATED HORSE · FOLLOWING');
    label.position.set(0,2.24,0);label.material.opacity=.95;
    child.root.add(label);child.focusLabel=label;focusedChild=child;
    return child;
  }
  function refreshLineage(a,history){
    for(const child of children){
      if(child.a!==a)continue;
      transitionSkin(child,[...history,...child.encounters]);
    }
  }
  function transitionSkin(child,history,partner=null){
    const from=document.createElement('canvas');
    from.width=from.height=child.texture.image.width;
    from.getContext('2d').drawImage(child.texture.image,0,0);
    const next=createHorseArtTexture(from.width);
    paintHorse(movements[child.a],history,data,next);
    paintContactImprints(next.image,child.encounters);
    if(partner){
      const ctx=next.image.getContext('2d');
      ctx.save();ctx.globalAlpha=.28;ctx.globalCompositeOperation='soft-light';
      ctx.drawImage(partner,0,0,next.image.width,next.image.height);ctx.restore();
    }
    child.skinTransition={from,to:next.image,age:0};
    next.dispose();
  }
  function contact(first,second){
    const time=performance.now();
    const key=[first.id,second.id].sort().join(':');
    if(pairCooldown.has(key)&&time-pairCooldown.get(key)<12000)return;
    pairCooldown.set(key,time);
    const subject=first.a===second.a?first.b:first.a,source=second.a;
    const result=data.collisions[`${subject+1}-${source+1}`];
    const identity={subject,source,name:result?.englishName||`${movements[subject].englishName} × ${movements[source].englishName}`};
    const firstPigment=document.createElement('canvas'),secondPigment=document.createElement('canvas');
    for(const [canvas,child] of [[firstPigment,first],[secondPigment,second]]){
      canvas.width=canvas.height=child.texture.image.width;
      canvas.getContext('2d').drawImage(child.texture.image,0,0);
    }
    const stamp=Date.now();
    first.encounters.push({b:second.a+1,time:stamp,seed:stamp^(second.id.charCodeAt(0)<<12)^first.encounters.length,imprint:.75});
    second.encounters.push({b:first.a+1,time:stamp,seed:stamp^(first.id.charCodeAt(0)<<12)^second.encounters.length^0x6d27,imprint:.75});
    first.encounters=first.encounters.slice(-24);second.encounters=second.encounters.slice(-24);
    transitionSkin(first,[...getHistory(first.a),...first.encounters],secondPigment);
    transitionSkin(second,[...getHistory(second.a),...second.encounters],firstPigment);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.23,.27,40),new THREE.MeshBasicMaterial({color:0xa6c4bf,transparent:true,opacity:.4,side:THREE.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.copy(first.root.position).add(second.root.position).multiplyScalar(.5).setY(-.04);
    ring.userData.age=0;scene.add(ring);contactRings.push(ring);
    const label=createNameLabel(identity.name,'GENERATED HORSES · SKIN EVOLUTION');
    label.position.copy(ring.position).setY(.95);label.material.opacity=0;label.userData.age=0;
    scene.add(label);contactLabels.push(label);
    first.route=null;second.route=null;
    first.avoidUntil=second.avoidUntil=time+6000;
    onContact?.(first,second,identity,ring.position);
    saveState();
  }
  function detectContacts(delta){
    contactClock+=delta;if(contactClock<.18)return;contactClock=0;
    const grid=new Map(),size=1.2;
    for(const child of children){
      if(child.age<4)continue;
      const p=child.root.position,cx=Math.floor(p.x/size),cz=Math.floor(p.z/size);
      for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++){
        for(const other of grid.get(`${x},${z}`)||[]){
          if(p.distanceToSquared(other.root.position)<.62*.62)contact(child,other);
        }
      }
      const key=`${cx},${cz}`;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(child);
    }
  }
  function update(delta){
    for(const child of children){
      child.age+=delta;
      if(child.skinTransition){
        const transition=child.skinTransition;
        transition.age+=delta;
        const blend=ease(Math.min(1,transition.age/1.8));
        const ctx=child.texture.image.getContext('2d');
        ctx.clearRect(0,0,child.texture.image.width,child.texture.image.height);
        ctx.drawImage(transition.from,0,0);
        ctx.globalAlpha=blend;
        ctx.drawImage(transition.to,0,0);
        ctx.globalAlpha=1;
        child.texture.needsUpdate=true;
        if(blend>=1)child.skinTransition=null;
      }
      const t=Math.min(1,child.age/(child.tone==='slow'?3.1:2.25)),growth=ease(t);
      if(t<1){
        child.root.scale.setScalar(.03+.97*growth);
        child.root.position.y=-.12*(1-growth)+Math.sin(Math.PI*t)*.12;
        child.material.opacity=.08+.84*growth;
      }else if(child.fragments||child.ring){
        child.root.scale.setScalar(1);child.root.position.y=0;child.material.opacity=.92;
        clearBirthEffects(child);
      }
      if(child.birthLabel){
        child.birthLabel.material.opacity=growth*Math.min(1,Math.max(0,(9-child.age)/2));
        if(child.age>=9)clearBirthLabel(child);
      }
      if(child.ring){child.ring.scale.setScalar(.8+2.25*t);child.ring.material.opacity=Math.max(0,(1-t)*.4)}
      if(child.fragments)for(const fragment of child.fragments.children){
        fragment.position.lerpVectors(fragment.userData.from,fragment.userData.to,ease(Math.min(1,t*1.25)));
        fragment.material.opacity=Math.max(0,(1-t*1.3)*.72);
        fragment.rotation.y+=delta*.7;
      }
      if(t>=1){
        child.walkPhase+=delta;
        const pose=WALK_POSES[Math.floor(child.walkPhase/.34)%WALK_POSES.length];
        if(child.frames.length&&pose!==child.pose){
          child.frames[child.pose].visible=false;
          child.frames[pose].visible=true;
          child.pose=pose;
        }
        child.model.position.y=3.5*(.82/22)+Math.sin(child.walkPhase*Math.PI/.68)*.009;
        if(!child.route||child.route.progress>=1){
          const nearby=performance.now()<(child.avoidUntil||0)?null:children.filter(other=>other!==child&&other.age>=4&&other.root.position.distanceToSquared(child.root.position)<20*20&&(!pairCooldown.has([child.id,other.id].sort().join(':'))||performance.now()-pairCooldown.get([child.id,other.id].sort().join(':'))>=12000)).sort((left,right)=>left.root.position.distanceToSquared(child.root.position)-right.root.position.distanceToSquared(child.root.position))[0];
          child.route=planRoute(child.root.position,child.route?.heading||new THREE.Vector3(Math.cos(child.heading),0,Math.sin(child.heading)),nearby?.root.position);
        }
        const route=child.route;
        route.progress=Math.min(1,route.progress+delta*route.speed/Math.max(.01,route.from.distanceTo(route.to)));
        child.root.position.lerpVectors(route.from,route.to,route.progress);
        const trail=child.monitorTrail??=[];
        const pos=child.root.position, last=trail.at(-1);
        if(!last||Math.hypot(pos.x-last[0],pos.z-last[1])>.42){
          trail.push([+pos.x.toFixed(2),+pos.z.toFixed(2)]);
          if(trail.length>16)trail.shift();
        }
        const targetYaw=Math.PI-Math.atan2(route.heading.z,route.heading.x);
        const turn=Math.atan2(Math.sin(targetYaw-child.root.rotation.y),Math.cos(targetYaw-child.root.rotation.y));
        child.root.rotation.y+=turn*Math.min(1,delta*2.4);
      }
    }
    detectContacts(delta);
    for(let i=contactRings.length-1;i>=0;i--){
      const ring=contactRings[i];ring.userData.age+=delta;
      ring.scale.setScalar(1+ring.userData.age*2);
      ring.material.opacity=Math.max(0,.4*(1-ring.userData.age/1.5));
      if(ring.userData.age>=1.5){scene.remove(ring);ring.geometry.dispose();ring.material.dispose();contactRings.splice(i,1)}
    }
    for(let i=contactLabels.length-1;i>=0;i--){
      const label=contactLabels[i];label.userData.age+=delta;
      label.material.opacity=Math.min(1,label.userData.age*3)*Math.min(1,Math.max(0,(4-label.userData.age)/1.2));
      label.position.y+=delta*.045;
      if(label.userData.age>=4){scene.remove(label);label.material.map.dispose();label.material.dispose();contactLabels.splice(i,1)}
    }
    if(children.length&&performance.now()-lastSavedAt>5000){lastSavedAt=performance.now();saveState()}
  }
  return {spawn,refreshLineage,update,clearAll,find,focus,clearFocus,reconcilePositions,ready,get count(){return children.length}};
}
