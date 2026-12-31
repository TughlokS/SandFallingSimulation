async (W, H, names, ms, src) => {
  const [{ World }, { step }, { colorOf }, { BY_KEY, ELEMENTS }] = await Promise.all(['sim/world','sim/step','render/renderer','elements'].map(f => import(`${src}/${f}.js`)));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; canvas.style.cssText='position:fixed;left:0;top:0;width:100%;z-index:9999'; document.body.append(canvas);
  const gl = canvas.getContext('webgl2', { alpha:false, antialias:false, powerPreference:'high-performance' });
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw gl.getShaderInfoLog(o);return o;};
  const p=gl.createProgram(); gl.attachShader(p,sh(gl.VERTEX_SHADER,`#version 300 es
void main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0,1);}`)); gl.attachShader(p,sh(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float; precision highp int; precision highp usampler2D; precision highp isampler2D;
uniform usampler2D cells, shade; uniform isampler2D life; uniform sampler2D temp, pal; uniform uint frame; uniform int H; out vec4 o;
uint hash(uvec2 q){uint h=q.x*1664525u+q.y*1013904223u+frame*2654435769u;h^=h>>15;h*=2246822519u;h^=h>>13;return h>>27;}
vec3 heat(float t,float a,float b){return vec3(clamp((t-a)/(b-a),0.,1.));}
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); q.y=H-1-q.y; int t=int(texelFetch(cells,q,0).r); if(t==0){o=vec4(7,7,8,255)/255.;return;}
 int s=int(texelFetch(shade,q,0).r), l=int(texelFetch(life,q,0).r); float d=texelFetch(temp,q,0).r; float f=float(hash(uvec2(q)));
 vec3 c=texelFetch(pal,ivec2(s,t),0).rgb*255.;
 if(t==11||t==21){float g=max(float(s)-floor(f*.5),0.)*.7;c=t==11?mix(vec3(95,35,35),vec3(270,235,65),clamp((d-740.)/510.,0.,1.))-g:mix(vec3(220,110,40),vec3(280,245,170),clamp((d-1000.)/650.,0.,1.))-g;}
 else if(t==4){c=l>80?vec3(255,235.+f,90.+f):l>40?vec3(255,95.+f,f*.5):vec3(145.+f,10.+f,10);}
 else if(t==13||t==8){c+=f-12.; if(t==13&&l<0)c=mod(f,16.)>=8.?vec3(255):vec3(255,150,60);}
 else if(t==7||t==19){c=mix(vec3(7,7,8),c,clamp(float(l)/200.,.08,.8));}
 else if(d>450.)c=mix(c,vec3(255,60,20),clamp((d-450.)/550.,0.,1.));
 o=vec4(c/255.,1);}`)); gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw gl.getProgramInfoLog(p); gl.useProgram(p); gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  const tex=(u,name,i,f,ty,w,h)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,i,w,h);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.uniform1i(gl.getUniformLocation(p,name),u);return a=>{gl.activeTexture(gl.TEXTURE0+u);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,f,ty,a);};};
  const up=[tex(0,'cells',gl.R8UI,gl.RED_INTEGER,gl.UNSIGNED_BYTE,W,H),tex(1,'shade',gl.R8UI,gl.RED_INTEGER,gl.UNSIGNED_BYTE,W,H),tex(2,'life',gl.R16I,gl.RED_INTEGER,gl.SHORT,W,H),tex(3,'temp',gl.R32F,gl.RED,gl.FLOAT,W,H)];
  const pal=new Uint8Array(new Int32Array(32*32).map((_,i)=>(i&31)<30&&ELEMENTS.some(e=>e.id===i>>5)?colorOf(i>>5,i&31):0).buffer); tex(4,'pal',gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,32,32)(pal);
  gl.uniform1i(gl.getUniformLocation(p,'H'),H); const fr=gl.getUniformLocation(p,'frame'); gl.viewport(0,0,W,H);
  const out=[]; const dbg=gl.getExtension('WEBGL_debug_renderer_info'); out.push(dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'?');
  const px=new Uint8Array(4);
  for (const name of names) { const [key,q]=name.split(':'), w=new World(W,H,5); for (let y=0,i=0;y<H;y++) for (let x=0;x<W;x++,i++) if (+q===1||w.rand()<+q) w.paint(i,x,y,BY_KEY[key].id);
    let cpu=0,all=0,n=0; for(let i=0;i<6;i++) step(w); const t0=performance.now();
    while(performance.now()-t0<ms){ const a=performance.now(); up[0](w.cells);up[1](w.shade);up[2](w.life);up[3](w.temp); gl.uniform1ui(fr,n); gl.drawArrays(gl.TRIANGLES,0,3); gl.flush(); const b=performance.now(); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); const c=performance.now(); if(n>2){cpu+=b-a;all+=c-a;} n++; await new Promise(r=>requestAnimationFrame(r)); }
    out.push(`${name} cpu ${(cpu/(n-3)).toFixed(2)} until done ${(all/(n-3)).toFixed(2)} n ${n}`); }
  window.__glc=canvas; return out; }
