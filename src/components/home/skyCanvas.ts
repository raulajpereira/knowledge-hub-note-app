import type { Cond, Wx, WxHour } from '@/lib/weather';

// The real-time sky of the weather banner (WebGL): sun, moon and stars at
// their place for the hour, clouds by cover, rain by intensity, lightning.
// Drawn at 70% of the size and ~30 fps; stops off-screen, in a hidden tab and
// under the open popup. Without a graphics card it is not used at all: the
// CSS sky (weatherArt) stays.

/** Hour of the solar day (7.85 = sunrise, 17.3 = sunset), cloud cover, rain, storm (0–1). */
export type SkyState = [hour: number, cloud: number, rain: number, storm: number];

const COVER: Record<Cond, [number, number, number]> = {
  clear: [0.08, 0, 0],
  fair: [0.26, 0, 0],
  partly: [0.42, 0, 0],
  cloudy: [0.82, 0, 0],
  fog: [0.86, 0.12, 0],
  lightrain: [0.88, 0.32, 0],
  showers: [0.74, 0.42, 0],
  rain: [0.94, 0.66, 0.05],
  heavyrain: [1, 0.95, 0.3],
  sleet: [0.92, 0.35, 0],
  snow: [0.92, 0, 0],
  storm: [1, 1, 1],
};
const RISE = 7.85;
const SET = 17.3;

/** Where the sun is at an instant: 0 = sunrise, 1 = sunset, on the shader's own day. */
function solarHour(ms: number, wx: Wx): number {
  const days = wx.days.filter((d) => d.sunrise && d.sunset);
  const d = days.find((x) => ms < Date.parse(x.sunset!) + 6 * 3600_000) ?? days[0];
  if (!d) return 12;
  const r = Date.parse(d.sunrise!);
  const s = Date.parse(d.sunset!);
  return RISE + ((ms - r) / (s - r)) * (SET - RISE);
}

/** The sky at `pos` hours from now (between two hours: a blend of both). */
export function skyAt(wx: Wx, hours: WxHour[], pos: number, nowMs: number): SkyState {
  const i = Math.min(hours.length - 1, Math.max(0, Math.floor(pos)));
  const k = pos - i;
  const a = COVER[pos < 0.02 ? wx.now.cond : (hours[i]?.cond ?? wx.now.cond)];
  const b = COVER[hours[Math.min(hours.length - 1, i + 1)]?.cond ?? wx.now.cond];
  const mix = (n: 0 | 1 | 2) => a[n] + (b[n] - a[n]) * k;
  return [solarHour(nowMs + pos * 3600_000, wx), mix(0), mix(1), mix(2)];
}

const FRAG = `precision highp float;
#define STEPS 46.
uniform vec2 R; uniform float T,H,C,W,S,G; uniform sampler2D N;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return v;}
// clouds: a layer of real volume (flat base, billowing tops), walked through by each ray.
// 3D noise from one texture: g holds the same values shifted, so one read gives two heights
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);vec2 v=(i.xy+vec2(37.,17.)*i.z)+f.xy;vec2 g=texture2D(N,(v+.5)/256.).yx;return mix(g.x,g.y,f.z);}
const float LO=1.;
float cld(vec3 p,float fine){
 float th=mix(.62,.95,C);float h=(p.y-LO)/th;if(h<0.||h>1.)return 0.;
 vec3 q=p*vec3(1.05,1.25,1.05)+vec3(T*.011*(1.+W),0.,T*.005);
 float big=n3(q*.62+vec3(3.1,0.,7.7));
 float cover=mix(.13,1.07,pow(C,.85));float k=big*.42-(1.02-cover*.62)-h*h*mix(.34,.1,C);
 if(k+.76<0.)return 0.;                          // nothing here: skip the detail
 float f=.5*n3(q*1.55);f+=.25*n3(q*3.2+1.7);f+=.125*n3(q*6.5+4.1);
 if(fine>.5){f+=.08*n3(q*13.1-vec3(0.,T*.03,0.));f+=.05*n3(q*27.+2.3);f-=.017;}else f+=.048;
 return clamp((f*.78+k)*mix(8.5,4.2,C),0.,1.)*smoothstep(0.,.07,h)*smoothstep(1.,.8,h);
}
void main(){
 vec2 uv=gl_FragCoord.xy/R;float as=R.x/R.y;vec2 p=vec2(uv.x*as,uv.y);
 float d=(H-7.85)/9.45;float el=sin(3.14159*clamp(d,-.35,1.35));float day=smoothstep(-.22,.3,el);float dusk=exp(-el*el*9.)*(1.-C*.55);
 float nw=smoothstep(1.4,1.,as);vec2 sun=vec2(mix(mix(.46,.78,nw),mix(.61,.9,nw),clamp(d,0.,1.))*as,.34+max(el,-.4)*.5);
 vec3 top=mix(vec3(.022,.04,.115),vec3(.07,.21,.46),day),hor=mix(vec3(.085,.13,.28),vec3(.42,.6,.78),day);
 float y=pow(clamp(uv.y,0.,1.),.75);vec3 sky=mix(hor,top,y);
 float sd=distance(p,sun);
 sky=mix(sky,mix(vec3(.95,.42,.2),vec3(.42,.2,.42),y),dusk*.62*exp(-abs(p.x-sun.x)*.55));
 float cv=smoothstep(.55,.78,C);dusk*=1.-cv;float cs=smoothstep(.25,1.,C);sky=mix(sky,mix(vec3(.03,.035,.06),vec3(.36,.42,.5),day)*mix(1.,.62,S+W*.5),cs*.75);
 float nt=1.-day;vec2 g=p*34.;vec2 id=floor(g);float r=h1(id);vec2 o=vec2(h1(id+7.),h1(id+13.))*.7+.15;
 float st=step(.86,r)*smoothstep(.09+.05*h1(id+3.),0.,length(fract(g)-o))*(.55+.45*sin(T*(1.+r*3.)+r*90.));
 sky+=st*smoothstep(.35,.95,nt)*vec3(.9,.95,1.)*(1.-cs);
 vec3 sc=mix(vec3(1.,.62,.32),vec3(1.,.95,.82),smoothstep(0.,.6,el));float up=smoothstep(-.02,.1,el);
 sky+=sc*up*(.55*exp(-sd*4.2)+.22*exp(-sd*1.5))*(1.-cs*.75);
 float di=smoothstep(.062,.05,sd)*up*(1.-cv);sky=mix(sky,mix(sc,vec3(1.),.6)*2.6,di);sky+=sc*up*(1.-cv)*(.9*exp(-sd*13.)+.05/(sd*9.+.25)*.6);
 vec2 mp=vec2(mix(.57,.86,nw)*as,mix(.8,.9,nw));float md=distance(p,mp);float nv=smoothstep(.55,.95,nt)*(1.-cv);float mo=smoothstep(.062,.058,md);float sh=smoothstep(.02,-.05,distance(p,mp+vec2(-.03,.012))-.052);
 vec3 mc=vec3(.95,.93,.86)*(.72+.35*fbm(p*22.));sky+=nv*vec3(.5,.56,.7)*(.4*exp(-md*4.5)+.3*exp(-md*14.));sky=mix(sky,mix(mc*1.3,sky,sh*.94),mo*nv);
 vec3 rd=normalize(vec3((uv.x-.5)*as*1.05,uv.y*.7+.1,1.15));
 float th=mix(.62,.95,C);vec3 L=normalize(vec3((sun.x-.5*as)*.8-.5,.32+max(el,0.)*.85,-.35));
 vec3 sunC=mix(vec3(.24,.28,.4),mix(vec3(1.,.97,.9)*1.32,vec3(1.5,.74,.36),clamp(dusk*1.2,0.,1.)),day)*mix(1.,.42,max(cs*.7,max(S,W*.6)));
 vec3 ambT=mix(vec3(.05,.065,.12),mix(vec3(.6,.7,.86),vec3(.42,.36,.52),dusk),day)*mix(1.,.86,cs)*mix(1.,.6,max(S,W*.4));
 vec3 ambB=mix(vec3(.022,.028,.055),mix(vec3(.34,.41,.53),vec3(.25,.19,.31),dusk),day)*mix(1.,.55,max(S,W*.45));
 float t0=LO/rd.y,t1=min((LO+th)/rd.y,t0+3.6);float dt=(t1-t0)/STEPS;
 float t=t0+dt*h1(gl_FragCoord.xy*.731);
 float tr=1.;vec3 acc=vec3(0.);float far=0.;
 float silver=exp(-sd*3.2)*up;
 for(int i=0;i<int(STEPS);i++){
  if(tr<.03)break;vec3 w=rd*t;
  float d=cld(w,step(t,6.));
  if(d>.012){
   float s1=cld(w+L*.09,0.),s2=cld(w+L*.24,0.);
   float sh=exp(-(s1*1.5+s2*2.1));float hh=(w.y-LO)/th;
   float pw=1.-exp(-d*3.2);                       // darker creases, like powder
   vec3 c=mix(ambB,ambT,smoothstep(0.,.8,hh))*(.62+.38*(1.-d*.5))+sunC*sh*mix(.55,1.,pw)*(.78+.5*silver);
   c+=sc*silver*exp(-d*4.)*.55*(1.-cs);
   float a=1.-exp(-d*dt*mix(15.,9.,C));
   acc+=c*a*tr;tr*=1.-a;far+=a*t;
  }
  t+=dt;
 }
 float op=1.-tr;float ow=.0001+cv*.12;vec3 cc=(acc+mix(ambT,sunC,.4)*ow)/(op+ow);
 // an overcast sky still has relief: rolls of lighter and darker cloud
 vec2 uq=rd.xz/rd.y*vec2(.55,.8)+vec2(T*.006*(1.+W),0.);float ro=fbm(uq+fbm(uq*.7+3.)*1.3);
 cc*=mix(1.,mix(.86,.62,max(W,S))+.95*smoothstep(.28,.76,ro),smoothstep(.55,.9,C)*(1.-.25*S));op=max(op,cv*.96);
 // far clouds fade into the haze of the horizon
 float hz=smoothstep(3.2,9.5,t0);cc=mix(cc,mix(hor,sky,.5)*mix(1.,.8,S),hz*.75);op*=1.-smoothstep(7.,11.,t0)*(1.-cv);
 // thin high veils on clearer days
 vec2 hq=rd.xz/rd.y;float ci=fbm(vec2(hq.x*.55+hq.y*.25+T*.002,hq.y*1.9-hq.x*.3))*fbm(hq*.8+9.);
 sky=mix(sky,mix(ambT,sunC,.6),smoothstep(.16,.62,ci)*.4*(1.-cv)*mix(.5,1.,day));
 float fl=S*step(.985,h1(vec2(floor(T*7.),2.)))*(.5+.5*h1(vec2(floor(T*20.),5.)));cc+=fl*vec3(.65,.72,1.)*exp(-abs(p.x-as*h1(vec2(floor(T*7.),9.)))*1.3);
 vec3 col=mix(sky,cc,op);
 col=mix(col,mix(vec3(.06,.07,.1),vec3(.5,.55,.6),day)*mix(1.,.6,W),exp(-uv.y*5.)*(.25+.5*W));
 float ra=0.;for(int i=0;i<4;i++){float k=float(i);float z=1.+k*.75;vec2 u=p*vec2(24.,2.3)*z;u.x+=u.y*.42/z*3.;u.y+=T*(7.5+k*1.6);u.y+=h1(vec2(floor(u.x),k))*9.;vec2 c=floor(u),f=fract(u);float n=h1(c+k*31.);ra+=step(1.-W*.38,n)*smoothstep(.055+.02*k,0.,abs(f.x-.5))*smoothstep(0.,.35,f.y)*smoothstep(1.,.72,f.y)*(.34-k*.06);}
 col+=ra*mix(vec3(.4,.45,.58),vec3(.78,.86,.95),day)*G;
 col=col/(1.+col*.22);col+=(h1(gl_FragCoord.xy+T)-.5)*.012;
 gl_FragColor=vec4(col,1.);
}`;
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

/** Drawn by the processor instead of a graphics card: it would freeze the page. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Starts drawing on a canvas; null when there is no graphics card. If the
 * page can't keep up it draws at a lower resolution, then gives up (`onSlow`).
 */
export function startSky(
  cv: HTMLCanvasElement,
  want: () => SkyState,
  active: () => boolean,
  onSlow: () => void,
): (() => void) | null {
  const gl = cv.getContext('webgl', {
    antialias: false,
    alpha: false,
    depth: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) return null;
  const sh = (type: number, src: string) => {
    const o = gl.createShader(type)!;
    gl.shaderSource(o, src);
    gl.compileShader(o);
    return o;
  };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  // tileable noise, always the same: g = r of the cell (37, 17) further on
  const side = 256;
  const r = new Uint8Array(side * side);
  let seed = 7;
  for (let i = 0; i < r.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    r[i] = seed >>> 24;
  }
  const px = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      px[i] = r[((y + 17) % side) * side + ((x + 37) % side)]!;
      px[i + 1] = r[y * side + x]!;
      px[i + 3] = 255;
    }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const u = Object.fromEntries([...'RTHCWSG'].map((k) => [k, gl.getUniformLocation(pr, k)]));

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now() - 40_000;
  let cur = want();
  let raf = 0;
  let last = 0;
  let still = '';
  let scale = 0.62;
  let prev = 0;
  let slow = 0;
  let frames = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const gap = now - prev;
    prev = now;
    if (!active()) {
      frames = slow = 0;
      return;
    }
    // 40 frames at a time (after the page settles): more than a third late = too slow
    if (gap < 1000 && !calm.matches) {
      frames++;
      if (gap > 50) slow++;
      if (frames >= 40) {
        if (slow > 14) {
          if (scale <= 0.4) {
            cancelAnimationFrame(raf);
            onSlow();
            return;
          }
          scale = 0.35;
        }
        frames = slow = 0;
      }
    }
    if (now - last < 32) return;
    last = now;
    const w = want();
    cur = cur.map((x, i) => (calm.matches ? w[i]! : x + (w[i]! - x) * 0.14)) as SkyState;
    const W = Math.max(2, Math.round(cv.clientWidth * scale));
    const Hh = Math.max(2, Math.round(cv.clientHeight * scale));
    if (calm.matches) {
      // reduced motion: one still picture per state
      const key = `${w.map((x) => x.toFixed(2)).join()}|${W}x${Hh}`;
      if (key === still) return;
      still = key;
    }
    if (cv.width !== W || cv.height !== Hh) {
      cv.width = W;
      cv.height = Hh;
    }
    gl.viewport(0, 0, W, Hh);
    gl.uniform2f(u.R!, W, Hh);
    gl.uniform1f(u.T!, calm.matches ? 40 : (now - t0) / 1000);
    gl.uniform1f(u.H!, cur[0]);
    gl.uniform1f(u.C!, cur[1]);
    gl.uniform1f(u.W!, cur[2]);
    gl.uniform1f(u.S!, calm.matches ? 0 : cur[3]);
    gl.uniform1f(u.G!, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
