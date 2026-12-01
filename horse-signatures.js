// Original, procedural studies of the 32 visual languages in the supplied workbook.
// These marks are not reproductions of the artworks; each borrows a formal cue.
const S=1024;
const rng=seed=>()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
const pick=(r,colors)=>colors[Math.floor(r()*colors.length)];
function poly(c,points,fill=true){c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();fill?c.fill():c.stroke()}
function line(c,x,y,xx,yy,w,color){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke()}
function disc(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
function wash(c,x,y,r,color){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color+'a8');g.addColorStop(.55,color+'55');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)}
function wave(c,y,amp,period,color,width=7){c.strokeStyle=color;c.lineWidth=width;c.beginPath();for(let x=-20;x<=S+20;x+=12){const yy=y+Math.sin(x/period)*amp;x===-20?c.moveTo(x,yy):c.lineTo(x,yy)}c.stroke()}
function loop(c,r,n,fn){for(let i=0;i<n;i++)fn(r()*S,r()*S,i)}

export function paintSignature(ctx,movement,size){
  const n=movement.number,p=movement.basePalette,r=rng(n*47231),c=ctx;
  c.save();c.scale(size/S,size/S);c.lineCap='round';c.lineJoin='round';
  // Keep the material translucent; broad forms use lower opacity, fine marks higher.
  c.globalAlpha=.68;
  switch(n){
    case 1: // Matisse: liberated, non-natural color islands.
      loop(c,r,21,(x,y,i)=>{c.fillStyle=p[i%4];poly(c,[[x-80,y-40],[x+45,y-85],[x+95,y+15],[x+10,y+80],[x-90,y+42]])});break;
    case 2: // Cubism: overlapping muted facets and divided viewpoints.
      loop(c,r,45,(x,y,i)=>{c.fillStyle=p[i%4];poly(c,[[x-110,y+55],[x-20,y-90],[x+95,y-55],[x+35,y+95]]);line(c,x-35,y-55,x+70,y+60,3,p[1])});break;
    case 3: // Surrealism: precise fragments suspended in dissolving space.
      loop(c,r,13,(x,y,i)=>{wash(c,x,y,130,p[i%4]);disc(c,x+26,y-20,13,p[(i+1)%4]);line(c,x+26,y-6,x+26,y+75,2,p[0])});break;
    case 4: // Dada: cut-paper blocks, chance and interruption.
      loop(c,r,25,(x,y,i)=>{c.save();c.translate(x,y);c.rotate((r()-.5)*1.4);c.fillStyle=p[i%4];c.fillRect(-70,-23,140,46);line(c,-43,0,44,0,4,p[(i+1)%4]);c.restore()});break;
    case 5: // Futurism: successive diagonal trajectories.
      loop(c,r,37,(x,y,i)=>{const len=65+r()*180;line(c,x,y,x+len,y-len*.44,4+i%4*3,p[i%4])});break;
    case 6: // Kirchner: crooked, short, emphatic strokes.
      loop(c,r,43,(x,y,i)=>{line(c,x-40,y+35,x,y-45,9,p[i%4]);line(c,x,y-45,x+50,y+24,7,p[(i+1)%4])});break;
    case 7: // Action painting: all-over loops and descending drips.
      loop(c,r,68,(x,y,i)=>{line(c,x,y,x+(r()-.5)*190,y+(r()-.5)*150,2+i%5,p[i%4]);if(i%3===0)line(c,x,y,x+7,y+70+r()*160,3,p[(i+1)%4])});break;
    case 8: // Monet: short, airy broken light.
      c.globalAlpha=.42;loop(c,r,280,(x,y,i)=>line(c,x,y,x+9+r()*24,y-4-r()*8,3+r()*4,p[i%4]));break;
    case 9: // La Grande Jatte: complementary dots suggest lawn, water and sun without hard bands.
      c.globalAlpha=.76;for(let y=18;y<S;y+=23)for(let x=18;x<S;x+=23){
        const water=Math.sin(x/135)+Math.cos(y/110)>.35;
        const colors=water?[p[2],p[0],p[3],'#79628C']:[p[1],p[0],p[3],'#79628C'];
        disc(c,x+(r()-.5)*9,y+(r()-.5)*9,3+r()*4,colors[Math.floor(r()*colors.length)]);
      }break;
    case 10: // El Lissitzky: the red wedge and black construction bars.
      loop(c,r,12,(x,y)=>{c.fillStyle=p[0];poly(c,[[x-120,y+70],[x+140,y-30],[x-120,y-60]]);line(c,x-90,y+100,x+160,y+100,13,p[1])});break;
    case 11: // Malevich: few planes separated by generous empty space.
      c.globalAlpha=.8;[[180,180,190,190,2],[660,230,170,170,1],[430,710,260,140,3]].forEach(([x,y,w,h,k])=>{c.fillStyle=p[k];c.fillRect(x,y,w,h)});break;
    case 12: // Mondrian: rectilinear partitions, primary accent cells.
      c.globalAlpha=.63;[180,420,695,865].forEach(x=>line(c,x,0,x,S,12,p[1]));[190,540,790].forEach(y=>line(c,0,y,S,y,12,p[1]));[[180,190,240,350,1],[695,0,170,190,2],[0,790,180,234,3]].forEach(([x,y,w,h,k])=>{c.fillStyle=p[k];c.fillRect(x,y,w,h)});break;
    case 13: // A user-directed monochrome blue interpretation: form through value, never hue.
      c.globalAlpha=.85;for(let y=80;y<980;y+=220)for(let x=80;x<980;x+=220){
        c.fillStyle=p[1];c.fillRect(x,y,90,90);
        disc(c,x+145,y+42,46,p[2]);
        c.fillStyle=p[3];poly(c,[[x+65,y+165],[x+185,y+165],[x+125,y+68]]);
        line(c,x,y+190,x+190,y+190,9,p[1]);
      }break;
    case 14: // Metabolism: attached, replaceable cells.
      c.globalAlpha=.58;for(let y=75;y<960;y+=155)for(let x=70;x<960;x+=160){c.strokeStyle=p[1];c.lineWidth=6;c.strokeRect(x,y,112,102);disc(c,x+56,y+51,26,p[3]);line(c,x+112,y+50,x+160,y+50,6,p[2])}break;
    case 15: // Art Nouveau: a continuous vine and leaf rhythm.
      c.globalAlpha=.55;for(let j=0;j<5;j++){const ox=j*230;for(let y=0;y<S;y+=15){const x=ox+100+Math.sin(y/90+j)*42;line(c,x,y,x+Math.cos(y/90+j)*2,y+15,5,p[0]);if(y%90<15){c.fillStyle=p[1];c.beginPath();c.ellipse(x+30,y,32,11,-.5,0,Math.PI*2);c.fill()}}}break;
    case 16: // Art Deco: concentric fans, measured metallic rays.
      c.globalAlpha=.64;for(const [x,y] of [[220,730],[760,330]])for(let rad=110;rad<430;rad+=65){c.strokeStyle=p[1];c.lineWidth=7;c.beginPath();c.arc(x,y,rad,Math.PI,Math.PI*2);c.stroke();for(let a=0;a<=8;a++){const t=Math.PI+a*Math.PI/8;line(c,x,y,x+Math.cos(t)*rad,y+Math.sin(t)*rad,2,p[2])}}break;
    case 17: // Neoclassicism: quiet stone bands and exact contours.
      c.globalAlpha=.36;for(let y=110;y<S;y+=240){c.fillStyle=p[1];c.fillRect(0,y,S,55);line(c,0,y,1024,y,4,p[3]);line(c,0,y+55,1024,y+55,3,p[3])}break;
    case 18: // Baroque: concentrated dark-to-gold illumination.
      c.globalAlpha=.52;loop(c,r,18,(x,y,i)=>{wash(c,x,y,120,p[i%4]);c.strokeStyle=p[1];c.lineWidth=4;c.beginPath();c.arc(x,y,35+r()*85,.2,4.9);c.stroke()});break;
    case 19: // Rococo: airy shell scrolls and pastel flecks.
      c.globalAlpha=.4;loop(c,r,31,(x,y,i)=>{c.strokeStyle=p[i%4];c.lineWidth=6;c.beginPath();c.arc(x,y,20+r()*45,0,5.2);c.stroke();disc(c,x+25,y+25,5,p[(i+1)%4])});break;
    case 20: // Restore the earlier floating discs and translucent color fields.
      c.globalAlpha=.38;
      loop(c,r,25,(x,y,i)=>{
        const radius=36+r()*105;
        disc(c,x,y,radius,p[(i+1)%3]);
        c.globalAlpha=.32;
        disc(c,x+radius*.16,y-radius*.12,radius*.47,p[(i+2)%3]);
        c.globalAlpha=.38;
      });
      c.globalAlpha=.3;
      loop(c,r,12,(x,y,i)=>{c.save();c.translate(x,y);c.rotate((r()-.5)*1.3);c.fillStyle=p[i%3];c.fillRect(-125,-13,250,26);c.restore()});
      break;
    case 21: // Riley: optical compression toward the center.
      c.globalAlpha=.8;for(let j=0;j<53;j++){const x=j*20;const squeeze=1-.72*Math.exp(-(((x-512)/150)**2));line(c,x,50,x+Math.sin(j*.55)*33,970,2+10*squeeze,p[j%2])}break;
    case 22: // Judd: nearly empty field, one repeated industrial stack.
      c.globalAlpha=.58;for(let y=80;y<970;y+=145){c.fillStyle=p[1];c.fillRect(340,y,330,65);c.fillStyle=p[2];c.fillRect(350,y+12,310,42)}break;
    case 23: // Schapiro: saturated patchwork at different scales.
      c.globalAlpha=.62;loop(c,r,100,(x,y,i)=>{c.fillStyle=p[i%4];c.fillRect(x,y,30+r()*95,20+r()*90);if(i%4===0){c.strokeStyle=p[(i+1)%4];c.lineWidth=4;c.strokeRect(x+8,y+8,50,50)}});break;
    case 24: // Kruger: borrowed graphic frames and deliberate offsets.
      c.globalAlpha=.64;loop(c,r,16,(x,y,i)=>{c.fillStyle=p[i%4];c.fillRect(x-70,y-28,180,65);c.fillStyle=p[0];c.fillRect(x-57,y-15,150,39);line(c,x-90,y+48,x+130,y+48,6,p[1])});break;
    case 25: // Hokusai: indigo crest and small white spray.
      c.globalAlpha=.61;for(let y=90;y<1070;y+=105)wave(c,y,30,70,p[0],14);loop(c,r,90,(x,y)=>{if(r()>.5)disc(c,x,y,2+r()*5,p[2])});break;
    case 26: // Ink: restrained wet-to-dry brush with unpainted ground.
      c.globalAlpha=.49;loop(c,r,27,(x,y,i)=>{wash(c,x,y,65+r()*85,p[i%4]);line(c,x-30,y+60,x+35,y-70,3+r()*12,p[1])});break;
    case 27: // Superflat: crisp, even fields and repeated character-like circles.
      c.globalAlpha=.75;for(let y=85;y<S;y+=220)for(let x=85;x<S;x+=205){disc(c,x,y,68,p[(x+y)%4]);disc(c,x-22,y-11,13,p[3]);disc(c,x+22,y-11,13,p[3]);line(c,x-28,y+29,x+28,y+29,5,p[1])}break;
    case 28: // Memphis: playful squiggles, stripes and scattered geometry.
      c.globalAlpha=.75;loop(c,r,54,(x,y,i)=>{if(i%3===0)disc(c,x,y,12+r()*22,p[i%4]);else if(i%3===1){c.fillStyle=p[i%4];poly(c,[[x,y-25],[x+28,y+27],[x-26,y+19]])}else wave(c,y,12,24,p[i%4],5)});break;
    case 29: // Neo Brutalism: a few unapologetic hard-edge blocks.
      c.globalAlpha=.7;loop(c,r,18,(x,y,i)=>{c.fillStyle=p[i%4];c.fillRect(x-80,y-55,150+r()*90,60+r()*80);c.strokeStyle=p[1];c.lineWidth=12;c.strokeRect(x-80,y-55,150,100)});break;
    case 30: // Carson: distressed lines, torn offsets and misregistration.
      c.globalAlpha=.6;loop(c,r,105,(x,y,i)=>{line(c,x,y,x+10+r()*95,y+(r()-.5)*35,1+r()*7,p[i%4]);if(i%7===0){c.fillStyle=p[0];c.fillRect(x,y,35,15)}});break;
    case 31: // Contemporary uncanny: domestic smoothness interrupted by liquid ovals.
      c.globalAlpha=.47;loop(c,r,17,(x,y,i)=>{wash(c,x,y,85+r()*85,p[i%4]);c.strokeStyle=p[1];c.lineWidth=3;c.beginPath();c.ellipse(x+45,y-25,55,95,.45,0,Math.PI*2);c.stroke()});break;
    case 32: // Aqua / Y2K: rounded translucent controls and specular rims.
      c.globalAlpha=.57;for(let y=80;y<980;y+=210)for(let x=70;x<980;x+=210){c.fillStyle=p[(x+y)%4];c.beginPath();c.roundRect(x,y,150,90,42);c.fill();c.strokeStyle='#ffffff';c.lineWidth=7;c.stroke();line(c,x+23,y+17,x+125,y+17,5,'#ffffff')}break;
  }
  c.restore();
}
