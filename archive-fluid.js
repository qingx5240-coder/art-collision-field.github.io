// A small transparent pigment layer that sits inside the frosted archive glass.
export function createArchiveFluid(canvas){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,powerPreference:'low-power'});
  if(!gl)return null;
  const vertexSource=`
    attribute vec2 aPosition;
    varying vec2 vUv;
    void main(){
      vUv=(aPosition+1.0)*0.5;
      gl_Position=vec4(aPosition,0.0,1.0);
    }`;
  const fragmentSource=`
    precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec3 uColorC;

    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),
                 mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);
    }
    float fbm(vec2 p){
      float value=0.0,weight=0.5;
      for(int i=0;i<4;i++){
        value+=weight*noise(p);
        p=p*2.03+vec2(2.4,1.7);
        weight*=0.5;
      }
      return value;
    }
    float pigment(vec2 p,vec2 center,vec2 radius,float seed){
      float irregular=(fbm(p*5.2+vec2(seed,uTime*0.09))-0.5)*0.42;
      float edge=length((p-center)/radius)+irregular;
      return 1.0-smoothstep(0.48,1.16,edge);
    }
    void main(){
      vec2 uv=vUv;
      float t=uTime*0.42;
      vec2 flow=vec2(fbm(uv*2.8+vec2(t*0.42,-t*0.23)),
                     fbm(uv*2.7+vec2(5.8-t*0.27,t*0.34)));
      vec2 p=uv+0.29*(flow-0.5);
      float a=pigment(p,vec2(0.19+0.13*sin(t*0.64),0.76+0.09*cos(t*0.47)),vec2(0.45,0.42),1.3);
      float b=pigment(p,vec2(0.77+0.11*cos(t*0.52),0.55+0.15*sin(t*0.61)),vec2(0.43,0.48),5.6);
      float c=pigment(p,vec2(0.46+0.17*sin(t*0.39+1.4),0.18+0.08*cos(t*0.66)),vec2(0.54,0.35),9.2);
      float sum=a+b+c;
      vec3 color=(a*uColorA+b*uColorB+c*uColorC)/(sum+0.001);
      float opacity=min(0.42,sum*0.32);
      gl_FragColor=vec4(color,opacity);
    }`;
  function compile(type,source){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      console.warn('Archive fluid shader:',gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }
  const vertex=compile(gl.VERTEX_SHADER,vertexSource);
  const fragment=compile(gl.FRAGMENT_SHADER,fragmentSource);
  if(!vertex||!fragment)return null;
  const program=gl.createProgram();
  gl.attachShader(program,vertex);
  gl.attachShader(program,fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    console.warn('Archive fluid program:',gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'aPosition');
  const timeLocation=gl.getUniformLocation(program,'uTime');
  const colorLocations=['uColorA','uColorB','uColorC'].map(name=>gl.getUniformLocation(program,name));
  let colors=[new Float32Array([.91,.63,.66]),new Float32Array([.7,.75,.93]),new Float32Array([.91,.78,.59])];
  let lastFrame=-Infinity,dirty=true;
  function pastel(hex){
    const value=parseInt(String(hex).replace('#',''),16);
    if(!Number.isFinite(value))return new Float32Array([.8,.75,.82]);
    return new Float32Array([16,8,0].map(shift=>.68+.32*((value>>shift)&255)/255));
  }
  return {
    setPalette(palette){
      colors=[pastel(palette[0]),pastel(palette[1]||palette[0]),pastel(palette[2]||palette[0])];
      dirty=true;
    },
    draw(now,freeze=false){
      const width=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.25)));
      const height=Math.max(1,Math.round(canvas.clientHeight*Math.min(devicePixelRatio,1.25)));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;dirty=true}
      if(freeze&&!dirty)return;
      if(!freeze&&!dirty&&now-lastFrame<33)return;
      gl.viewport(0,0,width,height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
      gl.uniform1f(timeLocation,freeze?0:now/1000);
      colorLocations.forEach((location,index)=>gl.uniform3fv(location,colors[index]));
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      lastFrame=now;
      dirty=false;
    }
  };
}
