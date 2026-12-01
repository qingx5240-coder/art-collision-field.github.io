import {MeshoptDecoder} from './vendor/meshopt_decoder.module.js';
import { drawContactMap, updateContactRoute } from './contact-map.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/OrbitControls.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {composeScene} from './scene-style.js';
import {movementCopy,collisionCopy} from './art-copy.en.js';
import {createHorseArtTexture,paintHorse} from './horse-art.js';
import {createOffspringHorses} from './offspring-horses.js';
import {createArchiveFluid} from './archive-fluid.js';
import {movementArchive} from './movement-archive.js';
import {artworkPreviews} from './artwork-previews.js';
import {createEntryTransition} from './entry-transition.js';
import {enableEnvironmentDemo} from './scene-environment-demo.js';
import {layoutFlowerClusters} from './collision-flower-layout.js';

const sceneSpaces=await fetch('assets/scene-spaces.json').then(response=>response.json());
const artData=await fetch('assets/art-data.json').then(response=>response.json());
const movements=artData.movements;
const stored=(()=>{
  try{
    const parsed=JSON.parse(localStorage.getItem('art-collision-history-v1')||'{}');
    return Object.fromEntries(Object.entries(parsed).filter(([key,value])=>Number(key)>=1&&Number(key)<=32&&Array.isArray(value)).map(([key,value])=>[key,value.filter(item=>Number.isInteger(item?.b)&&item.b>=1&&item.b<=32&&item.b!==Number(key))]));
  }catch{return {}}
})();
const histories=stored;
const offspringContacts=(()=>{try{const entries=JSON.parse(localStorage.getItem('art-offspring-contacts-v1')||'[]');return Array.isArray(entries)?entries.filter(entry=>entry&&typeof entry==='object'&&!Array.isArray(entry)):[]}catch{return []}})();
const priorOffspringById=(()=>{try{const records=JSON.parse(localStorage.getItem('art-pixel-offspring-v1')||'[]');return new Map(records.filter(record=>typeof record.id==='string').map(record=>[record.id.slice(0,4).toUpperCase(),record]))}catch{return new Map()}})();
const collisionTotal=()=>Object.values(histories).reduce((sum,items)=>sum+items.length,0)+offspringContacts.length;
const ui={
  archive:document.querySelector('#archive'),content:document.querySelector('#archive-content'),
  number:document.querySelector('#archive-number'),dock:document.querySelector('#collision-dock'),
  subject:document.querySelector('#subject-name'),original:document.querySelector('#subject-original'),
  select:document.querySelector('#gene-select'),sourcePick:document.querySelector('#source-pick'),preview:document.querySelector('#preview-name'),
  rule:document.querySelector('#preview-rule'),previewHeading:document.querySelector('#preview-heading'),
  collide:document.querySelector('#collide'),
  count:document.querySelector('#global-count'),historyCount:document.querySelector('#history-count'),
  index:document.querySelector('#index-panel'),
  indexGrid:document.querySelector('#index-grid'),indexToggle:document.querySelector('#index-toggle'),
  movementTab:document.querySelector('#tab-movement'),historyTab:document.querySelector('#tab-history')
};
const tooltip={
  element:document.querySelector('#scene-tooltip'),
  leader:document.querySelector('#scene-tooltip-leader'),
  number:document.querySelector('#scene-tooltip-number'),
  history:document.querySelector('#scene-tooltip-history'),
  english:document.querySelector('#scene-tooltip-english'),
  detail:document.querySelector('#scene-tooltip-detail'),
  palette:document.querySelector('#scene-tooltip-palette')
};
const horseFocus={
  element:document.querySelector('#horse-focus'),role:document.querySelector('#horse-focus-role'),
  name:document.querySelector('#horse-focus-name')
};
const notes={
  panel:document.querySelector('#field-notes'),toggle:document.querySelector('#field-notes-toggle'),
  badge:document.querySelector('#field-notes-badge'),close:document.querySelector('#field-notes-close'),
  status:document.querySelector('#field-status'),auto:document.querySelector('#auto-toggle'),
  reset:document.querySelector('#reset-collisions'),
  resetWarning:document.querySelector('#field-reset-warning'),
  logExpand:document.querySelector('#field-log-expand'),filters:document.querySelector('#field-log-filters'),
  filterButtons:[...document.querySelectorAll('[data-log-filter]')],sheetHandle:document.querySelector('#field-sheet-handle'),
  guide:document.querySelector('#field-encounter-guide'),
  progress:document.querySelector('#field-progress-bar'),count:document.querySelector('#field-log-count'),
  body:document.querySelector('#field-log-body'),announcement:document.querySelector('#field-log-announcement')
};
const observerUi={
  panel:document.querySelector('#observer-panel'),close:document.querySelector('#observer-close'),return:document.querySelector('#observation-return'),
  horse:document.querySelector('#observer-horse'),actions:document.querySelector('#observer-actions'),next:document.querySelector('#observer-next'),exit:document.querySelector('#observer-exit'),
  intro:document.querySelector('#observer-intro'),
  profileName:document.querySelector('#observer-profile-name'),profileMeta:document.querySelector('#observer-profile-meta'),
  profileDescription:document.querySelector('#observer-profile-description'),
  historyList:document.querySelector('#observer-history-list'),historyCount:document.querySelector('#observer-history-count'),
  historyEmpty:document.querySelector('#observer-history-empty'),
  marker:document.querySelector('#observer-marker'),markerName:document.querySelector('#observer-marker-name')
};
const observerDateFormat = new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'});
const tonePresets={slow:{pace:.82,imprint:.58},natural:{pace:.82,imprint:1},vivid:{pace:.82,imprint:1.32}};
const toneLabels={slow:'Subtle',natural:'Natural',vivid:'Bold'};
const savedFieldSetting=key=>{try{return localStorage.getItem(key)}catch{return null}};
const encounterTone=tonePresets[savedFieldSetting('art-collision-tone-v1')]?savedFieldSetting('art-collision-tone-v1'):'natural';
let autoEnabled=savedFieldSetting('art-collision-auto-v1')!=='false'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
let nextAutoAt=Infinity;
let lastFieldProgress=-1;
let archiveTab='movement';
let activeHistory=null;
let archiveSide=null;
let archiveManualPosition=null;
let archiveDrag=null;
let colliding=false;
let completedPair=null;
let logExpanded=false;
let logFilter='all';
const introSeen=savedFieldSetting('art-collision-intro-seen-v1')==='true';
let introDemoActive=false;
let introFocusPose=null;
ui.count.textContent=`${String(collisionTotal()).padStart(2,'0')} ENCOUNTERS IN THIS FIELD`;

const canvas=document.querySelector('#scene');
const stage=document.querySelector('#stage');
const fieldHeader=stage.querySelector('.site-header');
const loading=document.querySelector('#loading');
const progress=document.querySelector('#progress');
const entryStart=document.querySelector('#entry-start');
const entryReady=document.querySelector('#entry-ready');
const entryEnter=document.querySelector('#entry-enter');
const entrySkip=document.querySelector('#entry-skip');
const entryCover=document.querySelector('#entry-cover');
const entryLoadNote=document.querySelector('#entry-load-note');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio,1.15),1.4));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.94;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.VSMShadowMap;
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=true;
const archiveFluid=createArchiveFluid(document.querySelector('#archive-fluid'));
if(archiveFluid)ui.archive.classList.add('has-fluid');

const scene=new THREE.Scene();
scene.background=new THREE.Color(0xf5eced);
scene.fog=new THREE.Fog(0xf5eced,80,190);
const studio=new THREE.Scene();
studio.background=new THREE.Color(0xe9e3df);
for(const [x,y,z,w,h,color] of [
  [-4,5,3,4,5,0xfffbf5],[5,3,1,3,6,0xeee9e3],
  [0,6,-4,6,3,0xf0e8eb],[-5,1,-3,2,4,0xd6ced1]
]){
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));
  panel.position.set(x,y,z);panel.lookAt(0,0,0);studio.add(panel);
}
const reflections=new THREE.PMREMGenerator(renderer).fromScene(studio,.18,.1,12);
scene.environment=reflections.texture;
scene.environmentIntensity=.22;
const camera=new THREE.PerspectiveCamera(31,1,.1,600);
camera.position.set(14.2,20.5,25.8);
camera.lookAt(0,-.9,0);
const controls=new OrbitControls(camera,canvas);
controls.target.set(0,-.9,0);
controls.enableDamping=true;
controls.dampingFactor=.08;
controls.enablePan=true;
controls.screenSpacePanning=true;
controls.zoomToCursor=true;
controls.minDistance=2.5;
controls.maxDistance=260;
controls.minPolarAngle=.08;
controls.maxPolarAngle=Math.PI*.49;
controls.rotateSpeed=.7;
controls.zoomSpeed=.9;
controls.panSpeed=.8;
controls.addEventListener('start',()=>{
  cameraTransition=null;
  if(observationIndex!==null){observationOrbiting=true;observationResumeAt=Infinity;observationEntry=null}
  canvas.classList.add('is-dragging');
  if(hoverInput==='mouse')clearSceneHover();
});
controls.addEventListener('end',()=>{
  if(observationIndex!==null){observationOrbiting=false;observationResumeAt=performance.now()+1400}
  canvas.classList.remove('is-dragging');
  if(hoverInput==='mouse'&&lastMousePosition&&ui.index.hidden)refreshMouseHover();
});

scene.add(new THREE.HemisphereLight(0xf7f2ec,0xded3d8,.88));
const sun=new THREE.DirectionalLight(0xfffaef,1.14);
sun.position.set(-96,132,72);
sun.castShadow=true;
sun.shadow.mapSize.set(1536,1536);
sun.shadow.radius=10;
sun.shadow.blurSamples=12;
sun.shadow.intensity=.76;
sun.shadow.normalBias=.009;
// Cover both field layouts from the same light angle, even when the view zooms in.
Object.assign(sun.shadow.camera,{left:-104,right:104,top:104,bottom:-104,near:1,far:310});
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun,sun.target);
const fill=new THREE.DirectionalLight(0xeee5e9,.24);fill.position.set(18,12,-16);scene.add(fill);

const floorMaterial=new THREE.MeshStandardMaterial({color:0xfff6e6,emissive:0xfff4df,emissiveIntensity:.18,roughness:.97,metalness:0});
const floorHazeOffset={value:0};
floorMaterial.onBeforeCompile=shader=>{
  shader.uniforms.fieldHazeOffset=floorHazeOffset;
  shader.uniforms.fieldRoseHaze={value:new THREE.Color(0xe7d9e8)};
  shader.uniforms.fieldWarmHaze={value:new THREE.Color(0xffefdc)};
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vFloorPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nvFloorPosition=(modelMatrix*vec4(position,1.0)).xyz;');
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`
      #include <common>
      varying vec3 vFloorPosition;
      uniform float fieldHazeOffset;
      uniform vec3 fieldRoseHaze;
      uniform vec3 fieldWarmHaze;
      vec3 pigmentSpeckle(vec2 pixel) {
        vec3 h = fract(floor(pixel).xyx * vec3(.1031,.1030,.0973));
        h += dot(h,h.yzx + 33.33);
        return fract((h.xxy + h.yzz) * h.zyx) - .5;
      }
    `)
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 ground = vFloorPosition.xz;
      vec2 wash = ground / 29.;
      float rose = 0.;
      float accentWeight = 0.;
      vec3 accents = vec3(0.);
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec2 cell = floor(wash) + vec2(float(x),float(y));
          vec3 seed = pigmentSpeckle(cell) + .5;
          vec2 center = cell + .08 + .84 * seed.xy;
          float radius = mix(.57,.98,seed.z);
          float dist = distance(wash,center);
          rose += 1. - smoothstep(0.,radius,dist);
          vec3 tint = seed.y < .36 ? vec3(1.,.94,.61)
                    : seed.y < .66 ? vec3(.55,.91,.82) : vec3(.76,.63,.94);
          float accent = smoothstep(.43,.76,seed.x)
                       * (1. - smoothstep(0.,radius*.53,dist));
          accents += tint * accent;
          accentWeight += accent;
        }
      }
      vec3 dye = mix(vec3(1.,.55,.39),vec3(.98,.19,.47),1. - exp(-1.8*rose));
      dye = mix(dye,accents/max(.0001,accentWeight),.63*min(1.,accentWeight));
      diffuseColor.rgb *= dye;
    `)
    .replace('#include <fog_fragment>',`
      #include <fog_fragment>
      float viewDepth=vViewPosition.z-fieldHazeOffset;
      float warmSide=smoothstep(-.42,.46,vViewPosition.x/max(1.0,vViewPosition.z));
      float warmHaze=smoothstep(96.0,150.0,viewDepth);
      vec3 haze=mix(fieldRoseHaze,fieldWarmHaze,warmHaze*mix(.54,1.0,warmSide));
      float atmosphere=smoothstep(70.0,146.0,viewDepth)*(1.0-smoothstep(165.0,205.0,viewDepth));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(haze,1.0)).rgb,atmosphere*.32);
      // Fine print grain at display resolution, stable across frames and zoom levels.
      vec3 speckle = pigmentSpeckle(gl_FragCoord.xy);
      float grainStrength = mix(.155,.065,smoothstep(85.,185.,viewDepth));
      gl_FragColor.rgb += grainStrength * mix(vec3(speckle.r),speckle,.52);
      #ifdef USE_FOG
        // Fade the finite floor into the backdrop at grazing viewing angles.
        float floorEdge=max(abs(vFloorPosition.x),abs(vFloorPosition.z));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,smoothstep(168.0,200.0,floorEdge));
      #endif
    `);
};
const floor=new THREE.Mesh(new THREE.PlaneGeometry(400,400),floorMaterial);
floor.rotation.x=-Math.PI/2;floor.position.y=-.12;floor.receiveShadow=true;scene.add(floor);
async function loadDesertGround(){
  // Heights in millimetres, sampled from the nine tiles in desert-landscapes/model.fbx.
  const resolution=289;
  const response=await fetch('assets/models/desert-ground.u16');
  if(!response.ok)throw new Error('Terrain request failed: '+response.status);
  const heights=new Uint16Array(await response.arrayBuffer());
  if(heights.length!==resolution*resolution)throw new Error('Incomplete desert terrain');
  const terrain=new THREE.PlaneGeometry(400,400,resolution-1,resolution-1);
  const positions=terrain.attributes.position;
  for(let i=0;i<positions.count;i++)positions.setZ(i,heights[i]*.00064);
  // Retain dune-slope shading through the level riding area.
  terrain.computeVertexNormals();
  for(let i=0;i<positions.count;i++){
    const extent=Math.max(Math.abs(positions.getX(i)),Math.abs(positions.getY(i)));
    const away=THREE.MathUtils.smoothstep(extent,100,153);
    const relief=positions.getZ(i);
    positions.setZ(i,THREE.MathUtils.lerp(.10*(1-Math.exp(-relief)),relief,away));
  }
  terrain.computeBoundingSphere();
  floor.geometry.dispose();
  floor.geometry=terrain;
  renderer.shadowMap.needsUpdate=true;
  render();
}
loadDesertGround().catch(error=>console.warn('Desert terrain unavailable',error));
enableEnvironmentDemo(scene,floorMaterial,stage);

// Deliberate clusters leave breathing room between the dense center and outer scenes.
const layout=[
[-10.5,6.3,.78,-.20],[-7.9,8.4,.63,.31],[-5.8,6.9,.92,-.16],[-3.1,8.1,.67,.46],
[-.3,6.2,.95,-.32],[2.8,8.5,.66,.25],[5.3,6.9,.78,-.39],[9.2,7.5,.60,.18],
[-11.4,2.3,.72,.45],[-8.2,3.7,1.08,-.23],[-5.1,3.6,.79,.54],[-2.5,4.9,1.17,-.15],
[.1,2.8,.94,.27],[3.2,4.5,1.05,-.42],[6.7,3.1,.93,.37],[10.2,4.0,.74,-.11],
[-12.2,-1.3,.64,-.24],[-9.6,-.4,.86,.18],[-6.5,1.0,1.14,-.37],[-3.4,.1,1.04,.43],
[-.5,-.5,1.22,-.24],[2.7,.6,1.08,.22],[5.3,-1.0,1.20,-.42],[9.0,.3,.81,.29],
[-10.8,-4.9,.76,.16],[-7.0,-3.6,1.18,-.24],[-4.0,-5.4,.86,.36],[-1.4,-3.3,1.28,-.31],
[2.3,-4.6,1.06,.26],[6.4,-3.8,.96,-.19],[-5.4,-8.0,.81,.42],[1.1,-7.4,.89,-.28]
];
const portraitLayout=[
[-3.4,11.4],[-.8,12.1],[2.7,10.8],[-3.9,8.7],[-1.2,9.4],[1.8,7.9],[3.8,8.8],
[-3.2,6.0],[.2,6.6],[3.1,5.5],[-3.9,3.3],[-1.3,4.2],[2.2,3.1],[4.8,3.9],
[-3.3,.8],[0,1.4],[3.1,.3],[-3.8,-1.9],[-1.3,-1.1],[1.5,-2.3],[4.2,-1.4],
[-3.0,-4.6],[.2,-3.8],[3.0,-5.1],[-3.8,-6.9],[-1.4,-6.2],[1.4,-7.3],[4.8,-6.5],
[-3.0,-9.3],[.2,-10.2],[3.2,-9.1],[0,-12.6]
];
const roots=[];
let selected=null;
let focusedHorseIndex=null;
let focusedHorseRole='subject';
let focusScreen=null;
let indexMode='primary';
let followFocusedHorse=false;
let birthFollow=null;
let focusedOffspring=null;
let horse=null;
let horseModel=null;
let detailRoot=null;
let detailRequest=0;
let cameraTransition=null;
const contextHorses=[];
const contextMixers=[];
const actorsByScene=Array(32).fill(null);
const horseRoutes=Array(32);
const horseVitals=movements.map((_,index)=>({health:83+(index*13)%18,stamina:62+(index*17)%36,resource:55+(index*11)%40,intent:null,task:'Roaming',resting:false,foraging:false,aiding:false,routeRefresh:false,deathAt:null,dead:false}));
let observationIndex=null;
let observationOrbiting=false;
let observationResumeAt=0;
let observationEntry=null;
let observationHeading=new THREE.Vector3(0,0,1);
let observationShot='Follow';
let observationGroupUntil=0;
let observationGroupIndices=[];
let horseRoutesPortrait=null;
const HORSE_WORLD_HEIGHT=2.36;
const HORSE_RUN_SPEED=1.5;
const HORSE_STRIDE=1.9;
// The 32 circular structures are 50% larger than their original 1.28 scale.
// Keep their passage widths usable by spreading their centers with them.
const MODULE_LAYOUT_SCALE=2;
const ARCHITECTURE_SCALE=1.92*MODULE_LAYOUT_SCALE;
const SCENE_SPREAD=2.5*MODULE_LAYOUT_SCALE;
// Earlier versions stored horses at contact forever. Encounters now leave a visual trace
// while both horses return to the field and keep moving.
const parkedHorses=new Map();
const returningHorses=new Map();
let collisionRun=null;
const detailStatus=document.querySelector('#detail-status');
const back=document.querySelector('#back');
function isPortrait(){return stage.clientWidth/stage.clientHeight<.72}
function scenePosition(index){
  const [x,z]=isPortrait()?portraitLayout[index]:layout[index];
  if(isPortrait())return [x*1.4*(1+.13*(1-Math.abs(x)/3.9))*SCENE_SPREAD,z*1.4*(1+.16*(1-Math.abs(z)/12.1))*SCENE_SPREAD];
  return [x*1.16*(1+.3*(1-Math.abs(x)/12.2))*SCENE_SPREAD,z*1.16*(1+.3*(1-Math.abs(z)/8.5))*SCENE_SPREAD];
}
function placeScene(root,index){
  const [x,z]=scenePosition(index);
  root.position.set(x,0,z);
  root.scale.copy(root.userData.baseScale).multiplyScalar(ARCHITECTURE_SCALE*(isPortrait()?.82:1));
}

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
THREE.Cache.enabled=true;
const offspringHorses=createOffspringHorses(scene,loader,artData,movements,planOffspringRoute,safeOffspringPoint,historyFor,recordOffspringContact);
function styleHorse(model,index){
  const movement=movements[index];
  const artTexture=createHorseArtTexture(512);
  paintHorse(movement,[],artData,artTexture);
  const flowTime={value:index*.37};
  const palette=movement.basePalette.map(hex=>new THREE.Color(hex).lerp(new THREE.Color(0xece9e5),.12));
  const ruleModes={
    dominant:0,seep:0,gesture:0,motion:0,wave:0,dramatic:0,chiaroscuro:0,
    fragment:1,tag:1,diagonal:1,plane:1,grid:1,geometry:1,blocks:1,module:1,interface:1,glitch:1,subtract:1,
    speckle:2,dotfield:2,repeat:2,
    optical:3,
    vine:4,fan:4,ornament:4
  };
  const ruleMode=ruleModes[movement.originalRule]??0;
  const material=new THREE.MeshPhysicalMaterial({
    color:0xffffff,map:artTexture,transparent:true,opacity:.9,depthWrite:true,
    roughness:.58,metalness:0,clearcoat:.12,clearcoatRoughness:.8,side:THREE.DoubleSide
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.horseFlowTime=flowTime;
    shader.uniforms.horsePalette={value:palette};
    shader.uniforms.horseRule={value:ruleMode};
    shader.uniforms.horseSeed={value:index*.71};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vHorsePosition;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvHorsePosition=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vHorsePosition;\nuniform float horseFlowTime;\nuniform vec3 horsePalette[4];\nuniform float horseRule;\nuniform float horseSeed;')
      .replace('#include <map_fragment>',`
        vec2 waterUv=vMapUv;
        waterUv.x+=sin(vHorsePosition.y*.075+horseFlowTime*.42+waterUv.y*9.0)*.023;
        waterUv.y+=cos(vHorsePosition.x*.07-horseFlowTime*.31+waterUv.x*7.0)*.019;
        vec4 watercolor=texture2D(map,waterUv);
        float drift=horseFlowTime*.18;
        vec2 paintPos=vec2(vHorsePosition.z*.027+vHorsePosition.x*.018,vHorsePosition.y*.026)+horseSeed*.23;
        float currentA=sin(paintPos.x*3.5+paintPos.y*1.2+sin(paintPos.y*2.1+drift)*1.3+drift);
        float currentB=sin(paintPos.y*3.7-paintPos.x*2.4+cos(paintPos.x*2.6-drift)*1.2-drift*.75);
        float currentC=sin((paintPos.x+paintPos.y)*2.8+drift*.6);
        float washA=smoothstep(-.28,.42,currentA);
        float washB=smoothstep(-.18,.5,currentB);
        float washC=smoothstep(.1,.76,currentC);
        if(horseRule>.5&&horseRule<1.5){
          vec2 tile=fract(paintPos*1.35+vec2(drift*.07,-drift*.05));
          washA=mix(washA,smoothstep(.32,.52,tile.x+tile.y*.22),.62);
          washB=mix(washB,smoothstep(.38,.6,tile.y),.56);
        }else if(horseRule>1.5&&horseRule<2.5){
          vec2 dots=fract(paintPos*3.1);
          float stipple=1.0-smoothstep(.14,.34,length(dots-.5));
          washA=mix(washA,stipple,.72);
          washB=mix(washB,1.0-stipple,.3);
        }else if(horseRule>2.5&&horseRule<3.5){
          float stripe=sin((paintPos.x+paintPos.y)*11.0+drift);
          washA=mix(washA,smoothstep(-.05,.1,stripe),.8);
          washB=mix(washB,1.0-washA,.48);
        }else if(horseRule>3.5){
          float curl=sin(length(paintPos-vec2(2.2,1.4))*7.0+atan(paintPos.y,paintPos.x)*3.0-drift);
          washA=mix(washA,smoothstep(-.1,.58,curl),.62);
        }
        float areaA=smoothstep(.35,.68,washA);
        float areaB=(1.0-areaA)*smoothstep(.4,.72,washB);
        float areaC=(1.0-areaA-areaB)*smoothstep(.58,.86,washC);
        vec3 pigment=horsePalette[0];
        pigment=mix(pigment,horsePalette[1],areaA*.88);
        pigment=mix(pigment,horsePalette[2],areaB*.86);
        pigment=mix(pigment,horsePalette[3],areaC*.46);
        diffuseColor.rgb=mix(pigment,watercolor.rgb,clamp(watercolor.a*1.15,0.0,.85));
        diffuseColor.a*=.88+watercolor.a*.08;
      `);
  };
  material.customProgramCacheKey=()=> 'watercolor-horse-movement-v9';
  model.traverse(mesh=>{if(mesh.isSkinnedMesh)mesh.material=material});
  return {artTexture,flowTime};
}
async function loadIndividualHorses(){
  const gltf=await loader.loadAsync('assets/models/horses/horse-running.glb');
  const source=gltf.scene.children.find(child=>{
    let hasHorseSkin=false;
    child.traverse(object=>{if(object.isSkinnedMesh)hasHorseSkin=true});
    return hasHorseSkin;
  });
  if(!source||!gltf.animations[0])throw new Error('The supplied running horse or its animation is missing.');
  const runClip=THREE.AnimationUtils.subclip(gltf.animations[0],'Gallop',0,48,24);
  const idleClip=THREE.AnimationUtils.subclip(gltf.animations[0],'Standing',720,722,24);
  for(let index=0;index<32;index++){
    const actor=new THREE.Group();
    const model=cloneSkeleton(source);
    const {artTexture,flowTime}=styleHorse(model,index);
    const mixer=new THREE.AnimationMixer(model);
    const runAction=mixer.clipAction(runClip).setLoop(THREE.LoopRepeat,Infinity).play();
    const idleAction=mixer.clipAction(idleClip).setLoop(THREE.LoopRepeat,Infinity).play();
    idleAction.timeScale=0;
    idleAction.setEffectiveWeight(0);
    mixer.setTime(.5);
    model.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(model,true);
    const size=box.getSize(new THREE.Vector3());
    const center=box.getCenter(new THREE.Vector3());
    const head=model.getObjectByName('Head_010')||model.getObjectByName('BN_Head_00_016');
    const tail=model.getObjectByName('Tail_043')||model.getObjectByName('BN_Tail_00_061');
    const forward=head&&tail?head.getWorldPosition(new THREE.Vector3()).sub(tail.getWorldPosition(new THREE.Vector3())):new THREE.Vector3(0,0,1);
    forward.y=0;
    actor.userData.forwardAngle=forward.lengthSq()>.001?Math.atan2(forward.x,forward.z):0;
    actor.userData.noseReach=Math.max(size.x,size.z)*.5*HORSE_WORLD_HEIGHT/size.y;
    actor.userData.headReach=head?head.getWorldPosition(new THREE.Vector3()).sub(center).length()*HORSE_WORLD_HEIGHT/size.y:0;
    actor.userData.height=size.y;
    actor.userData.gaitMultiplier=runClip.duration/HORSE_STRIDE;
    actor.userData.model=model;
    actor.userData.headAnchor=model.getObjectByName('Left_Nose_021')||model.getObjectByName('Right_Nose_022')||head;
    actor.userData.artTexture=artTexture;
    actor.userData.flowTime=flowTime;
    actor.userData.sceneIndex=index;
    actor.userData.baseDisplayScale=HORSE_WORLD_HEIGHT/size.y;
    actor.scale.setScalar(actor.userData.baseDisplayScale);
    actor.add(model);
    actor.updateMatrixWorld(true);
    const groundedBox=new THREE.Box3().setFromObject(actor,true);
    const groundedCenter=groundedBox.getCenter(new THREE.Vector3());
    model.position.x-=groundedCenter.x/actor.scale.x;
    model.position.y-=groundedBox.min.y/actor.scale.y;
    model.position.z-=groundedCenter.z/actor.scale.z;
    actor.visible=false;
    scene.add(actor);
    actorsByScene[index]=actor;
    mixer.setTime(index*.11);
    actor.userData.mixer=mixer;
    actor.userData.runAction=runAction;
    actor.userData.idleAction=idleAction;
    actor.userData.gaitWeight=1;
    contextMixers.push(mixer);
  }
  window.horseLoadStatus={loaded:true,uniqueModels:1,instances:32,animations:contextMixers.length,runCycle:runClip.duration};
  updateContextHorses();
  nextAutoAt=performance.now()+3500;
  if(selected!==null)openScene(selected);
}
loadIndividualHorses().catch(error=>{window.horseLoadStatus={loaded:false,error:String(error)};console.error('Horse models failed',error)});
const textureLoader=new THREE.TextureLoader();
let loaded=0;
const loadStatus={succeeded:[],failed:[],highResolution:[],textureFailed:[]};
window.sceneLoadStatus=loadStatus;
window.sceneView={mode:'overview'};
function render(){
  // Keep the field in front of the dense fog as the camera pulls back.
  const distance=camera.position.distanceTo(controls.target);
  floorHazeOffset.value=Math.max(0,distance-95);
  scene.fog.near=Math.max(80,distance+12);
  scene.fog.far=scene.fog.near+190;
  renderer.render(scene,camera);
}
function markerColor(palette){
  return palette.find(color=>{
    const channels=color.match(/[a-f\d]{2}/gi)?.map(value=>parseInt(value,16))||[];
    return channels.length===3&&Math.max(...channels)-Math.min(...channels)>80;
  })||palette[0];
}
function updateOverviewMarker(index){
  const root=roots[index];if(!root)return;
  if(root.userData.collisionMarker){
    const old=root.userData.collisionMarker;
    old.parent.remove(old);old.geometry.dispose();old.material.dispose();
    root.userData.collisionMarker=null;
  }
  const history=histories[index+1]||[];
  const button=ui.indexGrid.children[index];
  if(button)button.dataset.evolved=String(history.length>0);
  if(!history.length)return;
  const outline=root.userData.outline,attribute=outline.geometry.getAttribute('position');
  const points=[];
  for(let step=10;step<=Math.min(33,18+history.length*3);step++){
    points.push(new THREE.Vector3().fromBufferAttribute(attribute,step).add(new THREE.Vector3(0,.012,0)));
  }
  const source=movements[history.at(-1).b-1];
  const marker=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({
    color:markerColor(source.basePalette),transparent:true,opacity:.48,depthTest:false,depthWrite:false
  }));
  marker.renderOrder=3;
  outline.parent.add(marker);
  root.userData.collisionMarker=marker;
}
function addScene(index){
  loader.load(`assets/models/repaired/scene-${String(index+1).padStart(2,'0')}.glb`,gltf=>{
    const model=gltf.scene;
    const [, ,weight,rotation]=layout[index];
    const {size,materials,anchor,outline}=composeScene(model,index,sceneSpaces[index],rotation);
    const pivot=new THREE.Group();
    pivot.rotation.y=rotation;
    const scale=(3.15*weight)/Math.max(size.x,size.z);
    pivot.userData.baseScale=new THREE.Vector3(scale,scale,scale);
    placeScene(pivot,index);
    roots[index]=pivot;
    pivot.userData.sceneIndex=index;
    pivot.userData.anchor=anchor;pivot.userData.outline=outline;
    pivot.userData.dimensions=size;
    pivot.userData.surfaceMaterials=materials.map(material=>({
      material,emissive:material.emissive?.clone(),intensity:material.emissiveIntensity
    }));
    pivot.userData.hoverAmount=0;
    pivot.userData.hoverTarget=0;
    pivot.userData.quietAmount=0;
    pivot.userData.quietTarget=0;
    pivot.add(model);scene.add(pivot);
    if(selected!==null)updateSceneHierarchy();
    updateOverviewMarker(index);
    const finish=()=>{
      loadStatus.succeeded.push(index+1);
      loaded++;progress.style.transform=`scaleX(${loaded/32})`;
      if(loaded===32){entryEnter.disabled=false;entrySkip.disabled=false;entryReady.textContent='The field is ready';entryLoadNote.textContent=loadStatus.failed.length?'The field is ready with some unavailable specimens.':'The field is ready to enter.';}
      if(loadStatus.succeeded.length===32)setTimeout(()=>loading.classList.add('is-done'),350);
      render();
    };
    textureLoader.load(`assets/textures/scene-${String(index+1).padStart(2,'0')}.jpg`,texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.flipY=false;
      texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      for(const material of materials){
        const oldMap=material.map;
        // Preserve the GLB sampler and UV transform when upgrading its image.
        if(oldMap){
          oldMap.source=texture.source;
          oldMap.anisotropy=texture.anisotropy;
          oldMap.needsUpdate=true;
        }else{
          material.map=texture;
        }
        material.needsUpdate=true;
      }
      loadStatus.highResolution.push(index+1);
      finish();
    },undefined,error=>{loadStatus.textureFailed.push(index+1);console.warn(`High-resolution texture ${index+1} unavailable`,error);finish()});
  },undefined,error=>{loadStatus.failed.push({scene:index+1,message:String(error)});console.error(`Scene ${index+1} failed`,error);loaded++;progress.style.transform=`scaleX(${loaded/32})`;if(loaded===32){entryEnter.disabled=false;entrySkip.disabled=false;entryReady.textContent='The field is ready';entryLoadNote.textContent='The field is ready with some unavailable specimens.';}});
}
for(let i=0;i<32;i++)addScene(i);

let lastPortrait;
function disposeModel(root){
  scene.remove(root);
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(o=>{if(o.isMesh||o.isLine){geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material])){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value)}}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}
function loadDetail(index){
  const request=++detailRequest;
  detailStatus.hidden=false;detailStatus.textContent='Loading the full-resolution specimen…';
  loader.load(`assets/models/originals/scene-${String(index+1).padStart(2,'0')}.glb`,gltf=>{
    if(request!==detailRequest||selected!==index){disposeModel(gltf.scene);return}
    const model=gltf.scene;
    const {size,anchor,outline}=composeScene(model,index,sceneSpaces[index],layout[index][3]);
    clearSceneHover(true);
    detailRoot=new THREE.Group();detailRoot.add(model);
    detailRoot.rotation.y=layout[index][3];
    const scale=3.15*layout[index][2]/Math.max(size.x,size.z);
    detailRoot.userData.baseScale=new THREE.Vector3(scale,scale,scale);
    placeScene(detailRoot,index);
    detailRoot.userData.anchor=anchor;detailRoot.userData.outline=outline;outline.visible=true;
    detailRoot.userData.dimensions=size;
    detailRoot.userData.sceneIndex=index;
    detailRoot.userData.hoverAmount=0;
    detailRoot.userData.hoverTarget=0;
    detailRoot.userData.quietAmount=0;
    detailRoot.userData.quietTarget=0;
    detailRoot.userData.surfaceMaterials=[];
    scene.add(detailRoot);roots[index].visible=false;
    updateSceneHierarchy();
    renderer.shadowMap.needsUpdate=true;
    detailStatus.hidden=true;
    window.sceneView={mode:'detail',index:index+1,quality:'original'};
    refreshMouseHover();
    render();
  },undefined,error=>{
    if(request!==detailRequest)return;
    detailStatus.textContent='The full-resolution specimen could not be loaded.';
    console.error('Original scene failed',error);
  });
}
function updateContextHorses(){
  if(actorsByScene.some(actor=>!actor))return;
  horse=actorsByScene[selected??0];
  horseModel=horse.userData.model;
  contextHorses.length=0;
  for(let index=0;index<32;index++){
    const actor=actorsByScene[index];
    actor.visible=true;
    if(actor!==horse)contextHorses.push(actor);
  }
  if(horseRoutesPortrait!==isPortrait()||horseRoutes.some(route=>!route))rebuildHorseRoutes();
  updateHorseMotion(0);
}
function sceneGroundPoint(index){
  const [x,z]=scenePosition(index);
  return new THREE.Vector3(x,-.105,z);
}
function sceneRadius(index){return 3.15*layout[index][2]*ARCHITECTURE_SCALE*(isPortrait()?.82:1)*.5+.3}
function distanceToSegment(point,start,end){
  const dx=end.x-start.x,dz=end.z-start.z;
  const t=THREE.MathUtils.clamp(((point.x-start.x)*dx+(point.z-start.z)*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(point.x-start.x-dx*t,point.z-start.z-dz*t);
}
function platformClearance(point){
  let clearance=Infinity;
  for(let index=0;index<32;index++)clearance=Math.min(clearance,point.distanceTo(sceneGroundPoint(index))-sceneRadius(index));
  return clearance;
}
function safeOffspringPoint(point){
  const origin=point.clone().setY(0),margin=.78;
  if(platformClearance(origin)>=margin)return origin;
  const nearby=Array.from({length:32},(_,index)=>({index,center:sceneGroundPoint(index)}))
    .sort((a,b)=>origin.distanceToSquared(a.center)-origin.distanceToSquared(b.center));
  let best=null;
  for(const {index,center} of nearby.slice(0,8)){
    const radius=sceneRadius(index)+margin+.08;
    const angle=Math.atan2(origin.z-center.z,origin.x-center.x);
    for(let step=0;step<48;step++){
      const offset=step===0?0:(step%2?-1:1)*Math.ceil(step/2)*Math.PI/24;
      const candidate=center.clone().add(new THREE.Vector3(Math.cos(angle+offset)*radius,0,Math.sin(angle+offset)*radius));
      if(platformClearance(candidate)<margin)continue;
      const distance=origin.distanceToSquared(candidate);
      if(!best||distance<best.distance)best={point:candidate,distance};
    }
  }
  return best?.point||origin;
}
const resourceSites=[2,11,24,31].map((anchor,index)=>{
  const group=new THREE.Group();
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.42,.026,6,28),new THREE.MeshBasicMaterial({color:0x9fc6bd,transparent:true,opacity:.68,depthWrite:false}));
  ring.rotation.x=Math.PI/2;group.add(ring);
  const pool=new THREE.Mesh(new THREE.CircleGeometry(.27,24),new THREE.MeshBasicMaterial({color:0xc4e2da,transparent:true,opacity:.43,depthWrite:false,side:THREE.DoubleSide}));
  pool.rotation.x=-Math.PI/2;group.add(pool);
  scene.add(group);
  return {anchor,index,point:new THREE.Vector3(),group,label:`Water bloom ${index+1}`};
});
function repositionResourceSites(){
  for(const site of resourceSites){
    const center=sceneGroundPoint(site.anchor);
    let best=null;
    for(let step=0;step<32;step++){
      const angle=site.index*1.57+step*2.39996;
      const radius=sceneRadius(site.anchor)+1.6+Math.floor(step/8)*.55;
      const point=center.clone().add(new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius));
      const score=platformClearance(point)-step*.025;
      if(!best||score>best.score)best={point,score};
      if(score>.85)break;
    }
    site.point.copy(best.point);
    site.group.position.copy(site.point).setY(-.08);
  }
}
repositionResourceSites();
function parkedPosition(data){
  const center=sceneGroundPoint(data.subject);
  return center.add(new THREE.Vector3(data.offset[0],0,data.offset[1]));
}
function collisionSite(a,b,first,second,origin='visitor'){
  const center=origin==='field'?first.position.clone().add(second.position).multiplyScalar(.5):sceneGroundPoint(a);
  const axis=second.position.clone().sub(first.position).setY(0).normalize();
  if(axis.lengthSq()<.01)axis.set(1,0,0);
  const reachA=first.userData.noseReach+.1,reachB=second.userData.noseReach+.1;
  const occupied=actorsByScene.filter((actor,index)=>actor&&index!==a&&index!==b).map(actor=>actor.position);
  let best=null;
  for(let ring=0;ring<8;ring++)for(let step=0;step<24;step++){
    const angle=(step+(ring%2)*.5)*Math.PI/12;
    const radius=origin==='field'?ring*.48:sceneRadius(a)+1.75+ring*.8;
    const point=center.clone().add(new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius));
    const contactA=point.clone().addScaledVector(axis,-reachA);
    const contactB=point.clone().addScaledVector(axis,reachB);
    if(platformClearance(contactA)<.65||platformClearance(contactB)<.65)continue;
    if(occupied.some(position=>position.distanceTo(contactA)<1.15||position.distanceTo(contactB)<1.15))continue;
    const score=ring*(origin==='field'?.7:2)+first.position.distanceTo(contactA)*.13+second.position.distanceTo(contactB)*.06;
    if(!best||score<best.score)best={point,contactA,contactB,axis,score};
  }
  if(!best)throw new Error('No free collision site near the selected specimen');
  return best;
}
function routeAroundPlatforms(start,end,a,b){
  const margin=.5,cell=.52;
  const obstacles=Array.from({length:32},(_,index)=>({point:sceneGroundPoint(index),radius:sceneRadius(index)+margin}));
  for(let index=0;index<32;index++)if(index!==a&&index!==b&&actorsByScene[index])obstacles.push({point:actorsByScene[index].position.clone(),radius:.68});
  let routeStart=start.clone();
  for(let attempts=0;attempts<3;attempts++){
    const containing=obstacles.find(obstacle=>routeStart.distanceTo(obstacle.point)<obstacle.radius+.04);
    if(!containing)break;
    const away=routeStart.clone().sub(containing.point).setY(0).normalize();
    if(away.lengthSq()<.01)away.set(1,0,0);
    routeStart=containing.point.clone().addScaledVector(away,containing.radius+.08);
  }
  const clear=point=>obstacles.every(obstacle=>point.distanceTo(obstacle.point)>obstacle.radius);
  const lineClear=(from,to)=>obstacles.every(obstacle=>distanceToSegment(obstacle.point,from,to)>obstacle.radius);
  const prefix=routeStart.distanceTo(start)>.001?[start.clone()]:[];
  if(lineClear(routeStart,end))return [...prefix,routeStart,end.clone()];
  const minX=Math.min(routeStart.x,end.x,...obstacles.map(item=>item.point.x-item.radius))-2;
  const maxX=Math.max(routeStart.x,end.x,...obstacles.map(item=>item.point.x+item.radius))+2;
  const minZ=Math.min(routeStart.z,end.z,...obstacles.map(item=>item.point.z-item.radius))-2;
  const maxZ=Math.max(routeStart.z,end.z,...obstacles.map(item=>item.point.z+item.radius))+2;
  const width=Math.ceil((maxX-minX)/cell)+1,height=Math.ceil((maxZ-minZ)/cell)+1;
  const pointAt=id=>new THREE.Vector3(minX+(id%width)*cell,start.y,minZ+Math.floor(id/width)*cell);
  const toId=point=>Math.round((point.z-minZ)/cell)*width+Math.round((point.x-minX)/cell);
  const source=toId(routeStart),target=toId(end),cost=new Float32Array(width*height).fill(Infinity);
  const previous=new Int32Array(width*height).fill(-1),open=[];
  function push(id,priority){let at=open.length;open.push({id,priority});while(at>0){const parent=(at-1)>>1;if(open[parent].priority<=priority)break;open[at]=open[parent];at=parent}open[at]={id,priority}}
  function pop(){const result=open[0],last=open.pop();if(open.length){let at=0;while(true){const left=at*2+1;if(left>=open.length)break;const right=left+1,child=right<open.length&&open[right].priority<open[left].priority?right:left;if(open[child].priority>=last.priority)break;open[at]=open[child];at=child}open[at]=last}return result}
  cost[source]=0;push(source,routeStart.distanceTo(end));
  while(open.length){
    const current=pop().id;if(current===target)break;
    const x=current%width,z=Math.floor(current/width),from=current===source?routeStart:pointAt(current);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
      const nx=x+dx,nz=z+dz;if(nx<0||nx>=width||nz<0||nz>=height)continue;
      const next=nz*width+nx,to=next===target?end:pointAt(next);
      if(next!==target&&next!==source&&!clear(to))continue;
      if(!lineClear(from,to))continue;
      const candidate=cost[current]+Math.hypot(dx,dz);
      if(candidate>=cost[next])continue;
      cost[next]=candidate;previous[next]=current;push(next,candidate+to.distanceTo(end)/cell);
    }
  }
  if(previous[target]<0)throw new Error('No collision route around the specimen platforms');
  const raw=[end.clone()];for(let at=target;at!==source;at=previous[at])raw.push(pointAt(previous[at]));raw[raw.length-1]=routeStart.clone();raw.reverse();
  const path=[raw[0]];
  for(let index=0;index<raw.length-1;){let next=raw.length-1;while(next>index+1&&!lineClear(raw[index],raw[next]))next--;path.push(raw[next]);index=next}
  path[path.length-1]=end.clone();
  return [...prefix,...path];
}
function pathLength(path){let length=0;for(let index=1;index<path.length;index++)length+=path[index-1].distanceTo(path[index]);return length}
function pathSample(path,fraction){
  let remaining=pathLength(path)*fraction;
  for(let index=1;index<path.length;index++){
    const length=path[index-1].distanceTo(path[index]);
    if(remaining<=length||index===path.length-1)return {point:path[index-1].clone().lerp(path[index],THREE.MathUtils.clamp(remaining/(length||1),0,1)),heading:path[index].clone().sub(path[index-1]).normalize()};
    remaining-=length;
  }
  return {point:path.at(-1).clone(),heading:new THREE.Vector3(0,0,1)};
}
function horseRoamBounds(){
  const points=Array.from({length:32},(_,index)=>sceneGroundPoint(index));
  return {
    minX:Math.min(...points.map(point=>point.x))-4,maxX:Math.max(...points.map(point=>point.x))+4,
    minZ:Math.min(...points.map(point=>point.z))-4,maxZ:Math.max(...points.map(point=>point.z))+4
  };
}
function roamLineClear(from,to,margin=.65){
  for(let index=0;index<32;index++)if(distanceToSegment(sceneGroundPoint(index),from,to)<sceneRadius(index)+margin)return false;
  return true;
}
function horseSpawnPoint(index){
  const center=sceneGroundPoint(index);
  let best=null;
  for(let step=0;step<96;step++){
    const angle=(index*2.39996+step*2.39996)%(Math.PI*2);
    const radius=sceneRadius(index)+1.25+Math.floor(step/32)*.7;
    const point=center.clone().add(new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius));
    const clearance=platformClearance(point);
    const neighbors=horseRoutes.filter(Boolean).map(route=>route.from.distanceTo(point));
    const nearest=neighbors.length?Math.min(...neighbors):Infinity;
    const score=clearance+Math.min(nearest,2)*.5-step*.01;
    if(clearance>.8&&nearest>1.25)return point;
    if(!best||score>best.score)best={point,score};
  }
  return best.point;
}
function intentPoint(index){
  const intent=horseVitals[index].intent;
  if(!intent)return null;
  if(intent.kind==='resource')return resourceSites[intent.site]?.point||null;
  if(intent.kind==='aid'||intent.kind==='assist')return actorsByScene[intent.partner]?.position||null;
  return intent.point||null;
}
function planRoamRoute(index,from,previousHeading=null){
  const bounds=horseRoamBounds();
  const goal=intentPoint(index);
  let best=null;
  for(let attempt=0;attempt<150;attempt++){
    const towardGoal=goal?.clone().sub(from);
    const baseAngle=goal&&attempt<105?Math.atan2(towardGoal.z,towardGoal.x):previousHeading?Math.atan2(previousHeading.z,previousHeading.x):index*2.39996;
    const angle=baseAngle+(Math.random()-.5)*(goal&&attempt<105?2.2:attempt<90?2.8:Math.PI*2);
    const distance=goal?Math.min(24,Math.max(2.4,from.distanceTo(goal)*(.65+Math.random()*.48))):7+Math.random()*17;
    const to=from.clone().add(new THREE.Vector3(Math.cos(angle)*distance,0,Math.sin(angle)*distance));
    if(to.x<bounds.minX||to.x>bounds.maxX||to.z<bounds.minZ||to.z>bounds.maxZ)continue;
    if(platformClearance(to)<.9||!roamLineClear(from,to))continue;
    const heading=to.clone().sub(from).normalize();
    const score=distance+Math.random()*4-(previousHeading?Math.max(0,-heading.dot(previousHeading))*7:0)+(goal?(from.distanceTo(goal)-to.distanceTo(goal))*7:0);
    if(!best||score>best.score)best={from:from.clone(),to,heading,progress:0,speed:HORSE_RUN_SPEED*(.85+(index%7)*.045),score};
    if(best&&attempt>32&&(!goal||best.from.distanceTo(goal)-best.to.distanceTo(goal)>1.5))break;
  }
  if(best)return best;
  for(let step=1;step<=32;step++){
    const angle=index*2.39996+Math.random()*Math.PI*2+step*.31;
    const heading=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
    const to=from.clone().addScaledVector(heading,1.2+step*.12);
    if(platformClearance(to)>.55&&roamLineClear(from,to,.4))return {from:from.clone(),to,heading,progress:0,speed:HORSE_RUN_SPEED};
  }
  return {from:from.clone(),to:from.clone(),heading:previousHeading?.clone()||new THREE.Vector3(0,0,1),progress:0,speed:0};
}
function planOffspringRoute(from,previousHeading,target=null){
  if(platformClearance(from)<.55){
    const to=safeOffspringPoint(from);
    if(from.distanceToSquared(to)>.0001)return {from:from.clone(),to,heading:to.clone().sub(from).normalize(),progress:0,speed:.52};
  }
  const bounds=horseRoamBounds();
  if(target&&from.distanceTo(target)>.25&&from.distanceTo(target)<20&&platformClearance(target)>.55&&roamLineClear(from,target,.36)){
    const to=target.clone();to.y=0;
    return {from:from.clone(),to,heading:to.clone().sub(from).normalize(),progress:0,speed:.57};
  }
  for(let attempt=0;attempt<48;attempt++){
    const base=Math.atan2(previousHeading.z,previousHeading.x);
    const angle=base+(Math.random()-.5)*(attempt<24?2.4:Math.PI*2);
    const distance=3+Math.random()*5;
    const to=from.clone().add(new THREE.Vector3(Math.cos(angle)*distance,0,Math.sin(angle)*distance));
    if(to.x<bounds.minX||to.x>bounds.maxX||to.z<bounds.minZ||to.z>bounds.maxZ)continue;
    if(platformClearance(to)<.8||!roamLineClear(from,to,.45))continue;
    return {from:from.clone(),to,heading:to.clone().sub(from).normalize(),progress:0,speed:.52};
  }
  for(let step=0;step<48;step++){
    const angle=step*2.39996+Math.atan2(previousHeading.z,previousHeading.x);
    const distance=.65+Math.floor(step/16)*.48;
    const to=from.clone().add(new THREE.Vector3(Math.cos(angle)*distance,0,Math.sin(angle)*distance));
    if(platformClearance(to)<.65||!roamLineClear(from,to,.3))continue;
    return {from:from.clone(),to,heading:to.clone().sub(from).normalize(),progress:0,speed:.52};
  }
  return {from:from.clone(),to:from.clone(),heading:previousHeading.clone(),progress:0,speed:0};
}
function rebuildHorseRoutes(){
  horseRoutes.fill(null);
  for(let index=0;index<32;index++)horseRoutes[index]=planRoamRoute(index,horseSpawnPoint(index));
  horseRoutesPortrait=isPortrait();
}
const flowerField=new THREE.Group();scene.add(flowerField);
let flowerGeometry=null,flowerMaterial=null;
const flowerColor=new THREE.Color();
const flowerIvory=new THREE.Color(0xf5e7e6);
const flowerMatrix=new THREE.Matrix4(),flowerPosition=new THREE.Vector3(),flowerScale=new THREE.Vector3();
const flowerRotation=new THREE.Quaternion();
const flowerHsl={h:0,s:0,l:0};
const flowerPalettes=movements.map(movement=>{
  const colors=movement.basePalette.map(hex=>new THREE.Color(hex));
  const pigments=colors.filter(color=>{color.getHSL(flowerHsl);return flowerHsl.s>.18&&flowerHsl.l>.12&&flowerHsl.l<.84});
  return pigments.length?pigments:colors;
});
let flowerCount=0;
let flowerMesh=null;
let flowerUpdateQueued=false;
function flowerSeed(a,b,sequence,salt){
  const value=Math.sin((a+1)*127.1+(b+1)*311.7+(sequence+1)*74.7+salt*28.3)*43758.5453;
  return value-Math.floor(value);
}
loader.load('assets/models/flowers/flower.glb',gltf=>{
  const parts=[];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(object=>{
    if(!object.isMesh)return;
    const part=object.geometry.clone();
    part.applyMatrix4(object.matrixWorld);
    parts.push(part);
    flowerMaterial??=object.material.clone();
  });
  flowerGeometry=mergeGeometries(parts);
  parts.forEach(part=>part.dispose());
  if(!flowerGeometry||!flowerMaterial)throw new Error('The flower model has no usable petals.');
  flowerGeometry.computeBoundingBox();
  const bounds=flowerGeometry.boundingBox;
  const center=bounds.getCenter(new THREE.Vector3());
  const diameter=Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
  flowerGeometry.translate(-center.x,-bounds.min.y,-center.z);
  flowerGeometry.scale(1/diameter,1/diameter,1/diameter);
  flowerGeometry.computeBoundingSphere();
  flowerMaterial.color.set(0xffffff);
  flowerMaterial.metalness=0;
  flowerMaterial.roughness=.95;
  flowerMaterial.side=THREE.DoubleSide;
  flowerMaterial.transparent=true;
  flowerMaterial.opacity=.94;
  flowerMaterial.depthWrite=false;
  flowerMaterial.alphaTest=.035;
  flowerMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      float petalTone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      diffuseColor.rgb=vec3(.34+.87*petalTone);
      #include <color_fragment>
    `);
  };
  flowerMaterial.customProgramCacheKey=()=> 'collision-flower-pigment-v1';
  window.flowerLoadStatus={loaded:true,petals:parts.length};
  rebuildFlowers();
},undefined,error=>{window.flowerLoadStatus={loaded:false,error:String(error)};console.error('Flower model failed',error)});
function collisionGroundPoint(a,b,sequence=0){
  const first=sceneGroundPoint(a),second=sceneGroundPoint(b);
  const axis=second.clone().sub(first).normalize();
  const side=new THREE.Vector3(-axis.z,0,axis.x);
  return first.lerp(second,.5).addScaledVector(side,Math.sin(sequence*2.4)*.24).addScaledVector(axis,Math.cos(sequence*1.9)*.14);
}
const isGroundPoint=point=>Array.isArray(point)&&point.length===2&&point.every(Number.isFinite);
function collisionFlowerOrigin(entry,a,b,sequence){
  let contact;
  if(isGroundPoint(entry.pointOffset)){
    const {x,z}=sceneGroundPoint(a);
    contact=[x+entry.pointOffset[0],z+entry.pointOffset[1]];
  }else if(isGroundPoint(entry.point)){
    contact=entry.point;
  }
  const estimate=contact?null:collisionGroundPoint(a,b,sequence);
  return {origin:contact??[estimate.x,estimate.z],hasContact:Boolean(contact)};
}
function rebuildFlowers(){
  if(!flowerGeometry)return;
  const entries=[];
  for(let a=0;a<movements.length;a++){
    historyFor(a).forEach((entry,sequence)=>entries.push({entry,a,b:entry.b-1,sequence,imprint:entry.imprint}));
  }
  offspringContacts.forEach((entry,sequence)=>{
    const a=movements[entry.subject]?entry.subject:movements[entry.a]?entry.a:0;
    const b=movements[entry.source]?entry.source:movements[entry.b]?entry.b:a;
    entries.push({entry,a,b,sequence,imprint:.75});
  });
  entries.sort((left,right)=>(Number(left.entry.time)||0)-(Number(right.entry.time)||0));
  const platforms=movements.map((_,index)=>{
    const {x,z}=sceneGroundPoint(index);
    return {x,z,radius:sceneRadius(index)+.18};
  });
  const flowers=layoutFlowerClusters(entries.map(item=>({
    ...item,...collisionFlowerOrigin(item.entry,item.a,item.b,item.sequence),
    pair:[item.a,item.b].sort((a,b)=>a-b).join('-'),
    seed:flowerSeed(item.a,item.b,item.sequence,7)
  })),platforms,horseRoamBounds());
  flowerCount=flowers.length;
  if(!flowerCount){
    if(flowerMesh)flowerMesh.count=0;
    return;
  }
  if(!flowerMesh||flowerMesh.instanceMatrix.count<flowerCount){
    if(flowerMesh){flowerField.remove(flowerMesh);flowerMesh.dispose()}
    const capacity=Math.max(32,2**Math.ceil(Math.log2(flowerCount)));
    flowerMesh=new THREE.InstancedMesh(flowerGeometry,flowerMaterial,capacity);
    flowerMesh.frustumCulled=false;
    flowerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    flowerField.add(flowerMesh);
  }
  flowers.forEach(({a,b,sequence:collisionSequence,imprint,point,petalIndex},flowerIndex)=>{
    const sequence=collisionSequence+petalIndex*.37;
    const [x,z]=point;
    const foreground=flowerIndex>=flowerCount-4;
    const colorPick=flowerSeed(a,b,sequence,1),colorMix=flowerSeed(a,b,sequence,2);
    const source=flowerPalettes[b],subject=flowerPalettes[a];
    flowerColor.copy(source[Math.floor(colorPick*source.length)]).lerp(subject[Math.floor(colorMix*subject.length)],.18+colorMix*.48);
    flowerColor.lerp(flowerIvory,foreground?.2:.36);
    if(!foreground)flowerColor.lerp(floorMaterial.color,.28);
    const size=THREE.MathUtils.clamp((foreground?.56:.38)*(.82+flowerSeed(a,b,sequence,3)*.38)*Math.sqrt(THREE.MathUtils.clamp(Number(imprint)||1,.58,1.32)),.24,.78);
    flowerPosition.set(x,-.09,z);
    flowerRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,flowerSeed(a,b,sequence,4)*Math.PI*2);
    flowerScale.set(size*(.9+flowerSeed(a,b,sequence,5)*.17),size,size*(.9+flowerSeed(a,b,sequence,6)*.17));
    flowerMatrix.compose(flowerPosition,flowerRotation,flowerScale);
    flowerMesh.setMatrixAt(flowerIndex,flowerMatrix);
    flowerMesh.setColorAt(flowerIndex,flowerColor);
  });
  flowerMesh.count=flowerCount;
  flowerMesh.instanceMatrix.needsUpdate=true;flowerMesh.instanceColor.needsUpdate=true;
}
function scheduleFlowerUpdate(){
  if(flowerUpdateQueued)return;
  flowerUpdateQueued=true;
  requestAnimationFrame(()=>{
    flowerUpdateQueued=false;
    rebuildFlowers();
  });
}
rebuildFlowers();
const impactRing=new THREE.Mesh(new THREE.RingGeometry(.17,.185,32),new THREE.MeshBasicMaterial({color:0xc98991,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));
impactRing.rotation.x=-Math.PI/2;impactRing.visible=false;scene.add(impactRing);
const collisionPaths=new THREE.Group();scene.add(collisionPaths);
let sourceConnection=null;
let sourceConnectionStarted=0;
function clearSourceConnection(){
  if(!sourceConnection)return;
  scene.remove(sourceConnection);
  sourceConnection.geometry.dispose();sourceConnection.material.dispose();
  sourceConnection=null;
}
function showSourceConnection(a,b){
  clearSourceConnection();
  const start=sceneGroundPoint(a),end=sceneGroundPoint(b);
  const axis=end.clone().sub(start).normalize();
  const distance=start.distanceTo(end);
  const from=start.addScaledVector(axis,Math.min(sceneRadius(a),distance*.3));
  const to=end.addScaledVector(axis,-Math.min(sceneRadius(b),distance*.3));
  const middle=from.clone().lerp(to,.5);
  middle.x+=-axis.z*Math.min(.28,distance*.05);
  middle.z+=axis.x*Math.min(.28,distance*.05);
  const points=new THREE.QuadraticBezierCurve3(from,middle,to).getPoints(28);
  points.forEach(point=>point.y=-.06);
  sourceConnection=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:0x736977,transparent:true,opacity:.48,dashSize:.16,gapSize:.13,depthWrite:false}));
  sourceConnection.computeLineDistances();sourceConnection.renderOrder=2;
  scene.add(sourceConnection);
  sourceConnectionStarted=performance.now();
}
const shadowPixels=new Uint8Array(64*64*4);
for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const distance=Math.hypot((x-31.5)/31.5,(y-31.5)/31.5);
  const offset=(y*64+x)*4;
  shadowPixels[offset]=97;shadowPixels[offset+1]=81;shadowPixels[offset+2]=103;
  shadowPixels[offset+3]=Math.round(Math.max(0,1-distance)**2*175);
}
const horseShadowTexture=new THREE.DataTexture(shadowPixels,64,64,THREE.RGBAFormat);
horseShadowTexture.needsUpdate=true;
const horseShadows=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:horseShadowTexture,transparent:true,depthWrite:false,side:THREE.DoubleSide}),32);
horseShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
horseShadows.frustumCulled=false;horseShadows.visible=false;scene.add(horseShadows);
const shadowRotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
const shadowScale=new THREE.Vector3(1.08,.54,1);
function clearCollisionVisuals(run=collisionRun){
  if(run)for(const actor of [run.actorA,run.actorB])if(actor?.userData.mixer)actor.userData.mixer.timeScale=1;
  for(const line of collisionPaths.children){line.geometry.dispose();line.material.dispose()}
  collisionPaths.clear();impactRing.visible=false;
}
function frameCollisionPair(a,b){
  const first=sceneGroundPoint(a),second=sceneGroundPoint(b);
  const target=first.clone().add(second).multiplyScalar(.5);
  const separation=first.distanceTo(second);
  if(separation<6)return;
  const radius=Math.max(4.2,separation*.62+2.6);
  const distance=radius/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*(isPortrait()?1.45:1.9)/Math.min(camera.aspect,1);
  moveCamera(target,target.clone().add(new THREE.Vector3(14.2,20.5,25.8).normalize().multiplyScalar(Math.min(distance,80))));
}
function startHorseCollision(a,b,finish,origin='visitor'){
  const first=actorsByScene[a],second=actorsByScene[b];
  if(!first||!second){finish();return}
  clearSourceConnection();
  const {point,contactA,contactB,axis}=collisionSite(a,b,first,second,origin);
  const pathA=routeAroundPlatforms(first.position,contactA,a,b),pathB=routeAroundPlatforms(second.position,contactB,a,b);
  const approachDistance=Math.max(pathLength(pathA),pathLength(pathB));
  const turnDuration=reducedMotion.matches?0:.62,approachDuration=reducedMotion.matches?0:Math.max(1.5,approachDistance/1.65);
  const touchDuration=reducedMotion.matches?0:.62,settleDuration=reducedMotion.matches?0:.35;
  const duration=turnDuration+approachDuration+touchDuration+settleDuration;
  const heading=Math.atan2(axis.x,axis.z);
  const faceYawA=heading-first.userData.forwardAngle;
  const faceYawB=heading+Math.PI-second.userData.forwardAngle;
  clearCollisionVisuals();
  for(const points of [pathA,pathB]){
    const path=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(position=>position.clone().add(new THREE.Vector3(0,.035,0)))),new THREE.LineDashedMaterial({color:0x997b86,transparent:true,opacity:.48,dashSize:.18,gapSize:.13,depthWrite:false}));
    path.computeLineDistances();collisionPaths.add(path);
  }
  impactRing.position.copy(point).setY(-.055);
  impactRing.material.color.set(markerColor(movements[b].basePalette));
  if(origin==='visitor'&&observationIndex===null)frameCollisionPair(a,b);
  returningHorses.delete(a);returningHorses.delete(b);
  collisionRun={a,b,origin,tone:encounterTone,actorA:first,actorB:second,startA:first.position.clone(),startB:second.position.clone(),startYawA:first.rotation.y,startYawB:second.rotation.y,faceYawA,faceYawB,contactA,contactB,pathA,pathB,point,turnDuration,approachDuration,touchDuration,settleDuration,elapsed:0,duration,finish};
}
function updateCollisionVisuals(){
  if(!collisionRun)return;
  const run=collisionRun;
  const age=(run.elapsed-run.turnDuration-run.approachDuration)/.7;
  if(age>=0&&age<1){
    impactRing.visible=true;
    impactRing.scale.setScalar(1+age*1.5);
    impactRing.material.opacity=.28*tonePresets[run.tone].imprint*(1-age);
  }else impactRing.visible=false;
  if(run.elapsed>=run.duration){
    const finish=run.finish;
    for(const [index,position,yaw,path] of [[run.a,run.contactA,run.faceYawA,run.pathA],[run.b,run.contactB,run.faceYawB,run.pathB]]){
      const center=sceneGroundPoint(run.a);
      parkedHorses.set(index,{subject:run.a,offset:[position.x-center.x,position.z-center.z],yaw});
      returningHorses.set(index,{path:[...path].reverse(),elapsed:-1.25,duration:Math.max(2.2,pathLength(path)/1.5),startYaw:yaw});
    }
    collisionRun=null;
    clearCollisionVisuals(run);
    finish(run.point,run.tone,[run.pathA,run.pathB].map(path=>path.map(p=>[+p.x.toFixed(2),+p.z.toFixed(2)])));
  }
}
function blendHeading(from,to,amount){
  return from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*amount;
}
function updateHorseMotion(delta){
  if(!horse)return;
  for(let index=0;index<32;index++){
    const actor=actorsByScene[index];if(!actor)continue;
    const vital=horseVitals[index];
    if(vital.deathAt!==null){
      const fall=THREE.MathUtils.smoothstep((performance.now()-vital.deathAt)/2600,0,1);
      actor.rotation.z=-1.18*fall;
      actor.position.y=-.105-.08*fall;
      actor.userData.groundSpeed=0;
      actor.userData.runAction.setEffectiveWeight(0);
      actor.userData.idleAction.setEffectiveWeight(1);
      flowerMatrix.compose(new THREE.Vector3(actor.position.x,-.117,actor.position.z),shadowRotation,shadowScale);
      horseShadows.setMatrixAt(index,flowerMatrix);
      continue;
    }
    const returning=returningHorses.get(index);
    let route=horseRoutes[index];
    if(!returning&&!parkedHorses.has(index)&&!(collisionRun&&(index===collisionRun.a||index===collisionRun.b))&&vital.routeRefresh){
      route=planRoamRoute(index,actor.position,route.heading);
      horseRoutes[index]=route;
      vital.routeRefresh=false;
    }
    if(!reducedMotion.matches&&!vital.resting&&!vital.foraging&&!vital.aiding&&!returning&&!parkedHorses.has(index)&&!(collisionRun&&(index===collisionRun.a||index===collisionRun.b))){
      route.progress+=delta*route.speed/Math.max(.01,route.from.distanceTo(route.to));
      if(route.progress>=1){
        if(vital.intent?.kind==='guide'&&--vital.intent.segmentsLeft<=0){vital.intent=null;vital.task='Roaming'}
        route=planRoamRoute(index,route.to,route.heading);
        horseRoutes[index]=route;
      }
    }
    const position=route.from.clone().lerp(route.to,Math.min(1,route.progress));
    const forwardYaw=Math.atan2(route.heading.x,route.heading.z)-(actor.userData.forwardAngle||0);
    let yaw=delta>0?blendHeading(actor.rotation.y,forwardYaw,Math.min(1,delta*2.3)):forwardYaw;
    const routeYaw=yaw;
    if(parkedHorses.has(index)){
      const parked=parkedHorses.get(index);
      position.copy(parkedPosition(parked));yaw=parked.yaw;
    }
    if(returning&&!collisionRun){
      returning.elapsed+=delta;
      if(returning.elapsed>=returning.duration){
        returningHorses.delete(index);parkedHorses.delete(index);
        position.copy(returning.path.at(-1));yaw=routeYaw;
      }else if(returning.elapsed>0){
        const travel=THREE.MathUtils.smoothstep(returning.elapsed,0,returning.duration);
        const sample=pathSample(returning.path,travel);
        position.copy(sample.point);
        const walkingYaw=Math.atan2(sample.heading.x,sample.heading.z)-actor.userData.forwardAngle;
        yaw=blendHeading(returning.startYaw,walkingYaw,THREE.MathUtils.smoothstep(returning.elapsed,0,.4));
      }
    }
    if(collisionRun&&(index===collisionRun.a||index===collisionRun.b)){
      const run=collisionRun;
      const isA=index===run.a;
      const contact=isA?run.contactA:run.contactB;
      const startYaw=isA?run.startYawA:run.startYawB;
      const faceYaw=isA?run.faceYawA:run.faceYawB;
      const path=isA?run.pathA:run.pathB;
      const initial=pathSample(path,0).heading;
      const walkingYaw=Math.atan2(initial.x,initial.z)-actor.userData.forwardAngle;
      const turnEnd=run.turnDuration;
      const approachEnd=turnEnd+run.approachDuration;
      const touchEnd=approachEnd+run.touchDuration;
      const time=Math.min(run.elapsed,run.duration);
      if(time<turnEnd){
        position.copy(path[0]);
        yaw=blendHeading(startYaw,walkingYaw,THREE.MathUtils.smoothstep(time,0,turnEnd));
      }else if(time<approachEnd){
        const sample=pathSample(path,THREE.MathUtils.smoothstep(time,turnEnd,approachEnd));
        position.copy(sample.point);
        yaw=Math.atan2(sample.heading.x,sample.heading.z)-actor.userData.forwardAngle;
        yaw=blendHeading(yaw,faceYaw,THREE.MathUtils.smoothstep(time,approachEnd-.25,approachEnd));
      }else{
        position.copy(contact);yaw=faceYaw;
      }
    }
    const groundSpeed=delta>0?Math.hypot(position.x-actor.position.x,position.z-actor.position.z)/delta:0;
    actor.userData.groundSpeed=groundSpeed;
    const targetWeight=groundSpeed>.12?1:0;
    const gaitWeight=actor.userData.gaitWeight=delta>0?THREE.MathUtils.damp(actor.userData.gaitWeight,targetWeight,4,delta):targetWeight;
    actor.userData.runAction.setEffectiveWeight(gaitWeight);
    actor.userData.idleAction.setEffectiveWeight(1-gaitWeight);
    actor.userData.runAction.timeScale=groundSpeed>.12?Math.min(3.5,Math.max(.25,groundSpeed*actor.userData.gaitMultiplier)):.8;
    actor.userData.flowTime.value+=delta*.65;
    actor.position.copy(position);
    actor.rotation.y=yaw;
    flowerMatrix.compose(new THREE.Vector3(position.x,-.117,position.z),shadowRotation,shadowScale);
    horseShadows.setMatrixAt(index,flowerMatrix);
  }
  horseShadows.visible=true;
  horseShadows.instanceMatrix.needsUpdate=true;
}
function nearestResourceSite(position){
  return resourceSites.reduce((best,site,index)=>!best||site.point.distanceTo(position)<best.distance?{index,distance:site.point.distanceTo(position)}:best,null).index;
}
function updateHorseVitals(delta){
  for(let index=0;index<32;index++){
    const actor=actorsByScene[index],vital=horseVitals[index];if(!actor)continue;
    if(vital.deathAt!==null){
      if(!vital.dead&&performance.now()-vital.deathAt>=2600){
        vital.dead=true;vital.task='Deceased';
        if(observationIndex===index)exitObservation('death');
      }
      continue;
    }
    const speed=Math.min(4,actor.userData.groundSpeed||0);
    vital.resource=THREE.MathUtils.clamp(vital.resource-delta*(.065+speed*.025),0,100);
    vital.stamina=THREE.MathUtils.clamp(vital.stamina+delta*(vital.resting?.95:speed>.2?-.17*speed:.3),0,100);
    if(vital.resource<5)vital.health=THREE.MathUtils.clamp(vital.health-delta*.22,0,100);
    else if(vital.resource>60&&vital.stamina>55)vital.health=THREE.MathUtils.clamp(vital.health+delta*.015,0,100);
    if(vital.stamina<14&&!vital.resting){vital.resting=true;vital.task='Resting'}
    if(vital.resting&&vital.stamina>52){vital.resting=false;vital.task=vital.intent?'Resuming task':'Roaming'}
    if(vital.health<=0&&!((collisionRun?.a===index)||(collisionRun?.b===index))){
      vital.health=0;vital.deathAt=performance.now();vital.intent=null;vital.task='Dying';vital.resting=true;vital.foraging=false;vital.aiding=false;
      returningHorses.delete(index);parkedHorses.delete(index);
      continue;
    }
    if(vital.resource<36&&!vital.intent){
      vital.intent={kind:'resource',site:nearestResourceSite(actor.position)};
      vital.task='Seeking water bloom';vital.routeRefresh=true;
    }
    const intent=vital.intent;
    if(!intent)continue;
    const goal=intentPoint(index);
    if(!goal)continue;
    const distance=actor.position.distanceTo(goal);
    if(intent.kind==='resource'&&distance<2.8){
      vital.foraging=true;
      vital.task='Foraging';
      vital.resource=THREE.MathUtils.clamp(vital.resource+delta*3.5,0,100);
      vital.stamina=THREE.MathUtils.clamp(vital.stamina+delta*.5,0,100);
      if(vital.resource>88){vital.intent=null;vital.task='Roaming';vital.foraging=false;vital.routeRefresh=true}
    }else if((intent.kind==='aid'||intent.kind==='assist')&&distance<2.7){
      const partner=horseVitals[intent.partner];
      if(partner&&!partner.dead){
        vital.aiding=true;partner.aiding=true;
        const recipient=intent.kind==='aid'?vital:partner;
        if(intent.kind==='aid'){
          recipient.health=THREE.MathUtils.clamp(recipient.health+delta*3.2,0,100);
          recipient.resource=THREE.MathUtils.clamp(recipient.resource+delta*1.1,0,100);
        }
        vital.task=intent.kind==='aid'?'Receiving aid':'Giving aid';
        if(recipient.health>=Math.min(100,intent.initialHealth+15)){
          vital.intent=null;vital.task='Roaming';vital.aiding=false;vital.routeRefresh=true;
          if(partner.intent?.partner===index){partner.intent=null;partner.task='Roaming';partner.aiding=false;partner.routeRefresh=true}
        }
      }
    }else if(intent.kind==='aid'||intent.kind==='assist')vital.aiding=false;
  }
}
function moveCamera(target,position,duration=680){
  if(reducedMotion.matches){
    cameraTransition=null;controls.target.copy(target);camera.position.copy(position);controls.update();return;
  }
  cameraTransition={fromTarget:controls.target.clone(),fromPosition:camera.position.clone(),target,position,start:performance.now(),duration};
}
function horseCameraTarget(index){
  const target=(actorsByScene[index]?.position||sceneGroundPoint(index)).clone().add(new THREE.Vector3(0,.65,0));
  if(isPortrait())target.y-=.6;
  else target.add(new THREE.Vector3(25.8,0,-14.2).normalize().multiplyScalar(2.3));
  return target;
}
function renderObservationProfile(index) {
  const movement = movements[index];
  const copy = movementCopy(movement);
  const name = `${String(index + 1).padStart(2, '0')} · ${movement.englishName}`;
  observerUi.profileName.textContent = name;
  observerUi.profileMeta.textContent = `${englishPeriod(movement.period)} · ${copy.origin}`;
  observerUi.profileDescription.textContent = copy.description;
  observerUi.markerName.textContent = name;
  renderObservationHistory();
}

function renderObservationHistory() {
  if (observationIndex === null) return;
  const contacts = [];
  for (let a = 0; a < movements.length; a++) {
    for (const entry of historyFor(a)) {
      const b = entry.b - 1;
      if (a !== observationIndex && b !== observationIndex) continue;
      const result = artData.collisions[`${a + 1}-${b + 1}`];
      const partner = movements[a === observationIndex ? b : a];
      if (!result || !partner) continue;
      const date = entry.time ? new Date(entry.time) : null;
      contacts.push({ result, partner, date: Number.isFinite(date?.getTime()) ? date : null });
    }
  }
  contacts.sort((first, second) => (second.date?.getTime() ?? 0) - (first.date?.getTime() ?? 0));

  const content = document.createDocumentFragment();
  for (const { result, partner, date } of contacts) {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = result.englishName;
    const detail = document.createElement('span');
    detail.textContent = `Met ${partner.englishName}`;
    item.append(name, detail);
    if (date) {
      const time = document.createElement('time');
      time.dateTime = date.toISOString();
      time.textContent = observerDateFormat.format(date);
      item.append(time);
    }
    content.append(item);
  }
  observerUi.historyList.replaceChildren(content);
  observerUi.historyList.hidden = contacts.length === 0;
  observerUi.historyEmpty.hidden = contacts.length !== 0;
  observerUi.historyCount.textContent = String(contacts.length);
}
function enterObservation(index){
  clearGeneratedFocus();
  const actor=actorsByScene[index];
  if(!actor||horseVitals[index].deathAt!==null){
    observerUi.intro.hidden=false;
    observerUi.intro.textContent='This horse is unavailable to observe. Choose another.';
    observerUi.horse.value=observationIndex===null?'':String(observationIndex);
    return;
  }
  if(selected!==null)showOverview(true);
  if(stage.clientWidth<=650&&!notes.panel.hidden)setFieldNotesOpen(false);
  setHorseFocus(null);clearSceneHover(true);
  observationIndex=index;observationOrbiting=false;observationResumeAt=0;
  observationGroupUntil=0;observationGroupIndices=[];
  observationEntry={start:performance.now(),fromPosition:camera.position.clone(),fromTarget:controls.target.clone()};
  const heading=actor.rotation.y+(actor.userData.forwardAngle||0);
  observationHeading.set(Math.sin(heading),0,Math.cos(heading));
  observationShot='Follow';cameraTransition=null;followFocusedHorse=false;
  controls.enablePan=false;controls.minDistance=3;controls.maxDistance=65;
  stage.dataset.observing='true';window.sceneView={mode:'observation',index:index+1};
  observerUi.return.hidden=false;
  observerUi.panel.hidden=false;
  observerUi.horse.value=String(index);observerUi.actions.hidden=false;observerUi.marker.hidden=false;
  observerUi.intro.hidden=true;
  renderObservationProfile(index);
  observerUi.historyList.scrollTop=0;
  observerUi.panel.scrollTop=0;
}
function exitObservation(reason='manual',returnToDefault=true){
  if(observationIndex===null)return;
  const previous=observationIndex;
  observationIndex=null;observationEntry=null;observationOrbiting=false;observationResumeAt=0;
  observerUi.actions.hidden=true;observerUi.marker.hidden=true;observerUi.horse.value='';
  stage.dataset.observing='false';window.sceneView={mode:'overview'};
  observerUi.return.hidden=true;
  controls.enablePan=true;controls.minDistance=2.5;controls.maxDistance=320;
  observerUi.intro.hidden=false;
  observerUi.intro.textContent=reason==='death'?`${movements[previous].englishName} has died. Choose another horse to continue observing.`:'Choose an original horse to follow.';
  if(reason==='switch'){observerUi.panel.hidden=true;}
  if(returnToDefault)resetView(true,reason==='death'?2100:1500);
}
function observationCameraPose(delta){
  const index=observationIndex,actor=actorsByScene[index];if(!actor)return null;
  const speed=Math.min(3,actor.userData.groundSpeed||0);
  const angle=actor.rotation.y+(actor.userData.forwardAngle||0);
  const forward=new THREE.Vector3(Math.sin(angle),0,Math.cos(angle));
  observationHeading.lerp(forward,1-Math.exp(-delta*1.8));
  if(observationHeading.lengthSq()<.01)observationHeading.copy(forward);
  observationHeading.normalize();
  const target=actor.position.clone().add(new THREE.Vector3(0,.72,0));
  let desired,shot;
  let nearby=actorsByScene.map((other,i)=>({other,i})).filter(({other,i})=>i!==index&&other&&horseVitals[i].deathAt===null&&other.position.distanceTo(actor.position)<5.2);
  if(nearby.length>=2){observationGroupIndices=nearby.map(item=>item.i);observationGroupUntil=performance.now()+1900}
  else if(performance.now()<observationGroupUntil)nearby=observationGroupIndices.map(i=>({other:actorsByScene[i],i})).filter(({other,i})=>other&&horseVitals[i].deathAt===null&&other.position.distanceTo(actor.position)<8);
  const run=collisionRun&&(collisionRun.a===index||collisionRun.b===index)?collisionRun:null;
  const intent=horseVitals[index].intent;
  const companion=intent&&(intent.kind==='aid'||intent.kind==='assist')?actorsByScene[intent.partner]:null;
  if(nearby.length>=2){
    const group=[actor,...nearby.map(item=>item.other)],center=group.reduce((sum,item)=>sum.add(item.position),new THREE.Vector3()).multiplyScalar(1/group.length);
    const spread=Math.max(...group.map(item=>item.position.distanceTo(center)));
    target.copy(center).add(new THREE.Vector3(0,.6,0));
    desired=center.clone().addScaledVector(observationHeading,-Math.max(13,spread*2.8+8)).add(new THREE.Vector3(0,Math.max(12,spread*1.7+7),0));
    shot='Herd overview';
  }else if(run||(companion&&companion.position.distanceTo(actor.position)<11)){
    const other=run?actorsByScene[run.a===index?run.b:run.a]:companion;
    const center=actor.position.clone().add(other.position).multiplyScalar(.5);
    const separation=actor.position.distanceTo(other.position);
    target.copy(center).add(new THREE.Vector3(0,.62,0));
    const distance=Math.max(8.5,(separation*.5+1.8)/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*1.12);
    const conflict=run?.tone==='vivid';
    const orbit=conflict?performance.now()*.00023:Math.atan2(observationHeading.z,observationHeading.x)+Math.PI;
    desired=center.clone().add(new THREE.Vector3(Math.cos(orbit)*distance,conflict?3.4:distance*.47,Math.sin(orbit)*distance));
    shot=conflict?'Conflict orbit':run?'Two-horse encounter':'Aid encounter';
  }else{
    if(intent?.kind==='resource'){
      const goal=intentPoint(index);
      if(goal)target.add(goal.clone().sub(actor.position).setY(0).normalize().multiplyScalar(.75));
    }
    const running=speed>1.25;
    desired=target.clone().addScaledVector(observationHeading,running?-10.3:-7.8).add(new THREE.Vector3(0,running?2.7:3.5,0));
    shot=intent?.kind==='resource'?'Resource approach':running?'Running follow':'Third-person follow';
  }
  if(!run&&nearby.length<2){
    for(let i=0;i<32;i++)if(distanceToSegment(sceneGroundPoint(i),target,desired)<sceneRadius(i)+.35){desired.y+=1.8;break}
    for(let i=0;i<32;i++){
      const other=actorsByScene[i];
      if(i===index||!other||horseVitals[i].deathAt!==null)continue;
      if(distanceToSegment(other.position,target,desired)<.85&&other.position.distanceTo(target)<target.distanceTo(desired)){
        const right=new THREE.Vector3(-observationHeading.z,0,observationHeading.x);
        desired.addScaledVector(right,1.25);desired.y+=.7;break;
      }
    }
  }
  desired.y=Math.max(desired.y,1.8);
  if(stage.clientWidth<=650)target.y-=.5;
  return {target,position:desired,shot};
}
function updateObservationCamera(delta){
  if(observationIndex===null)return;
  const pose=observationCameraPose(delta);if(!pose)return;
  observationShot=pose.shot;
  if(observationOrbiting||performance.now()<observationResumeAt)return;
  if(observationEntry){
    const t=Math.min(1,(performance.now()-observationEntry.start)/(reducedMotion.matches?450:1900));
    const smooth=t*t*(3-2*t);
    controls.target.lerpVectors(observationEntry.fromTarget,pose.target,smooth);
    camera.position.lerpVectors(observationEntry.fromPosition,pose.position,smooth);
    camera.position.y+=Math.sin(Math.PI*t)*Math.min(5,observationEntry.fromPosition.distanceTo(pose.position)*.09);
    if(t>=1)observationEntry=null;
  }else{
    const blend=1-Math.exp(-delta*(pose.shot==='Conflict orbit'?1.6:2.3));
    controls.target.lerp(pose.target,blend);
    camera.position.lerp(pose.position,blend);
  }
}
function positionObservationMarker(){
  if(observationIndex===null)return;
  const actor=actorsByScene[observationIndex];if(!actor)return;
  const point=actor.userData.headAnchor?.getWorldPosition(new THREE.Vector3())||actor.position.clone().add(new THREE.Vector3(0,HORSE_WORLD_HEIGHT,0));
  point.y+=.3;
  const projected=point.project(camera),canvasRect=canvas.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
  let x=canvasRect.left-stageRect.left+(projected.x*.5+.5)*canvasRect.width;
  let y=canvasRect.top-stageRect.top+(-projected.y*.5+.5)*canvasRect.height;
  x=THREE.MathUtils.clamp(x,86,stage.clientWidth-86);
  y=THREE.MathUtils.clamp(y,145,stage.clientHeight-80);
  if(!observerUi.panel.hidden){
    const panel=observerUi.panel.getBoundingClientRect();
    if(stage.clientWidth<=650)y=Math.min(y,panel.top-stageRect.top-10);
    else if(x<panel.right-stageRect.left+70&&y>panel.top-stageRect.top&&y<panel.bottom-stageRect.top)x=panel.right-stageRect.left+78;
  }
  observerUi.marker.style.left=`${Math.round(x)}px`;
  observerUi.marker.style.top=`${Math.round(y)}px`;
}
function focusAccent(palette){
  return palette.find(hex=>{
    const channels=hex.match(/[a-f\d]{2}/gi)?.map(value=>parseInt(value,16))||[];
    return channels.length===3&&Math.max(...channels)-Math.min(...channels)>35&&channels.reduce((sum,value)=>sum+value,0)<660;
  })||palette[1]||palette[0];
}
function setHorseFocus(index,role='subject',locate=true){
  if(index===null||index<0||index>=movements.length){
    focusedHorseIndex=null;focusScreen=null;horseFocus.element.hidden=true;return;
  }
  focusedHorseIndex=index;
  focusedHorseRole=role;
  focusScreen=null;
  horseFocus.role.textContent=`${role==='source'?'SOURCE':'SUBJECT'} / ${String(index+1).padStart(2,'0')}`;
  horseFocus.name.textContent=movements[index].englishName;
  horseFocus.element.style.setProperty('--focus-accent',focusAccent(movements[index].basePalette));
  if(locate&&actorsByScene[index]){
    const target=horseCameraTarget(index);
    moveCamera(target,camera.position.clone().add(target.clone().sub(controls.target)));
  }
  followFocusedHorse=true;
}
function updateHorseFocus(delta){
  const actor=focusedHorseIndex===null?null:actorsByScene[focusedHorseIndex];
  if(!actor?.visible){horseFocus.element.hidden=true;focusScreen=null;return}
  const point=actor.userData.headAnchor?.getWorldPosition(new THREE.Vector3())||actor.position.clone().add(new THREE.Vector3(0,HORSE_WORLD_HEIGHT,0));
  point.y+=.24;
  const projected=point.project(camera);
  const canvasRect=canvas.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
  const x=canvasRect.left-stageRect.left+(projected.x*.5+.5)*canvasRect.width;
  const y=canvasRect.top-stageRect.top+(-projected.y*.5+.5)*canvasRect.height;
  if(projected.z<-1||projected.z>1||x<20||x>canvasRect.right-stageRect.left-20||y<125||y>canvasRect.bottom-stageRect.top-80){
    horseFocus.element.hidden=true;focusScreen=null;return;
  }
  const blend=focusScreen?(reducedMotion.matches?1:1-Math.exp(-delta*13)):1;
  if(!focusScreen)focusScreen={x,y};
  else{focusScreen.x+=(x-focusScreen.x)*blend;focusScreen.y+=(y-focusScreen.y)*blend}
  horseFocus.element.style.left=`${focusScreen.x}px`;
  horseFocus.element.style.top=`${focusScreen.y}px`;
  horseFocus.element.classList.toggle('is-colliding',Boolean(collisionRun&&(focusedHorseIndex===collisionRun.a||focusedHorseIndex===collisionRun.b)));
  horseFocus.element.hidden=false;
}
function openScene(index){
  const root=roots[index];if(!root)return;
  clearGeneratedFocus();
  birthFollow=null;
  if(observationIndex!==null)exitObservation('switch',false);
  if(stage.clientWidth<=650&&!notes.panel.hidden)setFieldNotesOpen(false);
  stage.dataset.view='detail';
  const changed=selected!==index;
  if(changed&&collisionRun){clearCollisionVisuals(collisionRun);collisionRun=null;colliding=false;renderFieldNotes()}
  clearSceneHover(true);
  if(changed&&detailRoot){disposeModel(detailRoot);detailRoot=null}
  selected=index;
  setHorseFocus(index,'subject',false);
  if(changed){
    archiveTab='movement';activeHistory=null;completedPair=null;
    archiveSide=null;
    resetArchivePosition();
    ui.movementTab.setAttribute('aria-selected','true');
    ui.historyTab.setAttribute('aria-selected','false');
    ui.archive.classList.remove('has-new-result');
  }
  roots.forEach((r,i)=>{
    if(!r)return;
    r.visible=true;
    r.userData.outline.visible=i===index;
    if(r.userData.collisionMarker)r.userData.collisionMarker.visible=i!==index;
  });
  clearSourceConnection();
  updateSceneHierarchy();
  root.userData.outline.visible=true;
  root.userData.outline.material.opacity=.55;
  const box=new THREE.Box3().setFromObject(root);
  const size=box.getSize(new THREE.Vector3());
  updateContextHorses();
  const target=horseCameraTarget(index);
  const radius=Math.max(size.x,size.z,size.y);
  const distance=radius/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*(isPortrait()?1.8:2.75)/Math.min(camera.aspect,1);
  moveCamera(target,target.clone().add(new THREE.Vector3(14.2,20.5,25.8).normalize().multiplyScalar(distance)));
  followFocusedHorse=true;
  controls.minDistance=5;controls.maxDistance=65;
  renderer.shadowMap.needsUpdate=true;
  back.hidden=false;
  ui.dock.hidden=false;ui.archive.hidden=false;
  renderArchive();resetGeneSelect();setSpecimenMode('source');
  updateSceneHierarchy();
  window.sceneView={mode:'detail',index:index+1};
  if(detailRoot){root.visible=false;window.sceneView.quality='original'}
  else if(changed)loadDetail(index);
}
function showOverview(keepCamera=false){
  clearGeneratedFocus();
  birthFollow=null;
  stage.dataset.view='overview';
  if(collisionRun&&!keepCamera){clearCollisionVisuals(collisionRun);collisionRun=null;colliding=false;renderFieldNotes()}
  clearSourceConnection();
  detailRequest++;detailStatus.hidden=true;
  if(detailRoot){disposeModel(detailRoot);detailRoot=null}
  selected=null;
  archiveSide=null;
  resetArchivePosition();
  setHorseFocus(null);
  followFocusedHorse=false;
  clearSceneHover(true);
  setSpecimenMode('primary');
  ui.dock.hidden=true;ui.archive.hidden=true;
  roots.forEach((root,index)=>{if(root){root.visible=true;root.userData.outline.visible=false;if(root.userData.collisionMarker)root.userData.collisionMarker.visible=true;placeScene(root,index)}});
  updateSceneHierarchy();
  updateContextHorses();
  renderer.shadowMap.needsUpdate=true;
  back.hidden=true;controls.minDistance=2.5;controls.maxDistance=320;
  nextAutoAt=autoEnabled?performance.now()+6000:Infinity;
  window.sceneView={mode:'overview'};if(!keepCamera)resetView(true);
}
function clearGeneratedFocus(){
  if(!focusedOffspring)return;
  offspringHorses.clearFocus();focusedOffspring=null;
  stage.dataset.offspringFocus='false';
}
function focusGeneratedHorse(id,a,b,occurrence=0){
  if(selected!==null)showOverview(true);
  if(observationIndex!==null)exitObservation('switch',false);
  const child=offspringHorses.focus(id,a,b,occurrence);
  if(!child){
    if(document.documentElement.dataset.offspringModel!=='ready'){
      notes.status.textContent='Loading generated horses…';
      offspringHorses.ready.then(loaded=>{if(loaded)focusGeneratedHorse(id,a,b,occurrence);else notes.status.textContent='Generated horse model unavailable'});
    }else notes.status.textContent='This generated horse is no longer in the field';
    return;
  }
  birthFollow=null;followFocusedHorse=false;focusedOffspring=child;
  setHorseFocus(null);clearSceneHover(true);setSpecimenMode('primary');
  const target=child.root.position.clone().add(new THREE.Vector3(0,.55,0));
  moveCamera(target,target.clone().add(new THREE.Vector3(3.8,2.8,5.2)),1100);
  controls.minDistance=2.5;controls.maxDistance=65;
  back.hidden=false;stage.dataset.offspringFocus='true';
  window.sceneView={mode:'generated-horse',id:child.id,name:artData.collisions[`${child.a+1}-${child.b+1}`]?.englishName};
}
function historyFor(index){return histories[index+1]||[]}
function setFieldNotesOpen(open){
  if(open)closeOverlappingPanels(notes.panel);
  notes.panel.hidden=!open;
  notes.toggle.setAttribute('aria-expanded',String(open));
  stage.dataset.notesOpen=String(open);
  if(open)renderFieldNotes();
  if(open)notes.badge.textContent='';
  positionArchive();
  render();
}
function renderFieldNotes(){
  const offspringGroups=new Map();
  for(const entry of offspringContacts){
    const key=[entry.left,entry.right].sort().join(':');
    const previous=offspringGroups.get(key);
    if(!previous)offspringGroups.set(key,{...entry,count:1});
    else offspringGroups.set(key,{...(entry.time>=previous.time?entry:previous),count:previous.count+1});
  }
  const entries=[...Object.entries(histories).flatMap(([key,history])=>history.map((entry,index)=>({type:'original',a:Number(key)-1,b:entry.b-1,index,entry}))),...[...offspringGroups.values()].map(entry=>({type:'offspring',entry}))].sort((first,second)=>(second.entry.time||0)-(first.entry.time||0));
  notes.count.textContent=`${String(collisionTotal()).padStart(2,'0')} TOTAL`;
  drawContactMap(entries, movements, movements.map((_,i)=>({
    position:sceneGroundPoint(i), diameter:2*(sceneRadius(i)-.3), rotation:layout[i][3]
  })), isPortrait());
  notes.logExpand.hidden=false;
  notes.logExpand.textContent=logExpanded?'Back to map':'History';
  notes.logExpand.setAttribute('aria-expanded',String(logExpanded));
  notes.filters.hidden=!logExpanded;
  notes.filterButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.logFilter===logFilter)));
  notes.panel.classList.toggle('log-expanded',logExpanded);
  notes.reset.disabled=entries.length===0&&offspringHorses.count===0;
  notes.status.textContent=collisionRun?'Encounter in progress':autoEnabled?'Field running':'Field paused';
  notes.panel.dataset.running=String(Boolean(collisionRun));
  notes.panel.dataset.paused=String(!autoEnabled);
  notes.auto.textContent=autoEnabled?'Pause':'Resume';
  notes.auto.setAttribute('aria-pressed',String(autoEnabled));
  notes.auto.title=autoEnabled?'Pause future autonomous encounters':'Resume autonomous encounters';
  if(!collisionRun){notes.progress.style.width='0';lastFieldProgress=-1}
  notes.body.replaceChildren();
  if(!entries.length){
    const row=notes.body.insertRow();
    const cell=row.insertCell();cell.className='field-log-empty';cell.textContent='No collisions yet. The horses are roaming.';
    return;
  }
  const visibleEntries=(logExpanded?entries.filter(item=>logFilter==='all'||item.type===logFilter):entries.slice(0,3)).slice(0,200);
  if(!visibleEntries.length){
    const row=notes.body.insertRow(),cell=row.insertCell();
    cell.className='field-log-empty';cell.textContent='No encounters match this filter.';
  }
  for(const item of visibleEntries){
    if(item.type==='offspring'){
      const event=item.entry,row=notes.body.insertRow(),detail=row.insertCell();
      row.className='field-log-card field-log-offspring';
      row.style.borderLeft='2px solid #8fbab6';
      const time=document.createElement('small');time.className='field-log-origin';time.textContent=`${new Intl.DateTimeFormat('en-US',{hour:'2-digit',minute:'2-digit'}).format(event.time)} · Evolved specimen${event.count>1?` · ${event.count} contacts`:''}`;
      const previous=priorOffspringById.get(event.left);
      const subject=Number.isInteger(event.subject)?event.subject:event.a===event.b?previous?.b:event.a;
      const source=Number.isInteger(event.source)?event.source:event.b;
      const title=document.createElement('strong');title.textContent=event.name||artData.collisions[`${subject+1}-${source+1}`]?.englishName||'Evolved pixel horse';
      const view=document.createElement('button');view.type='button';view.className='field-log-view';view.textContent='View in field';
      view.setAttribute('aria-label',`View ${title.textContent} in field`);
      view.addEventListener('click',()=>focusGeneratedHorse(event.firstId||event.left,event.a,previous?.b));
      const names=document.createElement('small');names.textContent=`${event.leftName||artData.collisions[`${previous?.a+1}-${previous?.b+1}`]?.englishName||movements[event.a]?.englishName||'Pixel horse'} ↔ ${event.rightName||movements[event.b]?.englishName||'Pixel horse'}`;
      names.className='field-log-offspring-parents';
      const effect=document.createElement('small');effect.className='field-log-effect';effect.textContent='Both pigments continue to evolve.';
      detail.append(time,title,names,effect,view);
      continue;
    }
    const {a,b,index,entry}=item;
    const result=artData.collisions[`${a+1}-${b+1}`];
    if(!result)continue;
    const change=collisionCopy(result,movements[a],movements[b]);
    const row=notes.body.insertRow();row.className='field-log-card field-log-original';
    row.style.borderLeft=`2px solid ${markerColor(movements[b].basePalette)}`;
    const detail=row.insertCell();
    const title=document.createElement('strong');title.textContent=result.englishName;
    const view=document.createElement('button');view.type='button';view.className='field-log-view';view.textContent='View in field';
    view.setAttribute('aria-label',`View ${result.englishName} in field`);
    view.addEventListener('click',()=>focusGeneratedHorse(entry.childId,a,b,historyFor(a).slice(0,index+1).filter(record=>record.b===b+1).length-1));
    const provenance=document.createElement('small');provenance.className='field-log-origin';
    const time=entry.time?new Intl.DateTimeFormat('en-US',{hour:'2-digit',minute:'2-digit'}).format(entry.time):'—';
    provenance.textContent=`${time} · New specimen · ${entry.origin==='field'?'Field':'Visitor'}`;
    const names=document.createElement('small');names.className='field-log-pair';names.textContent=`${movements[a].englishName} × ${movements[b].englishName}`;
    const rule=document.createElement('small');rule.className='field-log-effect';rule.textContent=change.effect||change.rule;
    rule.title=rule.textContent;
    detail.append(provenance,title,names,rule,view);
  }
}
function swatches(colors){return `<div class="palette" aria-label="Representative palette">${colors.map(color=>`<span style="background:${color}" title="${color}"></span>`).join('')}</div>`}
function tags(values){return `<div class="tags">${values.map(value=>`<span>${value}</span>`).join('')}</div>`}
function archiveText(value){return String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]))}
function representativeWork(record,number){
  const work=record.work;
  const preview=artworkPreviews[number];
  const imageName=work.image||preview?.file;
  const picture=imageName
    ?`<img src="assets/artworks/${imageName}" alt="${archiveText(work.title)} by ${archiveText(work.artist)}, ${archiveText(work.year)}" loading="lazy" decoding="async">`
    :`<div class="archive-work-visual archive-work-visual--record" aria-hidden="true"><span>VIEW IMAGE AT SOURCE</span><b>${String(number).padStart(2,'0')}</b></div>`;
  const commons=work.imageFile?`<a class="archive-image-credit" href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(work.imageFile.replaceAll(' ','_'))}" target="_blank" rel="noopener noreferrer">Image: public domain / CC0 · Wikimedia Commons ↗</a>`:'';
  const credit=preview?preview.creditUrl
    ?`<a class="archive-image-credit" href="${preview.creditUrl}" target="_blank" rel="noopener noreferrer">Preview: ${archiveText(preview.credit)} ↗</a>`
    :`<small class="archive-image-note">Preview: ${archiveText(preview.credit)}.</small>`:'';
  return `<section class="archive-featured-work"><h4>Representative work</h4><a class="archive-work-link" href="${work.url}" target="_blank" rel="noopener noreferrer" aria-label="View ${archiveText(work.title)} at ${archiveText(work.source)}"><div class="archive-work-picture">${picture}</div><div class="archive-work-caption"><small>WORK / ${String(number).padStart(2,'0')}</small><strong>${archiveText(work.title)}</strong><span>${archiveText(work.artist)} · ${archiveText(work.year)}</span><em>View at ${archiveText(work.source)} ↗</em></div></a>${commons}${credit}${work.imageCaption?`<small class="archive-image-note">${archiveText(work.imageCaption)}</small>`:''}</section>`;
}
function englishPeriod(period){return ({'1970s—至今':'1970s—present','17世纪—19世纪':'17th—19th centuries','传统至当代':'Traditional to contemporary','2000s—至今':'2000s—present','2010s—至今':'2010s—present','1990s—当代复兴':'1990s—contemporary revival','当代':'Contemporary'})[period]||period}
function setTab(tab,entry=null){
  archiveTab=tab;activeHistory=entry;
  ui.movementTab.setAttribute('aria-selected',String(tab==='movement'));
  ui.historyTab.setAttribute('aria-selected',String(tab==='history'));
  renderArchive();
}
function renderArchive(){
  if(selected===null)return;
  const movement=movements[selected],history=historyFor(selected);
  const copy=movementCopy(movement);
  ui.archive.style.setProperty('--archive-accent',markerColor(movement.basePalette));
  ui.archive.style.setProperty('--archive-wash-a',movement.basePalette[0]);
  ui.archive.style.setProperty('--archive-wash-b',movement.basePalette[1]||movement.basePalette[0]);
  ui.archive.style.setProperty('--archive-wash-c',movement.basePalette[2]||movement.basePalette[0]);
  archiveFluid?.setPalette([movement.basePalette[1]||movement.basePalette[0],movement.basePalette[2]||movement.basePalette[0],movement.basePalette[0]]);
  ui.archive.classList.toggle('is-empty',archiveTab==='history'&&history.length===0);
  ui.number.textContent=`SAMPLE ${String(movement.number).padStart(2,'0')} / 32`;
  ui.historyCount.textContent=String(history.length);
  ui.subject.textContent=`${String(movement.number).padStart(2,'0')} ${movement.englishName}`;
  ui.original.textContent='Original movement retained';
  ui.count.textContent=`${String(collisionTotal()).padStart(2,'0')} ENCOUNTERS IN THIS FIELD`;
  if(archiveTab==='history'){
    if(activeHistory!==null&&history[activeHistory]){
      const entry=history[activeHistory],b=movements[entry.b-1],result=artData.collisions[`${movement.number}-${entry.b}`];
      const change=collisionCopy(result,movement,b);
      ui.content.innerHTML=`<span class="meta">OFFSPRING ${String(activeHistory+1).padStart(2,'0')} · A × B</span><h2>${result.englishName}</h2><p class="meta">${movement.englishName} meets ${b.englishName}</p><section><h4>Visual logic</h4><p>${movement.englishName}'s ${copy.features[0].toLowerCase()} and ${copy.features[2].toLowerCase()} meet ${b.englishName}'s ${movementCopy(b).features[0].toLowerCase()} and ${movementCopy(b).features[1].toLowerCase()}.</p></section><section><h4>Generated skin / ${change.rule}</h4><p>On the new pixel horse: ${change.effect} Both parent horses keep their original skins.</p>${swatches(result.palette)}</section><section><button class="text-link" id="locate-offspring" type="button">Locate this horse ↗</button><button class="text-link" id="all-history" type="button">← All offspring records</button></section>`;
      document.querySelector('#locate-offspring').addEventListener('click',()=>focusGeneratedHorse(entry.childId,selected,entry.b-1,historyFor(selected).slice(0,activeHistory+1).filter(record=>record.b===entry.b).length-1));
      document.querySelector('#all-history').addEventListener('click',()=>setTab('history'));
    }else{
      ui.content.innerHTML=`<span class="meta">OFFSPRING / ${history.length} ENTRIES</span><h2>Generated horses</h2><p class="muted">Each collision creates a pixel horse. The original horses retain their skins.</p>${history.length?'':'<section><p>No collisions recorded for this specimen.</p></section>'}`;
      history.forEach((entry,index)=>{
        const result=artData.collisions[`${movement.number}-${entry.b}`];
        const b=movements[entry.b-1],change=collisionCopy(result,movement,b);
        const button=document.createElement('button');
        button.type='button';button.className='history-item';
        button.innerHTML=`<small>${String(index+1).padStart(2,'0')} · ${b.englishName} → ${movement.englishName}</small><strong>${result.englishName}</strong><span>${change.rule} · ${change.effect}</span>`;
        button.addEventListener('click',()=>setTab('history',index));
        ui.content.append(button);
      });
    }
    positionArchive();
    return;
  }
  const archiveRecord=movementArchive[selected];
  ui.content.innerHTML=`<span class="meta">ORIGINAL MOVEMENT</span><h2>${movement.englishName.toUpperCase()}</h2><p class="meta">${englishPeriod(movement.period)} · ${copy.origin}</p><section class="archive-lead-section"><h4>Movement story</h4><p>${copy.description}</p></section>${representativeWork(archiveRecord,movement.number)}<section><h4>In context</h4><p>${archiveText(archiveRecord.context)}</p>${archiveRecord.scope?`<p class="archive-scope">${archiveText(archiveRecord.scope)}</p>`:''}</section><section><h4>Visual features</h4>${tags(copy.features)}</section><section><h4>Palette</h4>${swatches(movement.basePalette)}</section>${history.length?`<section><h4>Offspring records / ${history.length}</h4><div class="label-tree">${history.map((entry,index)=>{const result=artData.collisions[`${movement.number}-${entry.b}`];return `<button type="button" data-entry="${index}">${result.englishName}</button>`}).join('')}</div></section>`:''}`;
  ui.content.scrollTop=0;
  ui.content.querySelectorAll('[data-entry]').forEach(button=>button.addEventListener('click',()=>setTab('history',Number(button.dataset.entry))));
  positionArchive();
}
function resetGeneSelect(){
  if(selected===null)return;
  clearSourceConnection();
  ui.select.replaceChildren(new Option('Choose source movement B',''));
  movements.forEach(movement=>{
    if(movement.number!==selected+1)ui.select.add(new Option(`${String(movement.number).padStart(2,'0')}  ${movement.englishName}`,String(movement.number)));
  });
  completedPair=null;
  previewCollision();
}
function selectSource(index){
  if(selected===null||index===selected||colliding)return;
  ui.select.value=String(index+1);
  completedPair=null;
  previewCollision();
  updateSourceOutline();
  updateSceneHierarchy();
  showSourceConnection(selected,index);
  setHorseFocus(index,'source');
  if(hoveredIndex===index)tooltip.detail.textContent='SOURCE B';
}
function updateSourceOutline(){
  const source=Number(ui.select.value)-1;
  roots.forEach((root,index)=>{
    if(!root||index===selected)return;
    root.userData.outline.visible=index===source||index===hoveredIndex;
    root.userData.outline.material.opacity=index===source?.65:.76;
  });
}
function previewCollision(){
  const b=Number(ui.select.value),result=artData.collisions[`${selected+1}-${b}`];
  const complete=completedPair?.a===selected&&completedPair?.b===b;
  const change=result?collisionCopy(result,movements[selected],movements[b-1]):null;
  ui.collide.disabled=!result||colliding;
  ui.dock.dataset.phase=complete?'complete':'preview';
  ui.previewHeading.textContent=complete?'NEW PIXEL HORSE / BORN':'NEW HORSE / EXPECTED SKIN';
  ui.preview.textContent=result?result.englishName:'Choose a source movement';
  ui.rule.textContent=change?`${change.rule} · Skin appears on the new horse. Original skins stay fixed.`:'Both original horses keep their skins.';
  ui.sourcePick.firstChild.textContent=b?`${String(b).padStart(2,'0')}  ${movements[b-1].englishName} `:'Choose source B ';
  ui.sourcePick.dataset.selected=String(Boolean(b));
  ui.collide.innerHTML=colliding?'Colliding…':'Collide <span aria-hidden="true">↗</span>';
  if(result)ui.dock.style.setProperty('--result-accent',markerColor(movements[b-1].basePalette));
}
const atlasViewport=ui.indexGrid.parentElement;
let atlasZoom=1;
function resetAtlasZoom(){
  atlasZoom=1;
  ui.indexGrid.style.removeProperty('--map-size');
  atlasViewport.scrollTo(0,0);
}
atlasViewport.addEventListener('wheel',event=>{
  event.preventDefault();
  event.stopPropagation();
  const unit=event.deltaMode===1?16:event.deltaMode===2?atlasViewport.clientHeight:1;
  const next=Math.max(1,Math.min(5,atlasZoom*Math.exp(-event.deltaY*unit*.002)));
  if(next===atlasZoom)return;
  const bounds=atlasViewport.getBoundingClientRect();
  const x=event.clientX-bounds.left, y=event.clientY-bounds.top;
  const ratio=next/atlasZoom;
  const left=(atlasViewport.scrollLeft+x)*ratio-x;
  const top=(atlasViewport.scrollTop+y)*ratio-y;
  atlasZoom=next;
  ui.indexGrid.style.setProperty('--map-size',(next*100)+'%');
  atlasViewport.scrollTo(left,top);
},{passive:false});
function closeIndex(){ui.index.hidden=true;ui.indexToggle.setAttribute('aria-expanded','false')}
function closeOverlappingPanels(panel){
  if(stage.clientWidth>=1100)return;
  if(panel!==notes.panel&&!notes.panel.hidden)setFieldNotesOpen(false);
  if(panel!==observerUi.panel&&!observerUi.panel.hidden){
    observerUi.panel.hidden=true;
    
  }
}
function setSpecimenMode(mode){
  indexMode=mode;
  const pickingSource=mode==='source';
  document.querySelector('#index-title').textContent=pickingSource?'Specimen Index · Source B':'Specimen Index';
  Array.from(ui.indexGrid.children).forEach((button,index)=>{
    button.disabled=pickingSource&&index===selected;
  });
}
function openSpecimenIndex(mode){
  setSpecimenMode(mode);
  closeOverlappingPanels(ui.index);
  ui.index.hidden=false;
  resetAtlasZoom();
  ui.indexToggle.setAttribute('aria-expanded','true');
  clearSceneHover();
}
ui.indexToggle.addEventListener('click',()=>{
  if(ui.index.hidden)openSpecimenIndex(selected===null?'primary':'source');
  else closeIndex();
});
ui.sourcePick.addEventListener('click',()=>openSpecimenIndex('source'));
document.querySelector('#index-close').addEventListener('click',closeIndex);
{
  const panel=observerUi.panel;
  const handle=panel.querySelector('.field-window-handle');
  let position=null;
  let drag=null;

  function moveWindow(x,y){
    const stageBox=stage.getBoundingClientRect();
    const minY=Math.max(8,fieldHeader.getBoundingClientRect().bottom-stageBox.top+6);
    const panelBox=panel.getBoundingClientRect();
    const maxX=Math.max(8,stage.clientWidth-panelBox.width-8);
    const maxY=Math.max(minY,stage.clientHeight-panelBox.height-8);
    position={x:THREE.MathUtils.clamp(x,8,maxX),y:THREE.MathUtils.clamp(y,minY,maxY)};
    panel.style.setProperty('--window-x',`${position.x}px`);
    panel.style.setProperty('--window-y',`${position.y}px`);
    panel.classList.add('is-positioned');
  }

  function windowOrigin(){
    const stageBox=stage.getBoundingClientRect();
    const panelBox=panel.getBoundingClientRect();
    return {x:panelBox.left-stageBox.left,y:panelBox.top-stageBox.top};
  }

  handle.addEventListener('pointerdown',event=>{
    if(event.button!==0||drag||event.target.closest('button'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,origin:windowOrigin()};
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');
    event.preventDefault();
  });
  handle.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    moveWindow(drag.origin.x+event.clientX-drag.x,drag.origin.y+event.clientY-drag.y);
  });
  handle.addEventListener('lostpointercapture',()=>{
    drag=null;
    handle.classList.remove('is-dragging');
  });
  handle.addEventListener('keydown',event=>{
    if(event.target!==handle)return;
    const offset={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[event.key];
    if(!offset)return;
    event.preventDefault();
    const origin=windowOrigin();
    moveWindow(origin.x+offset[0],origin.y+offset[1]);
  });
  const keepWindowInBounds=new ResizeObserver(()=>{
    if(position&&!panel.hidden)moveWindow(position.x,position.y);
  });
  keepWindowInBounds.observe(panel);
  keepWindowInBounds.observe(stage);
}
document.querySelector('#archive-close').addEventListener('click',()=>{ui.archive.hidden=true});
const archiveHandle=ui.archive.querySelector('.archive-top');
archiveHandle.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('button')||ui.archive.hidden)return;
  const rect=ui.archive.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
  archiveManualPosition={x:rect.left-stageRect.left,y:rect.top-stageRect.top};
  archiveDrag={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,originX:archiveManualPosition.x,originY:archiveManualPosition.y};
  ui.archive.classList.add('is-dragged','is-dragging');
  archiveHandle.classList.add('is-dragging');
  archiveHandle.setPointerCapture(event.pointerId);
  event.preventDefault();
});
archiveHandle.addEventListener('pointermove',event=>{
  if(!archiveDrag||event.pointerId!==archiveDrag.pointerId)return;
  archiveManualPosition={x:archiveDrag.originX+event.clientX-archiveDrag.startX,y:archiveDrag.originY+event.clientY-archiveDrag.startY};
  positionArchive();
});
function finishArchiveDrag(event){
  if(!archiveDrag||event.pointerId!==archiveDrag.pointerId)return;
  archiveDrag=null;
  ui.archive.classList.remove('is-dragging');
  archiveHandle.classList.remove('is-dragging');
  if(archiveHandle.hasPointerCapture(event.pointerId))archiveHandle.releasePointerCapture(event.pointerId);
}
archiveHandle.addEventListener('pointerup',finishArchiveDrag);
archiveHandle.addEventListener('pointercancel',finishArchiveDrag);
archiveHandle.addEventListener('lostpointercapture',finishArchiveDrag);
archiveHandle.addEventListener('dblclick',event=>{
  if(event.target.closest('button'))return;
  resetArchivePosition();
  positionArchive();
});
document.querySelector('#archive-expand').addEventListener('click',event=>{
  const expanded=ui.archive.classList.toggle('is-expanded');
  event.currentTarget.setAttribute('aria-expanded',String(expanded));
  event.currentTarget.setAttribute('aria-label',expanded?'Collapse archive':'Expand archive');
  positionArchive();
});
ui.movementTab.addEventListener('click',()=>setTab('movement'));
ui.historyTab.addEventListener('click',()=>setTab('history'));
ui.select.addEventListener('change',()=>{completedPair=null;previewCollision();updateSourceOutline();updateSceneHierarchy();const source=Number(ui.select.value)-1;if(selected!==null&&source>=0){showSourceConnection(selected,source);setHorseFocus(source,'source')}else{clearSourceConnection();if(selected!==null)setHorseFocus(selected,'subject')}});
movements.forEach((movement,index)=>{
  const button=document.createElement('button');
  button.type='button';
  const label=document.createElement('span');
  label.textContent=movement.englishName;
  const plan=new Image();
  plan.src='assets/field-plan/'+(index+1)+'.png';
  plan.alt='';
  plan.draggable=false;
  plan.style.rotate=(-layout[index][3])+'rad';
  button.append(label,plan);
  button.setAttribute('aria-label',`Select movement ${index+1}: ${movement.englishName}`);
  button.dataset.evolved=String((histories[index+1]||[]).length>0);
  button.addEventListener('click',()=>{
    if(indexMode==='source'&&selected!==null){
      if(colliding||index===selected)return;
      selectSource(index);
      if(!beginEncounter(selected,index,'visitor'))ui.preview.textContent='Partner unavailable. Choose another.';
      return;
    }
    closeOverlappingPanels(observerUi.panel);
    observerUi.panel.hidden=false;
    enterObservation(index);
  });
  ui.indexGrid.append(button);
});
positionSpecimenMap();
movements.forEach((movement,index)=>observerUi.horse.add(new Option(`${String(index+1).padStart(2,'0')} · ${movement.englishName}`,String(index))));
document.querySelector('#observer-collision').addEventListener('click',()=>{
  if(observationIndex===null)return;
  openScene(observationIndex);
  openSpecimenIndex('source');

});
observerUi.close.addEventListener('click',()=>{
  if(observationIndex!==null)exitObservation();
  observerUi.panel.hidden=true;
});
observerUi.horse.addEventListener('change',()=>{
  if(observerUi.horse.value!=='')enterObservation(Number(observerUi.horse.value));
  else if(observationIndex!==null)exitObservation();
});
observerUi.next.addEventListener('click',()=>{
  if(observationIndex===null)return;
  for(let step=1;step<=32;step++){
    const next=(observationIndex+step)%32;
    if(horseVitals[next].deathAt===null&&actorsByScene[next]){enterObservation(next);return}
  }
});
observerUi.exit.addEventListener('click',()=>exitObservation());
observerUi.return.addEventListener('click',()=>{
  exitObservation();
  observerUi.panel.hidden=true;
  
  ui.indexToggle.focus({preventScroll:true});
});
function finishEncounter(a,b,origin,point,tone,trails){
  const result=artData.collisions[`${a+1}-${b+1}`],center=sceneGroundPoint(a);
  const imprint=tonePresets[tone].imprint;
  const record={b:b+1,time:Date.now(),trails,portrait:isPortrait(),pointOffset:point?[point.x-center.x,point.z-center.z]:undefined,origin,tone,imprint};
  (histories[a+1]??=[]).push(record);
  offspringHorses.refreshLineage(a,historyFor(a));
  const newborn=offspringHorses.spawn(a,b,point||collisionGroundPoint(a,b),historyFor(a),tone);
  if(newborn)record.childId=newborn.id;
  try{localStorage.setItem('art-collision-history-v1',JSON.stringify(histories))}catch(error){console.warn('Collision history could not be saved',error)}
  rebuildFlowers();
  updateOverviewMarker(a);
  colliding=false;
  if(origin==='visitor'&&observationIndex===null&&newborn?.root){
    birthFollow={root:newborn.root,subject:a,until:performance.now()+2800,returnOffset:camera.position.clone().sub(controls.target)};
    followFocusedHorse=false;
    const target=newborn.root.position.clone().add(new THREE.Vector3(0,.55,0));
    moveCamera(target,target.clone().add(new THREE.Vector3(5.2,4.8,7.4)),1100);
  }
  if(introDemoActive){
    if(newborn?.root){
      const target=newborn.root.position.clone().add(new THREE.Vector3(0,.55,0));
      moveCamera(target,target.clone().add(new THREE.Vector3(7.5,6,12.5)),650);
    }
    notes.guide.querySelector('span').textContent=`${result.englishName} has appeared. Open the journal to view the new specimen.`;
    setTimeout(()=>{
      if(stage.dataset.entry!=='closed')return;
      introDemoActive=false;
      stage.dataset.introEncounter='false';
      if(introFocusPose)moveCamera(introFocusPose.target,introFocusPose.position,950);
      setFieldNotesOpen(matchMedia('(min-width: 1200px)').matches);
    },2400);
  }
  if(selected===a){
    if(origin==='visitor')setHorseFocus(a,'subject',false);
    completedPair={a,b:b+1};
    ui.archive.classList.add('has-new-result');
    ui.archive.style.setProperty('--result-accent',markerColor(movements[b].basePalette));
    setTab('history',historyFor(a).length-1);
    previewCollision();
  }
  ui.count.textContent=`${String(collisionTotal()).padStart(2,'0')} ENCOUNTERS IN THIS FIELD`;
  window.collisionState={subject:a+1,source:b+1,result:result.englishName,history:historyFor(a).length,origin,tone};
  nextAutoAt=performance.now()+(origin==='field'?(selected===null?9000:14000):9000)+Math.random()*4000;
  renderFieldNotes();
  if(observationIndex===a||observationIndex===b)renderObservationHistory();
  notes.announcement.textContent=`${movements[a].englishName} met ${movements[b].englishName}. A new ${result.englishName} pixel horse emerged; the parent horses kept their original skins.`;
  if(notes.panel.hidden)notes.badge.textContent='•';
}
function recordOffspringContact(first,second,identity,point){
  const leftName=artData.collisions[`${first.a+1}-${first.b+1}`]?.englishName||movements[first.a].englishName;
  const rightName=artData.collisions[`${second.a+1}-${second.b+1}`]?.englishName||movements[second.a].englishName;
  offspringContacts.push({left:first.id.slice(0,4).toUpperCase(),right:second.id.slice(0,4).toUpperCase(),firstId:first.id,secondId:second.id,trails:[first.monitorTrail?.slice()||[],second.monitorTrail?.slice()||[]],portrait:isPortrait(),a:first.a,b:second.a,subject:identity.subject,source:identity.source,name:identity.name,leftName,rightName,time:Date.now(),point:[point.x,point.z]});
  try{localStorage.setItem('art-offspring-contacts-v1',JSON.stringify(offspringContacts))}catch(error){console.warn('Offspring contact log could not be saved',error)}
  scheduleFlowerUpdate();
  ui.count.textContent=`${String(collisionTotal()).padStart(2,'0')} ENCOUNTERS IN THIS FIELD`;
  renderFieldNotes();
  notes.announcement.textContent=`Two generated horses met. ${identity.name} is the newly defined skin; both horses are exchanging pigment.`;
  if(notes.panel.hidden)notes.badge.textContent='•';
}
function beginEncounter(a,b,origin='visitor'){
  if(colliding||a===b||!actorsByScene[a]||!actorsByScene[b]||horseVitals[a].deathAt!==null||horseVitals[b].deathAt!==null||!artData.collisions[`${a+1}-${b+1}`])return false;
  birthFollow=null;
  colliding=true;
  if(origin==='visitor')previewCollision();
  try{startHorseCollision(a,b,(point,tone,trails)=>finishEncounter(a,b,origin,point,tone,trails),origin)}
  catch(error){
    colliding=false;
    if(origin==='visitor')previewCollision();
    nextAutoAt=performance.now()+1200;
    console.warn('Encounter could not find a clear route',error);
    return false;
  }
  renderFieldNotes();
  return true;
}
function attemptAutoEncounter(){
  if(stage.dataset.entry!=='closed'||introDemoActive||!autoEnabled||colliding||document.hidden||actorsByScene.some(actor=>!actor)||roots.some(root=>!root)){
    nextAutoAt=performance.now()+1200;return false;
  }
  const candidates=[];
  for(let first=0;first<32;first++)for(let second=first+1;second<32;second++){
    if(horseVitals[first].deathAt!==null||horseVitals[second].deathAt!==null)continue;
    if(returningHorses.has(first)||returningHorses.has(second))continue;
    if(selected!==null&&first!==selected&&second!==selected)continue;
    const distance=actorsByScene[first].position.distanceTo(actorsByScene[second].position);
    if(distance<1.05||distance>4.5)continue;
    const toward=actorsByScene[second].position.clone().sub(actorsByScene[first].position).normalize();
    const convergence=horseRoutes[first].heading.dot(toward)-horseRoutes[second].heading.dot(toward);
    if(convergence<-.25&&distance>2.3)continue;
    const a=historyFor(first).length<=historyFor(second).length?first:second;
    const b=a===first?second:first;
    if(!artData.collisions[`${a+1}-${b+1}`])continue;
    const lastContact=[...historyFor(a).filter(entry=>entry.b===b+1),...historyFor(b).filter(entry=>entry.b===a+1)].reduce((latest,entry)=>Math.max(latest,entry.time||0),0);
    if(lastContact&&Date.now()-lastContact<45000)continue;
    const repeated=historyFor(a).filter(entry=>entry.b===b+1).length;
    candidates.push({a,b,score:distance+repeated*1.8+historyFor(a).length*.18-convergence*.55+Math.random()*.25});
  }
  candidates.sort((a,b)=>a.score-b.score);
  for(const candidate of candidates.slice(0,5))if(beginEncounter(candidate.a,candidate.b,'field')){
    nextAutoAt=Infinity;return true;
  }
  nextAutoAt=performance.now()+900;
  return false;
}
window.requestFieldEncounter=attemptAutoEncounter;
ui.collide.addEventListener('click',()=>{
  if(selected===null)return;
  beginEncounter(selected,Number(ui.select.value)-1,'visitor');
});
notes.toggle.addEventListener('click',()=>setFieldNotesOpen(notes.panel.hidden));
notes.close.addEventListener('click',()=>setFieldNotesOpen(false));
notes.logExpand.addEventListener('click',()=>{logExpanded=!logExpanded;renderFieldNotes()});
notes.filterButtons.forEach(button=>button.addEventListener('click',()=>{logFilter=button.dataset.logFilter;renderFieldNotes()}));
let sheetStartY=null;
notes.sheetHandle.addEventListener('pointerdown',event=>{sheetStartY=event.clientY});
notes.sheetHandle.addEventListener('pointerup',event=>{
  if(sheetStartY===null)return;
  const distance=sheetStartY-event.clientY;
  if(Math.abs(distance)>24){notes.panel.classList.toggle('is-expanded',distance>0);notes.sheetHandle.setAttribute('aria-expanded',String(distance>0));sheetStartY=null}
});
notes.sheetHandle.addEventListener('click',()=>{
  if(sheetStartY===null)return;
  notes.panel.classList.toggle('is-expanded');
  notes.sheetHandle.setAttribute('aria-expanded',String(notes.panel.classList.contains('is-expanded')));
  sheetStartY=null;
});
notes.auto.addEventListener('click',()=>{
  autoEnabled=!autoEnabled;
  try{localStorage.setItem('art-collision-auto-v1',String(autoEnabled))}catch{}
  nextAutoAt=autoEnabled?performance.now()+1800:Infinity;
  renderFieldNotes();
});
let resetArmedUntil=0;
notes.reset.addEventListener('click',()=>{
  if(performance.now()>resetArmedUntil){
    resetArmedUntil=performance.now()+6000;
    notes.reset.dataset.armed='true';
    notes.reset.textContent='Clear records & horses';
    notes.reset.setAttribute('aria-label','Confirm clearing encounter records and generated horses');
    notes.resetWarning.hidden=false;
    setTimeout(()=>{
      if(performance.now()>=resetArmedUntil&&notes.reset.dataset.armed==='true'){
        resetArmedUntil=0;notes.reset.dataset.armed='false';notes.reset.textContent='Reset field encounters';notes.reset.setAttribute('aria-label','Reset field encounters');notes.resetWarning.hidden=true;
      }
    },6100);
    return;
  }
  resetArmedUntil=0;
  if(focusedOffspring)showOverview();
  notes.reset.dataset.armed='false';
  notes.reset.textContent='Reset field encounters';notes.reset.setAttribute('aria-label','Reset field encounters');notes.resetWarning.hidden=true;
  autoEnabled=false;nextAutoAt=Infinity;
  try{localStorage.setItem('art-collision-auto-v1','false')}catch{}
  clearCollisionVisuals(collisionRun);collisionRun=null;colliding=false;
  parkedHorses.clear();returningHorses.clear();birthFollow=null;completedPair=null;
  offspringHorses.clearAll();
  focusedOffspring=null;stage.dataset.offspringFocus='false';
  for(const key of Object.keys(histories))delete histories[key];
  offspringContacts.length=0;
  try{localStorage.removeItem('art-collision-history-v1')}catch{}
  try{localStorage.removeItem('art-offspring-contacts-v1')}catch{}
  rebuildFlowers();
  for(let index=0;index<32;index++)updateOverviewMarker(index);
  window.collisionState=null;
  ui.count.textContent='00 ENCOUNTERS IN THIS FIELD';notes.badge.textContent='';
  if(selected!==null){ui.archive.classList.remove('has-new-result');setTab('movement');previewCollision()}
  renderFieldNotes();
  renderObservationHistory();
  notes.announcement.textContent='Collision records and generated horses cleared. The original horses keep their skins. Field paused.';
});
back.addEventListener('click',()=>showOverview());
window.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(!ui.index.hidden)closeIndex();
  else if(!ui.archive.hidden)ui.archive.hidden=true;
  else if(selected!==null||focusedOffspring)showOverview();
  else clearSceneHover();
});
const raycaster=new THREE.Raycaster();
let hoveredIndex=null;
let hoverInput='mouse';
let lastMousePosition=null;
let pickScheduled=false;
const hoverTransitions=new Set();
const hoverColor=new THREE.Color(0xd4d1ca);
function updateSceneHierarchy(){
  const source=Number(ui.select.value)-1;
  roots.forEach((root,index)=>{
    if(!root)return;
    const visible=visibleSceneRoot(index);
    if(!visible)return;
    visible.userData.quietTarget=selected!==null&&index!==selected&&index!==source&&index!==hoveredIndex?.7:0;
    hoverTransitions.add(index);
  });
}
function hitSceneAt(clientX,clientY,allowNearby=false){
  const rect=canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1),camera);
  const targets=roots.filter(root=>root?.visible);
  if(selected!==null){
    if(detailRoot)targets.push(detailRoot);
    if(horse?.visible)targets.push(horse);
    targets.push(...contextHorses.filter(context=>context.visible));
  }
  const hit=raycaster.intersectObjects(targets,true)[0];
  if(hit){
    let root=hit.object;
    while(root.parent&&root.userData.sceneIndex===undefined)root=root.parent;
    if(root.userData.sceneIndex!==undefined)return root.userData.sceneIndex;
  }
  if(!allowNearby)return null;
  let nearest=null;
  roots.forEach((root,index)=>{
    const visible=visibleSceneRoot(index);
    if(!visible?.visible)return;
    const center=sceneScreenData(visible);
    const distance=Math.hypot(clientX-rect.left-center.x,clientY-rect.top-center.y)/center.radius;
    if(distance<=1.15&&(!nearest||distance<nearest.distance))nearest={index,distance};
  });
  return nearest?.index??null;
}
function visibleSceneRoot(index){
  return selected===index&&detailRoot?.visible?detailRoot:roots[index];
}
function sceneScreenData(root){
  const world=root.getWorldPosition(new THREE.Vector3());
  world.y+=root.userData.dimensions.y*root.scale.y*.14;
  const projected=world.project(camera);
  const radiusWorld=Math.max(root.userData.dimensions.x,root.userData.dimensions.z)*root.scale.x*.5;
  const radius=Math.max(16,radiusWorld/camera.position.distanceTo(world)*canvas.clientHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))));
  return {x:(projected.x+1)*canvas.clientWidth/2,y:(1-projected.y)*canvas.clientHeight/2,radius};
}
function resetArchivePosition(){
  archiveManualPosition=null;
  archiveDrag=null;
  ui.archive.classList.remove('is-dragged','is-dragging');
  ui.archive.querySelector('.archive-top').classList.remove('is-dragging');
  ui.archive.style.removeProperty('--archive-x');
  ui.archive.style.removeProperty('--archive-y');
}
function positionArchive(){
  if(selected===null||ui.archive.hidden)return;
  const stageRect=stage.getBoundingClientRect();
  const headerBottom=fieldHeader.getBoundingClientRect().bottom-stageRect.top+12;
  const dockTop=stage.clientHeight-16;
  ui.archive.style.setProperty('--archive-fit-height',`${Math.max(100,dockTop-headerBottom)}px`);
  ui.archive.style.setProperty('--archive-dock-clearance',`${stage.clientHeight-dockTop}px`);
  const indexLeft=!ui.index.hidden&&stage.clientWidth>650?ui.index.getBoundingClientRect().left-stageRect.left-12:stage.clientWidth;
  if(archiveManualPosition){
    const {width,height}=ui.archive.getBoundingClientRect();
    const x=THREE.MathUtils.clamp(archiveManualPosition.x,12,Math.max(12,Math.min(stage.clientWidth,indexLeft)-width-12));
    const y=THREE.MathUtils.clamp(archiveManualPosition.y,headerBottom,Math.max(headerBottom,dockTop-height));
    archiveManualPosition={x,y};
    ui.archive.style.setProperty('--archive-x',`${Math.round(x)}px`);
    ui.archive.style.setProperty('--archive-y',`${Math.round(y)}px`);
    return;
  }
  if(stage.clientWidth<=650)return;
  const root=visibleSceneRoot(selected);
  if(!root)return;
  const center=sceneScreenData(root),canvasRect=canvas.getBoundingClientRect();
  const anchorX=canvasRect.left-stageRect.left+center.x;
  const anchorY=canvasRect.top-stageRect.top+center.y;
  const {width,height}=ui.archive.getBoundingClientRect();
  const gap=22,fieldLeft=canvasRect.left-stageRect.left,fieldRight=Math.min(fieldLeft+canvasRect.width,indexLeft);
  const minX=fieldLeft+16,maxX=Math.max(minX,fieldRight-width-16);
  const minY=headerBottom,maxY=Math.max(minY,dockTop-height);
  const roomRight=fieldRight-(anchorX+center.radius+gap);
  const roomLeft=anchorX-center.radius-gap-fieldLeft;
  if(archiveSide===null||Math.max(roomLeft,roomRight)<width||
    (archiveSide==='right'&&roomRight<width&&roomLeft>roomRight+24)||
    (archiveSide==='left'&&roomLeft<width&&roomRight>roomLeft+24))archiveSide=roomRight>=roomLeft?'right':'left';
  let x=archiveSide==='right'?anchorX+center.radius+gap:anchorX-center.radius-gap-width;
  x=THREE.MathUtils.clamp(x,minX,maxX);
  let y=THREE.MathUtils.clamp(anchorY-height*.4,minY,maxY);
  if(x<anchorX+center.radius&&x+width>anchorX-center.radius){
    const above=anchorY-center.radius-gap-height,below=anchorY+center.radius+gap;
    if(above>=minY||below+height<=dockTop)y=above>=minY?above:below;
  }
  y=THREE.MathUtils.clamp(y,minY,maxY);
  ui.archive.style.setProperty('--archive-x',`${Math.round(x)}px`);
  ui.archive.style.setProperty('--archive-y',`${Math.round(y)}px`);
}
function tooltipPosition(){
  if(hoveredIndex===null)return;
  const root=visibleSceneRoot(hoveredIndex);if(!root)return;
  const center=sceneScreenData(root),width=tooltip.element.offsetWidth,height=tooltip.element.offsetHeight;
  const gap=12,r=center.radius*(selected===null?1:1.2);
  const placements=[
    [center.x+r+gap,center.y-height/2],
    [center.x-r-gap-width,center.y-height/2],
    [center.x-width/2,center.y-r-gap-height],
    [center.x-width/2,center.y+r+gap],
    [center.x+r*.7+gap,center.y-r*.7-height],
    [center.x-r*.7-gap-width,center.y-r*.7-height]
  ];
  const minimumY=16;
  const obstacles=[fieldHeader,ui.archive,ui.dock,notes.panel,observerUi.panel].filter(element=>!element.hidden).map(element=>element.getBoundingClientRect());
  const neighbors=roots.map((other,index)=>index!==hoveredIndex&&other?.visible?sceneScreenData(other):null).filter(Boolean);
  if(detailRoot?.visible&&selected!==hoveredIndex)neighbors.push(sceneScreenData(detailRoot));
  let best=null;
  placements.forEach(([rawX,rawY],order)=>{
    const x=THREE.MathUtils.clamp(rawX,12,canvas.clientWidth-width-12);
    const y=THREE.MathUtils.clamp(rawY,minimumY,stage.clientHeight-height-12);
    let score=(Math.abs(x-rawX)+Math.abs(y-rawY))*4+order*.1;
    const focusX=THREE.MathUtils.clamp(center.x,x,x+width);
    const focusY=THREE.MathUtils.clamp(center.y,y,y+height);
    const focusDistance=Math.hypot(center.x-focusX,center.y-focusY);
    if(focusDistance<r)score+=300+(r-focusDistance)*8;
    for(const obstacle of obstacles){
      const overlapX=Math.max(0,Math.min(x+width,obstacle.right)-Math.max(x,obstacle.left));
      const overlapY=Math.max(0,Math.min(y+height,obstacle.bottom)-Math.max(y,obstacle.top));
      if(overlapX&&overlapY)score+=1000+overlapX*overlapY*2;
    }
    for(const neighbor of neighbors){
      const nearestX=THREE.MathUtils.clamp(neighbor.x,x,x+width);
      const nearestY=THREE.MathUtils.clamp(neighbor.y,y,y+height);
      const distance=Math.hypot(neighbor.x-nearestX,neighbor.y-nearestY);
      if(distance<neighbor.radius+5)score+=80+(neighbor.radius+5-distance)*4;
    }
    if(!best||score<best.score)best={x,y,score};
  });
  tooltip.element.style.transform=`translate3d(${Math.round(best.x)}px,${Math.round(best.y)}px,0)`;
  const endX=THREE.MathUtils.clamp(center.x,best.x,best.x+width);
  const endY=THREE.MathUtils.clamp(center.y,best.y,best.y+height);
  const angle=Math.atan2(endY-center.y,endX-center.x);
  const line=tooltip.leader.querySelector('line');
  line.setAttribute('x1',String(center.x+Math.cos(angle)*center.radius*1.02));
  line.setAttribute('y1',String(center.y+Math.sin(angle)*center.radius*1.02));
  line.setAttribute('x2',String(endX));
  line.setAttribute('y2',String(endY));
}
function updateHoverVisuals(delta){
  for(const index of hoverTransitions){
    const root=visibleSceneRoot(index);if(!root){hoverTransitions.delete(index);continue}
    const data=root.userData;
    data.hoverAmount=reducedMotion.matches||delta>=1?data.hoverTarget:THREE.MathUtils.damp(data.hoverAmount,data.hoverTarget,12,delta);
    if(Math.abs(data.hoverAmount-data.hoverTarget)<.01)data.hoverAmount=data.hoverTarget;
    data.quietAmount=reducedMotion.matches||delta>=1?data.quietTarget:THREE.MathUtils.damp(data.quietAmount??0,data.quietTarget??0,7,delta);
    if(Math.abs(data.quietAmount-data.quietTarget)<.01)data.quietAmount=data.quietTarget;
    const amount=data.hoverAmount;
    root.scale.copy(data.baseScale).multiplyScalar(ARCHITECTURE_SCALE*(isPortrait()?.82:1)*(1+amount*.09));
    root.position.y=amount*.12;
    const isSource=index===Number(ui.select.value)-1&&selected!==null;
    data.outline.visible=amount>0||selected===index||isSource;
    data.outline.material.opacity=selected===index?.55+amount*.23:isSource?.65+amount*.13:amount*.76;
    data.surfaceMaterials.forEach(({material,emissive,intensity})=>{
      if(!emissive)return;
      material.emissive.copy(emissive).lerp(hoverColor,Math.max(amount*.13,data.quietAmount*.8));
      material.emissiveIntensity=intensity+amount*.08+data.quietAmount*.12;
    });
    if(amount===data.hoverTarget&&data.quietAmount===data.quietTarget)hoverTransitions.delete(index);
  }
}
function setSceneHover(index,input='mouse'){
  if(index===hoveredIndex){
    if(index!==null)tooltipPosition();
    return;
  }
  if(hoveredIndex!==null&&visibleSceneRoot(hoveredIndex)){
    visibleSceneRoot(hoveredIndex).userData.hoverTarget=0;
    hoverTransitions.add(hoveredIndex);
  }
  hoveredIndex=index;
  updateSceneHierarchy();
  hoverInput=input;
  canvas.classList.toggle('is-hovering',index!==null);
  tooltip.element.classList.toggle('is-visible',index!==null);
  tooltip.element.classList.toggle('is-detail',selected!==null);
  tooltip.leader.classList.toggle('is-visible',index!==null);
  tooltip.element.setAttribute('aria-hidden',String(index===null));
  if(index===null)return;
  const root=visibleSceneRoot(index),movement=movements[index],history=historyFor(index);
  root.userData.hoverTarget=1;
  hoverTransitions.add(index);
  tooltip.number.textContent=selected===null?`ORIGINAL / ${String(index+1).padStart(2,'0')}`:`${String(index+1).padStart(2,'0')} / 32`;
  tooltip.history.textContent=history.length?`${history.length} COLLISION${history.length===1?'':'S'}`:'';
  tooltip.english.textContent=movement.englishName;
  tooltip.detail.textContent=selected===null?`${englishPeriod(movement.period)} · ${movementCopy(movement).origin}`:index===selected?'SUBJECT A':index===Number(ui.select.value)-1?'SOURCE B':'AVAILABLE AS SOURCE B';
  tooltip.palette.replaceChildren(...movement.basePalette.map(color=>{
    const swatch=document.createElement('i');swatch.style.backgroundColor=color;return swatch;
  }));
  tooltipPosition();
}
function clearSceneHover(immediate=false){
  setSceneHover(null);
  if(immediate)updateHoverVisuals(1);
}
function refreshMouseHover(){
  if(!lastMousePosition||!ui.index.hidden||canvas.classList.contains('is-dragging'))return;
  setSceneHover(hitSceneAt(lastMousePosition.x,lastMousePosition.y),'mouse');
}
let pointerStart=null;
canvas.addEventListener('pointerdown',event=>{pointerStart={x:event.clientX,y:event.clientY,type:event.pointerType}});
canvas.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch')return;
  lastMousePosition={x:event.clientX,y:event.clientY};
  if(pickScheduled)return;
  pickScheduled=true;
  requestAnimationFrame(()=>{pickScheduled=false;refreshMouseHover()});
});
canvas.addEventListener('pointerleave',event=>{
  if(event.pointerType==='touch')return;
  lastMousePosition=null;
  if(hoverInput==='mouse')clearSceneHover();
});
canvas.addEventListener('pointercancel',()=>{pointerStart=null});
canvas.addEventListener('pointerup',event=>{
  const start=pointerStart;
  pointerStart=null;
  if(!start||event.button!==0||Math.hypot(event.clientX-start.x,event.clientY-start.y)>5)return;
  if(selected!==null){
    const next=hitSceneAt(event.clientX,event.clientY,event.pointerType==='touch');
    if(next!==null){
      if(event.pointerType==='touch'&&hoveredIndex!==next){setSceneHover(next,'touch');return}
      if(next!==selected){openScene(next);return}
      ui.archive.hidden=false;positionArchive();return;
    }
    const rect=canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
    if(horse&&raycaster.intersectObject(horse,true).length){ui.archive.hidden=false;positionArchive()}
    else ui.archive.hidden=true;
    return;
  }
  const index=hitSceneAt(event.clientX,event.clientY,event.pointerType==='touch');
  if(index===null){clearSceneHover();return}
  if(event.pointerType==='touch'&&hoveredIndex!==index){setSceneHover(index,'touch');return}
  openScene(index);
});
canvas.addEventListener('keydown',event=>{
  let next=hoveredIndex??selected??0;
  if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(next+1)%32;
  else if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(next+31)%32;
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=31;
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();if(roots[next])openScene(next);return}
  else return;
  event.preventDefault();
  if(visibleSceneRoot(next))setSceneHover(next,'keyboard');
});
canvas.addEventListener('blur',()=>{if(hoverInput==='keyboard')clearSceneHover()});
function resetView(smooth=false,duration=680,entryScale=1){
  if(selected!==null){openScene(selected);return}
  const target=isPortrait()?new THREE.Vector3(-.4,-.1,0):new THREE.Vector3(0,-.9,0);
  const position=(isPortrait()?new THREE.Vector3(5.2,56,46):new THREE.Vector3(15.9,23,28.9)).multiplyScalar(2.5*(canvas.clientWidth<stage.clientWidth&&selected===null?1.21:1));
  if(canvas.clientWidth<stage.clientWidth&&!isPortrait()){
    const shift=new THREE.Vector3(-2.2,0,0);
    target.add(shift);position.add(shift);
  }
  if(entryScale!==1)position.sub(target).multiplyScalar(entryScale).add(target);
  if(smooth){moveCamera(target,position,duration);return}
  cameraTransition=null;
  camera.position.copy(position);controls.target.copy(target);
  controls.update();
}
canvas.addEventListener('dblclick',()=>{if(observationIndex!==null)exitObservation();else if(focusedOffspring)showOverview();else resetView()});
function positionSpecimenMap(){
  const points=movements.map((_,index)=>scenePosition(index));
  const xs=points.map(point=>point[0]), zs=points.map(point=>point[1]);
  const left=Math.min(...xs), top=Math.min(...zs);
  const width=Math.max(...xs)-left, depth=Math.max(...zs)-top;
  Array.from(ui.indexGrid.children).forEach((button,index)=>{
    const [x,z]=points[index];
    button.style.left=(8+84*(x-left)/width)+'%';
    button.style.top=(10+81*(z-top)/depth)+'%';
  });
}
function resize(){
  positionSpecimenMap();
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const switched=lastPortrait!==undefined&&lastPortrait!==isPortrait();
  if(switched&&collisionRun&&observationIndex===null){clearCollisionVisuals(collisionRun);collisionRun=null;colliding=false;if(selected!==null)previewCollision();renderFieldNotes()}
  if(w<=650&&observationIndex!==null&&!notes.panel.hidden)setFieldNotesOpen(false);
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  roots.forEach((root,index)=>root&&placeScene(root,index));
  offspringHorses.reconcilePositions();
  repositionResourceSites();
  renderer.shadowMap.needsUpdate=true;
  if(selected!==null){
    if(detailRoot)placeScene(detailRoot,selected);
  }
  if(switched){returningHorses.clear();parkedHorses.clear()}
  updateContextHorses();
  if(switched)rebuildFlowers();
  updateSceneHierarchy();
  const source=Number(ui.select.value)-1;
  if(selected!==null&&source>=0)showSourceConnection(selected,source);
  if(lastPortrait!==isPortrait()&&observationIndex===null)resetView();
  positionArchive();
  if(switched)renderFieldNotes();
  lastPortrait=isPortrait();
  render();
}
window.addEventListener('resize',resize);resize();
const clock=new THREE.Clock();
const horseBounds=new THREE.Box3(),horseCenter=new THREE.Vector3();
Object.defineProperty(window,'sceneDiagnostics',{get:()=>{
  if(horseModel){horse.updateMatrixWorld(true);horseBounds.setFromObject(horseModel,true);horseBounds.getCenter(horseCenter)}
  return {selected:selected===null?null:selected+1,source:Number(ui.select.value)||null,hovered:hoveredIndex===null?null:hoveredIndex+1,hoverAmount:hoveredIndex===null?0:visibleSceneRoot(hoveredIndex)?.userData.hoverAmount,platformScreen:selected===null?null:sceneScreenData(visibleSceneRoot(selected)),horsePosition:horse?.position.toArray(),horseCenter:horseCenter.toArray(),horseMinY:horseBounds.min.y,ground:horse?.position.y,anchor:(detailRoot||roots[selected])?.userData.anchor?.toArray(),horseScreen:horseCenter.clone().project(camera).toArray(),visibleScenes:roots.filter(root=>root?.visible).length,nearbyHorses:contextHorses.filter(context=>context.visible).length,horsesVisible:actorsByScene.filter(actor=>actor?.visible).length,horseScaleRange:[Math.min(...actorsByScene.filter(Boolean).map(actor=>actor.scale.x)),Math.max(...actorsByScene.filter(Boolean).map(actor=>actor.scale.x))],flowers:flowerCount,collisionActive:Boolean(collisionRun),collisionPair:collisionRun?[collisionRun.a+1,collisionRun.b+1]:null};
}});
Object.defineProperty(window,'horseField',{get:()=>actorsByScene.map(actor=>actor&&({position:actor.position.toArray(),rotation:actor.rotation.y,scale:actor.scale.x,worldHeight:actor.scale.y*actor.userData.height,sceneIndex:actor.userData.sceneIndex,forwardAngle:actor.userData.forwardAngle,noseReach:actor.userData.noseReach,modelName:actor.userData.model.children[0]?.name}))});
Object.defineProperty(window,'observationDiagnostics',{get:()=>({active:observationIndex!==null,index:observationIndex===null?null:observationIndex+1,shot:observationShot,camera:camera.position.toArray(),lookAt:controls.target.toArray(),horse:observationIndex===null?null:actorsByScene[observationIndex]?.position.toArray(),orbiting:observationOrbiting,intent:observationIndex===null?null:horseVitals[observationIndex].intent,health:observationIndex===null?null:horseVitals[observationIndex].health,stamina:observationIndex===null?null:horseVitals[observationIndex].stamina,resource:observationIndex===null?null:horseVitals[observationIndex].resource})});
Object.defineProperty(window,'horseRoutesDebug',{get:()=>horseRoutes.map(route=>route&&({from:route.from.toArray(),to:route.to.toArray(),progress:route.progress,speed:route.speed,length:route.from.distanceTo(route.to)}))});
Object.defineProperty(window,'horseForwardAngle',{get:()=>horse?.userData.forwardAngle});
Object.defineProperty(window,'horseRigDebug',{get:()=>horse&&({noseReach:horse.userData.noseReach,headReach:horse.userData.headReach,height:HORSE_WORLD_HEIGHT})});
Object.defineProperty(window,'collisionAnimationDebug',{get:()=>collisionRun&&({elapsed:collisionRun.elapsed,duration:collisionRun.duration,turnDuration:collisionRun.turnDuration,approachDuration:collisionRun.approachDuration,touchDuration:collisionRun.touchDuration,contactA:collisionRun.contactA.toArray(),contactB:collisionRun.contactB.toArray(),pathA:collisionRun.pathA.map(point=>point.toArray()),pathB:collisionRun.pathB.map(point=>point.toArray()),point:collisionRun.point.toArray()})});
Object.defineProperty(window,'mapLayout',{get:()=>layout.map(([, ,weight],index)=>({position:sceneGroundPoint(index).toArray(),radius:sceneRadius(index),weight}))});
Object.defineProperty(window,'parkedHorseField',{get:()=>[...parkedHorses].map(([index,data])=>({index:index+1,subject:data.subject+1,position:parkedPosition(data).toArray()}))});
window.probeCollisionRoute=(a,b)=>{
  const first=actorsByScene[a-1],second=actorsByScene[b-1];
  const {contactA,contactB}=collisionSite(a-1,b-1,first,second);
  return [routeAroundPlatforms(first.position,contactA,a-1,b-1).length,routeAroundPlatforms(second.position,contactB,a-1,b-1).length];
};
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const entryTransitionCanvas=document.querySelector('#entry-transition');
const playEntryTransition=createEntryTransition(entryTransitionCanvas,reducedMotion);
resetView(false,680,1.38);
function setEntryStep(step,scale){
  if(stage.dataset.entry!=='open'||step===entryCover.dataset.step)return;
  const nextButton=step==='start'?entryStart:entryEnter;
  playEntryTransition(()=>{
    entryCover.dataset.step=step;
    for(const panel of entryCover.querySelectorAll('[data-entry-step]')){
      const active=panel.dataset.entryStep===step;
      panel.inert=!active;
      panel.setAttribute('aria-hidden',String(!active));
    }
    resetView(true,1450,scale);
  },()=>nextButton.focus({preventScroll:true}));
}
entryStart.addEventListener('click',()=>{
  if(entryStart.disabled||stage.dataset.entry!=='open'||!entryTransitionCanvas.hidden)return;
  setEntryStep('intro',1.08);
});
entryStart.disabled=false;
entryReady.textContent='Begin when you are ready';
entryLoadNote.textContent='The field is loading in the background. You can read the introduction now.';
entrySkip.hidden=!introSeen;
document.querySelector('#entry-back-start').addEventListener('click',()=>setEntryStep('start',1.38));
function startIntroEncounter(){
  const candidates=[];
  for(let a=0;a<32;a++)for(let b=a+1;b<32;b++){
    const first=actorsByScene[a],second=actorsByScene[b];
    if(!first||!second||!artData.collisions[`${a+1}-${b+1}`])continue;
    const distance=first.position.distanceTo(second.position);
    if(distance<1.4||distance>8)continue;
    const center=first.position.clone().add(second.position).multiplyScalar(.5);
    candidates.push({a,b,center,score:center.length()*.35+Math.abs(distance-3.2)});
  }
  candidates.sort((first,second)=>first.score-second.score);
  for(const candidate of candidates.slice(0,16)){
    if(!beginEncounter(candidate.a,candidate.b,'field'))continue;
    introDemoActive=true;
    stage.dataset.introEncounter='true';
    setFieldNotesOpen(false);
    notes.guide.hidden=false;
    const target=candidate.center.clone().setY(.65);
    const direction=new THREE.Vector3(7,10,17).normalize();
    const position=target.clone().addScaledVector(direction,isPortrait()?32:23);
    introFocusPose={target,position};
    moveCamera(target,position,850);
    if(!reducedMotion.matches){
      collisionRun.turnDuration=.25;
      collisionRun.approachDuration=1.4;
      collisionRun.touchDuration=.45;
      collisionRun.settleDuration=.25;
      collisionRun.duration=2.35;
    }
    renderFieldNotes();
    return;
  }
  stage.dataset.introEncounter='false';
  notes.guide.hidden=true;
  resetView(true,950);
}
function enterField(){
  if(stage.dataset.entry!=='open'||entryEnter.disabled)return;
  playEntryTransition(()=>{
    stage.dataset.entry='closed';
    entryEnter.disabled=true;
    entryCover.hidden=true;
    try{localStorage.setItem('art-collision-intro-seen-v1','true')}catch{}
    renderer.shadowMap.needsUpdate=true;
    if(!introSeen&&collisionTotal()===0){
      setFieldNotesOpen(false);
      setTimeout(startIntroEncounter,200);
    }else resetView(!reducedMotion.matches,950,1);
  },()=>canvas.focus({preventScroll:true}));
}
entryEnter.addEventListener('click',enterField);
entrySkip.addEventListener('click',enterField);
document.querySelector('#field-view-all').addEventListener('click',()=>{
  introDemoActive=false;
  notes.guide.hidden=true;
  stage.dataset.introEncounter='false';
  resetView(true,950);
  setFieldNotesOpen(matchMedia('(min-width: 1200px)').matches);
});
setFieldNotesOpen(matchMedia('(min-width: 1100px)').matches);
renderFieldNotes();
function animate(){
  requestAnimationFrame(animate);
  const delta=Math.min(clock.getDelta(),.05);
  if(!reducedMotion.matches)contextMixers.forEach(mixer=>mixer.update(delta));
  if(collisionRun){
    collisionRun.elapsed+=delta*tonePresets[collisionRun.tone].pace;
    const progress=Math.round(Math.min(100,collisionRun.elapsed/(collisionRun.duration||1)*100));
    if(progress!==lastFieldProgress){notes.progress.style.width=`${progress}%`;lastFieldProgress=progress}
  }
  updateHorseMotion(delta);
  updateCollisionVisuals();
  if(!notes.panel.hidden&&!logExpanded)updateContactRoute(collisionRun,movements);
  offspringHorses.update(delta);
  updateHorseVitals(delta);
  if(performance.now()>=nextAutoAt)attemptAutoEncounter();
  if(sourceConnection){
    const age=(performance.now()-sourceConnectionStarted)/1000;
    if(age>2.8)clearSourceConnection();
    else sourceConnection.material.opacity=reducedMotion.matches?.42:.48*Math.min(1,(2.8-age)/.8);
  }
  if(observationIndex!==null)updateObservationCamera(delta);
  else if(cameraTransition){
    const t=Math.min(1,(performance.now()-cameraTransition.start)/cameraTransition.duration);
    const eased=t*t*(3-2*t);
    controls.target.lerpVectors(cameraTransition.fromTarget,cameraTransition.target,eased);
    camera.position.lerpVectors(cameraTransition.fromPosition,cameraTransition.position,eased);
    if(t===1)cameraTransition=null;
  }else if(birthFollow&&observationIndex===null&&selected===birthFollow.subject){
    if(performance.now()>=birthFollow.until){
      const target=horseCameraTarget(birthFollow.subject);
      const offset=birthFollow.returnOffset;
      birthFollow=null;followFocusedHorse=true;
      moveCamera(target,target.clone().add(offset),1100);
    }else{
      const target=birthFollow.root.position.clone().add(new THREE.Vector3(0,.55,0));
      const shift=target.sub(controls.target).multiplyScalar(Math.min(1,delta*2));
      controls.target.add(shift);camera.position.add(shift);
    }
  }else if(focusedOffspring&&!canvas.classList.contains('is-dragging')){
    const target=focusedOffspring.root.position.clone().add(new THREE.Vector3(0,.55,0));
    const shift=target.sub(controls.target).multiplyScalar(Math.min(1,delta*2));
    controls.target.add(shift);camera.position.add(shift);
  }else if(followFocusedHorse&&focusedHorseIndex!==null&&!collisionRun&&actorsByScene[focusedHorseIndex]&&!canvas.classList.contains('is-dragging')){
    const target=horseCameraTarget(focusedHorseIndex);
    const shift=target.sub(controls.target).multiplyScalar(Math.min(1,delta*1.8));
    controls.target.add(shift);camera.position.add(shift);
  }
  const cameraChanged=controls.update();
  if(observationIndex!==null)positionObservationMarker();
  if(!ui.archive.hidden)archiveFluid?.draw(performance.now(),reducedMotion.matches);
  if(!ui.archive.hidden&&(cameraChanged||cameraTransition))positionArchive();
  updateHorseFocus(delta);
  const hoverAnimating=hoverTransitions.size>0;
  if(hoverAnimating)updateHoverVisuals(delta);
  if((cameraChanged||hoverAnimating)&&hoveredIndex!==null)tooltipPosition();
  render();
}
animate();

// Export the current original skins for the specimen sheet. This renderer is
// created only on demand and never changes the live field or its camera.
window.renderOriginalHorseCutout=(number)=>{
  const actor=actorsByScene[number-1];
  if(!actor)throw new Error(`Original horse ${number} has not loaded`);
  const savedPosition=actor.position.clone(),savedRotation=actor.rotation.y,savedVisibility=actor.visible;
  const savedParent=actor.parent;
  const portraitScene=new THREE.Scene();
  const exportRenderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  exportRenderer.setPixelRatio(1);
  exportRenderer.setSize(1200,720);
  exportRenderer.outputColorSpace=renderer.outputColorSpace;
  exportRenderer.toneMapping=renderer.toneMapping;
  exportRenderer.toneMappingExposure=renderer.toneMappingExposure;
  exportRenderer.setClearColor(0xffffff,0);
  try{
    scene.traverse(object=>{if(object.isLight)portraitScene.add(object.clone())});
    savedParent.remove(actor);
    portraitScene.add(actor);
    actor.visible=true;
    actor.position.set(0,0,0);
    actor.rotation.y=0;
    actor.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(actor,true);
    const center=bounds.getCenter(new THREE.Vector3());
    const size=bounds.getSize(new THREE.Vector3());
    const aspect=1200/720;
    const frameHeight=Math.max(size.y*1.38,Math.max(size.x,size.z)*1.25/aspect);
    const portraitCamera=new THREE.OrthographicCamera(-frameHeight*aspect/2,frameHeight*aspect/2,frameHeight/2,-frameHeight/2,.1,100);
    const direction=actor.userData.forwardAngle;
    portraitCamera.position.set(center.x-Math.cos(direction)*12,center.y+size.y*.08,center.z+Math.sin(direction)*12);
    portraitCamera.lookAt(center);
    portraitCamera.updateProjectionMatrix();
    exportRenderer.render(portraitScene,portraitCamera);
    return exportRenderer.domElement.toDataURL('image/png');
  }finally{
    actor.position.copy(savedPosition);
    actor.rotation.y=savedRotation;
    actor.visible=savedVisibility;
    portraitScene.remove(actor);
    savedParent.add(actor);
    exportRenderer.dispose();
  }
};
