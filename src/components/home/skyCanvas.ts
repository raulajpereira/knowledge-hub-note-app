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
  partly: [0.46, 0, 0],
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
uniform vec2 R; uniform float T,H,C,W,S,G;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return v;}
float den(vec2 q){float w=fbm(q*.9+vec2(T*.006,0.));float f=fbm(q+w*.9+vec2(T*.012,T*.004));float lo=mix(.66,.36,C);return smoothstep(lo,lo+mix(.2,.4,C),f);}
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
 vec2 q=vec2((uv.x-.5)*as,1.25)/(uv.y*.62+.5);q=q*1.35+vec2(0.,.55)+vec2(T*.018*(1.+W),0.);
 float c1=max(den(q),cv*(.62+.38*den(q*1.7+4.)));vec2 ld=normalize(sun-p+.001)*.16;float c2=den(q-vec2(-ld.x,ld.y));float lit=exp(-c2*mix(1.25,2.3,C));
 vec3 hi=mix(vec3(.2,.23,.33),mix(vec3(.98,.97,.95),vec3(1.,.66,.42),dusk),day);vec3 lo=mix(vec3(.035,.042,.075),mix(vec3(.38,.45,.56),vec3(.36,.24,.34),dusk),day);
 vec3 cc=mix(lo,hi,lit)*mix(1.,.5,max(S,W*.55));cc+=sc*up*(1.-cv)*exp(-sd*4.)*(1.05-c1)*.9;cc*=.86+.28*fbm(q*2.6+T*.02);
 float fl=S*step(.985,h1(vec2(floor(T*7.),2.)))*(.5+.5*h1(vec2(floor(T*20.),5.)));cc+=fl*vec3(.65,.72,1.)*exp(-abs(p.x-as*h1(vec2(floor(T*7.),9.)))*1.3);
 vec3 col=mix(sky,cc,c1*.94);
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
  const u = Object.fromEntries([...'RTHCWSG'].map((k) => [k, gl.getUniformLocation(pr, k)]));

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now() - 40_000;
  let cur = want();
  let raf = 0;
  let last = 0;
  let still = '';
  let scale = 0.7;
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
