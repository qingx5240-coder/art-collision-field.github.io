import * as THREE from 'three';

const canvas = document.querySelector('#entry-diagram-canvas');
if (canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf4, 0xd0bed5, 2.1));
  const light = new THREE.DirectionalLight(0xfff5e6, 2.15);
  light.position.set(-3, 7, 5);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, {left:-6, right:6, top:4, bottom:-4, far:20});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.radius = 3;
  light.shadow.normalBias = .014;
  scene.add(light);

  const palette = Object.fromEntries(Object.entries({
    ivory:0xf4e6d7, gold:0xefd292, pink:0xdcb5cb, lilac:0xc2b4db,
    steel:0xa7b0d2, mint:0x9fc5b9, water:0xa6cad7
  }).map(([name,color])=>[name,new THREE.MeshStandardMaterial({color,roughness:.54})]));

  function mesh(group, geometry, tone, x, y, z) {
    const object = new THREE.Mesh(geometry, palette[tone]);
    object.position.set(x,y,z);
    object.castShadow = object.receiveShadow = true;
    group.add(object);
    return object;
  }
  function box(group, w,h,d, tone,x,y,z) {
    return mesh(group,new THREE.BoxGeometry(w,h,d),tone,x,y,z);
  }
  function column(group, r,h,tone,x,y,z) {
    return mesh(group,new THREE.CylinderGeometry(r,r,h,24),tone,x,y,z);
  }
  function arch(group, radius, height, depth, tone, x,z) {
    const shape = new THREE.Shape();
    const inner = radius - .18;
    shape.moveTo(-radius,0);
    shape.lineTo(-radius,height);
    shape.absarc(0,height,radius,Math.PI,0,true);
    shape.lineTo(radius,0);
    shape.lineTo(inner,0);
    shape.lineTo(inner,height);
    shape.absarc(0,height,inner,0,Math.PI,false);
    shape.lineTo(-inner,0);
    shape.closePath();
    mesh(group,new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.024,bevelSize:.024,bevelSegments:2,curveSegments:20}),tone,x,.16,z);
  }
  function beam(group, from, to, tone, width=.038) {
    const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to);
    const delta=b.clone().sub(a), middle=a.addScaledVector(delta,.5);
    const piece=box(group,width,delta.length(),width,tone,middle.x,middle.y,middle.z);
    piece.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,delta.normalize());
  }
  function stairs(group,x,z,tone) {
    for(let i=0;i<5;i++)box(group,.5,.075*(i+1),.7-.12*i,tone,x,.16+.0375*(i+1),z-.055*i);
  }
  function classical(group,x,z) {
    arch(group,.57,.63,.19,'gold',x,z);
    for(const dx of [-.68,.68]){
      column(group,.075,.61,'ivory',x+dx,.465,z+.38);
      for(const y of [.19,.75])column(group,.108,.075,'ivory',x+dx,y,z+.38);
    }
  }
  function tower(group,x,z) {
    const corners=[[-.29,-.29],[.29,-.29],[.29,.29],[-.29,.29]];
    for(const [dx,dz] of corners)beam(group,[x+dx,.16,z+dz],[x+dx,1.88,z+dz],'steel',.058);
    for(let level=0;level<3;level++){
      const y=.2+level*.46;
      corners.forEach(([dx,dz],i)=>{
        const [nx,nz]=corners[(i+1)%4];
        beam(group,[x+dx,y,z+dz],[x+nx,y,z+nz],'steel');
        beam(group,[x+dx,y,z+dz],[x+nx,y+.46,z+nz],'steel');
        beam(group,[x+nx,y,z+nz],[x+dx,y+.46,z+dz],'steel');
      });
    }
    box(group,.63,.48,.62,'pink',x,1.61,z);
    const window=column(group,.12,.024,'water',x,1.62,z+.32);
    window.rotation.x=Math.PI/2;
    corners.forEach(([dx,dz],i)=>{
      const [nx,nz]=corners[(i+1)%4];
      beam(group,[x+dx,1.86,z+dz],[x+dx,2.22,z+dz],'gold');
      beam(group,[x+dx,2.22,z+dz],[x+nx,2.22,z+nz],'gold');
    });
    box(group,.43,.4,.43,'mint',x+.48,.98,z+.38);
    column(group,.036,1.54,'lilac',x+.64,.94,z-.36);
    for(const y of [.55,1.1,1.67])column(group,.096,.055,'lilac',x+.64,y,z-.36);
  }

  const specimens=[];
  for(let index=0;index<3;index++){
    const group=new THREE.Group();
    group.rotation.y=-.32;
    if(index===2)group.scale.setScalar(1.08);
    column(group,1.16,.13,index===1?'mint':'pink',0,.089,0);
    column(group,1.135,.03,'ivory',0,.158,0);
    if(index===0){
      classical(group,-.11,-.18);
      arch(group,.42,.44,.12,'pink',.46,-.46);
      stairs(group,.38,.54,'lilac');
    }else if(index===1){
      tower(group,-.13,-.22);
      arch(group,.34,.35,.14,'mint',-.57,.43);
    }else{
      tower(group,.15,-.48);
      classical(group,-.27,.03);
      stairs(group,.65,.44,'lilac');
      const pool=column(group,.35,.024,'water',-.12,.19,.69);
      pool.scale.z=.68;
    }
    scene.add(group);
    specimens.push(group);
  }

  const ground=new THREE.Mesh(new THREE.PlaneGeometry(15,8),new THREE.ShadowMaterial({color:0x6b546c,opacity:.22}));
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=true;
  scene.add(ground);

  const camera=new THREE.OrthographicCamera(-4.5,4.5,2,-2,.1,30);
  camera.position.set(0,5.1,8);
  camera.lookAt(0,.94,0);
  function draw(){
    const {clientWidth:width,clientHeight:height}=canvas;
    if(!width||!height)return;
    renderer.setSize(width,height,false);
    const aspect=width/height;
    camera.top=Math.max(1.88,4.5/aspect);
    camera.bottom=-camera.top;
    camera.right=camera.top*aspect;
    camera.left=-camera.right;
    specimens.forEach((specimen,index)=>{
      specimen.position.x=(index-1)*camera.right*2/3;
    });
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  new ResizeObserver(draw).observe(canvas);
  draw();
}
