import * as THREE from 'three';
import {paintSignature} from './horse-signatures.js';

const SIZE = 1024;
export function createHorseArtTexture(size=SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  return texture;
}
export const horseArtTexture = createHorseArtTexture();

function random(seed) {
  let value = seed >>> 0;
  return () => ((value = (1664525 * value + 1013904223) >>> 0) / 4294967296);
}

function polygon(ctx,points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

function layer(ctx, palette, rule, seed, strength, wash, size) {
  const next = random(seed);
  ctx.save();
  ctx.scale(size / SIZE, size / SIZE);
  const featured = palette.find(color => {
    const values = color.match(/[a-f\d]{2}/gi)?.map(value => parseInt(value, 16)) || [];
    return values.length === 3 && Math.max(...values) - Math.min(...values) > 85;
  }) || palette[0];
  ctx.globalAlpha = strength * wash;
  ctx.fillStyle = featured;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.globalAlpha = strength;
  for (let i = 0; i < 74; i++) {
    const x = 80 + next() * 864;
    const y = 80 + next() * 864;
    const size = 25 + next() * 105;
    ctx.fillStyle = palette[i % palette.length] || '#b4a8a4';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 4 + next() * 14;
    if (rule === 'shards') {
      polygon(ctx,[[x - size, y + size * .6], [x + size * .8, y - size], [x + size, y + size]]);
    } else if (rule === 'blocks' || rule === 'grid' || rule === 'dominant') {
      ctx.fillRect(x - size / 2, y - size / 2, size * (rule === 'dominant' ? 2 : 1), size * .72);
      if (rule === 'grid') ctx.strokeRect(x - size, y - size, size * 2, size * 2);
    } else if (rule === 'repeat') {
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();ctx.arc(x + j * 16, y, size * .16, 0, Math.PI * 2);ctx.fill();
      }
    } else if (rule === 'invert') {
      ctx.save();ctx.translate(x, y);ctx.rotate(-.55);ctx.fillRect(-size, -size * .16, size * 2, size * .32);ctx.restore();
    } else if (rule === 'seep' || rule === 'cover') {
      const radius = size * (rule === 'cover' ? 1.6 : 1.1);
      ctx.beginPath();ctx.ellipse(x, y, radius, radius * .55, next() * Math.PI, 0, Math.PI * 2);ctx.fill();
    } else {
      ctx.beginPath();ctx.arc(x, y, size * .42, 0, Math.PI * 2);ctx.fill();
    }
  }
  ctx.restore();
}

function watercolorWash(ctx, palette, seed, strength, size) {
  const next=random(seed);
  ctx.save();
  ctx.scale(size / SIZE, size / SIZE);
  for(let i=0;i<15;i++){
    const x=-90+next()*1204;
    const y=-90+next()*1204;
    const radius=150+next()*270;
    const color=palette[i%palette.length]||'#d2b5d7';
    const gradient=ctx.createRadialGradient(x,y,0,x,y,radius);
    gradient.addColorStop(0,`${color}ba`);
    gradient.addColorStop(.48,`${color}58`);
    gradient.addColorStop(1,`${color}00`);
    ctx.globalAlpha=strength*(.45+next()*.55);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((next()-.5)*1.7);
    ctx.scale(1,.48+next()*.55);
    ctx.translate(-x,-y);
    ctx.fillStyle=gradient;
    ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
    ctx.restore();
  }
  ctx.restore();
}

export function paintHorse(movement, history, data, texture=horseArtTexture) {
  const visibleHistory=history.slice(-5);
  const canvas=texture.image;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const marks=document.createElement('canvas');
  marks.width=marks.height=canvas.width;
  const markContext=marks.getContext('2d');
  layer(markContext, movement.basePalette, movement.originalRule, movement.number * 971, .58, .26, canvas.width);
  visibleHistory.forEach((entry, index) => {
    const result = data.collisions[`${movement.number}-${entry.b}`];
    const imprint=Math.min(1.32,Math.max(.58,Number(entry.imprint)||1));
    if (result) layer(markContext, data.movements[entry.b - 1].basePalette, result.rule, movement.number * 65537 + entry.b * 251 + index * 701, Math.min(.72,.56*imprint), Math.min(.65,.45*imprint), canvas.width);
  });
  ctx.save();
  ctx.filter=`blur(${Math.max(5,Math.round(canvas.width*.032))}px)`;
  ctx.drawImage(marks,0,0);
  ctx.restore();
  watercolorWash(ctx,movement.basePalette,movement.number*4127,.62,canvas.width);
  visibleHistory.forEach((entry,index)=>{
    const source=data.movements[entry.b-1];
    if(source)watercolorWash(ctx,source.basePalette,movement.number*7919+entry.b*353+index*47,Math.min(.68,.34*(Number(entry.imprint)||1)),canvas.width);
  });
  // The movement remains legible after new collision pigments settle beneath it.
  paintSignature(ctx,movement,canvas.width);
  texture.needsUpdate = true;
}
