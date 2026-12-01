import * as THREE from 'three';

const point=new THREE.Vector3();
const inside=(x,y,z,box)=>x>=box.min[0]&&x<=box.max[0]&&y>=box.min[1]&&y<=box.max[1]&&z>=box.min[2]&&z<=box.max[2];
const moduleFillColor=new THREE.Color(0xffdf9c);
const worldUp=new THREE.Vector3(0,1,0);
const moduleLightDirection=new THREE.Vector3(-96,132,72).normalize();

function addModuleFill(shader,lightPosition,lightCenter){
  shader.uniforms.moduleFillColor={value:moduleFillColor};
  shader.uniforms.moduleLightPosition={value:lightPosition};
  shader.uniforms.moduleLightCenter={value:lightCenter};
  shader.vertexShader=shader.vertexShader
    .replace('#include <common>',`
      #include <common>
      uniform vec3 moduleLightPosition, moduleLightCenter;
      varying vec3 vModuleLightOffset;
    `)
    .replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 lightView = (modelViewMatrix * vec4(moduleLightPosition, 1.)).xyz;
      float reach = length(mat3(modelViewMatrix) * (moduleLightPosition - moduleLightCenter));
      vModuleLightOffset = (lightView - mvPosition.xyz) / max(reach, .001);
    `);
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`
      #include <common>
      uniform vec3 moduleFillColor;
      varying vec3 vModuleLightOffset;
    `)
    .replace('#include <lights_fragment_end>',`
      IncidentLight moduleFill;
      moduleFill.color = moduleFillColor * (6.0 / (0.8 + dot(vModuleLightOffset, vModuleLightOffset)));
      moduleFill.direction = normalize(vModuleLightOffset);
      moduleFill.visible = true;
      RE_Direct(moduleFill, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      irradiance += moduleFillColor * 0.72;
      #include <lights_fragment_end>
    `);
}

function surfaceMaterial(source,role,lightPosition,lightCenter){
  const material=source.clone();
  material.side=THREE.DoubleSide;
  material.roughness=role===0?.88:role===2?.34:.52;
  if(role===2){material.transparent=true;material.opacity=Math.min(source.opacity??1,.8);material.depthWrite=false}
  if(material.isMeshStandardMaterial)material.onBeforeCompile=shader=>addModuleFill(shader,lightPosition,lightCenter);
  material.userData.surfaceRole=role;
  return material;
}

export function composeScene(model,index,spec,placementYaw=0){
  model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model),center=box.getCenter(new THREE.Vector3());
  const lampHeight=box.max.y-center.y+.45*spec.diameter;
  const lamp=moduleLightDirection.clone().applyAxisAngle(worldUp,-placementYaw)
    .multiplyScalar(lampHeight/moduleLightDirection.y).add(center);
  const materials=[];
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const geometry=mesh.geometry,position=geometry.attributes.position,indices=geometry.index;
    if(!indices)return;
    const world=new Float32Array(position.count*3);
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      world.set([point.x,point.y,point.z],i*3);
    }
    const groups=[[],[],[]];
    for(let i=0;i<indices.count;i+=3){
      const ids=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
      const x=(world[ids[0]*3]+world[ids[1]*3]+world[ids[2]*3])/3;
      const y=(world[ids[0]*3+1]+world[ids[1]*3+1]+world[ids[2]*3+1])/3;
      const z=(world[ids[0]*3+2]+world[ids[1]*3+2]+world[ids[2]*3+2])/3;
      let role=y<spec.floor+spec.diameter*.027?0:1;
      if(role===1&&spec.glassBoxes.some(box=>inside(x,y,z,box)))role=2;
      groups[role].push(...ids);
    }
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(groups.flat()),1));
    geometry.clearGroups();let offset=0;
    groups.forEach((group,role)=>{if(group.length){geometry.addGroup(offset,group.length,role);offset+=group.length}});
    const source=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    const localLamp=mesh.worldToLocal(lamp.clone()),localCenter=mesh.worldToLocal(center.clone());
    mesh.material=[0,1,2].map(role=>surfaceMaterial(source,role,localLamp,localCenter));
    materials.push(...mesh.material);
    mesh.castShadow=true;mesh.receiveShadow=true;
  });
  model.position.sub(center);model.position.y-=box.min.y-center.y;
  const ground=spec.openArea.y-spec.min[1];
  const ringPoints=[];
  for(let i=0;i<128;i++){const angle=i/128*Math.PI*2;ringPoints.push(new THREE.Vector3(center.x+Math.cos(angle)*spec.diameter*.475,spec.floor+.008*spec.diameter,center.z+Math.sin(angle)*spec.diameter*.475))}
  const outline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPoints),new THREE.LineBasicMaterial({color:0xa4afc2,transparent:true,opacity:.55,depthWrite:false}));
  outline.visible=false;model.add(outline);
  const anchor=new THREE.Vector3(spec.openArea.x-center.x,ground,spec.openArea.z-center.z);
  model.userData={...model.userData,anchor,outline};
  return {materials,size:box.getSize(new THREE.Vector3()),anchor,outline};
}
