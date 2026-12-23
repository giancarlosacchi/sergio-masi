import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/* =========================================================================
   LA MOSTRA DEL NONNO — versione 2 (realistica)
   ========================================================================= */

const DATA = await (await fetch('art.json?v=6')).json();
try { await Promise.race([Promise.all(['800 64px "DM Sans"', '700 40px "DM Sans"', '600 30px "DM Sans"', '500 20px "DM Sans"', '400 25px "DM Sans"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}

// ---------- caricamento ----------
let loadTotal = 0, loadDone = 0;
const EXPECT = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 ? 248 : 342;
const startEl = document.getElementById('start'), enterBtn = document.getElementById('enter');
let started = false;
let peopleReady = false;
let autoEnterT = 0; // appena e' tutto pronto si entra da soli, con la transizione
// il lavoro pesante si fa a piccoli pezzi: tra uno e l'altro il browser disegna, così la schermata d'ingresso resta fluida
const frame = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 80); });
let sliceT = performance.now();
let slow = 1; // schermo che disegna di rado: pezzi un po' più lunghi, per non allungare l'attesa
async function breathe(ms = 9) { if (performance.now() - sliceT > ms * slow * (IS_TOUCH ? 1.6 : 1)) { const a = performance.now(); await frame(); sliceT = performance.now(); slow = sliceT - a > 60 ? 3 : 1; } }
let jobQ = Promise.resolve();
const job = fn => { const r = jobQ.then(frame).then(fn); jobQ = r.catch(() => {}); return r; }; // un lavoro per fotogramma, in fila
let built = false, warmed = false, warming = false, warmNow = false, warmP = 0;
function updateLoad() {
  // finché le sale non sono costruite non si sa quanti file servono: si usa il totale previsto, così la percentuale non balla
  const k = loadTotal ? Math.min(1, loadDone / (built ? loadTotal : Math.max(loadTotal, EXPECT))) : 0;
  const pct = k * 72 + warmP * 28;
  document.getElementById('load').textContent = warmed ? 'pronto' : `caricamento ${Math.round(pct)}%`;
  const all = built && loadDone >= loadTotal - 1e-6 && peopleReady;
  if (all && !warming) { warming = true; setTimeout(() => warmUp().catch(e => console.warn(e)).then(() => { warmP = 1; warmed = true; updateLoad(); }), 0); }
  const ready = all && warmed;
  dispatchEvent(new CustomEvent('museoload', { detail: { pct, ready } }));
  if (ready) { enterBtn.disabled = false; if (!started && !autoEnterT && !/[?&]resta/.test(location.search)) {
    // si entra quando la barra è arrivata davvero in fondo (evento della schermata d'ingresso)
    const go = () => { clearTimeout(autoEnterT); autoEnterT = setTimeout(() => doEnter(), Math.max(650, 5200 - performance.now())); };
    addEventListener('museopieno', go, { once: true }); autoEnterT = setTimeout(go, 6000);
  } }
}
// errori: messaggio completo (file, riga, fase) visibile anche durante la visita, per capire cosa succede su iPad
let errBox = null, errCount = 0;
function showError(msg) {
  if (!/[?&]debug/.test(location.search)) { console.warn(msg); return; }
  const el = document.getElementById('err'); if (el) { el.textContent = msg; el.hidden = false; }
  if (!errBox) { errBox = document.createElement('div'); errBox.style.cssText = 'position:fixed;left:12px;right:12px;top:max(12px,env(safe-area-inset-top,0px));z-index:9999;padding:12px 14px;border-radius:12px;background:rgba(40,10,6,.92);color:#ffd9d2;font:12px/1.45 ui-monospace,monospace;white-space:pre-wrap;word-break:break-word;max-height:40vh;overflow:auto'; errBox.onclick = () => errBox.remove(); }
  errBox.textContent = msg + '\n(tocca per chiudere)'; if (!errBox.isConnected) document.body.appendChild(errBox);
}
const errText = (err, where) => {
  const ua = (navigator.userAgent.match(/OS ([\d_]+)/) || [])[1];
  const st = err && err.stack ? String(err.stack).split('\n').slice(0, 3).join('\n') : '';
  let fase = '?'; try { fase = localStorage.getItem('museo-run') || '?'; } catch (e) {}
  return `Errore${where ? ' (' + where + ')' : ''}: ${err && err.message ? err.message : err}\n${st}\nfase: ${fase}${ua ? ' · iOS ' + ua.replace(/_/g, '.') : ''}`;
};
addEventListener('error', e => {
  if (e.target && e.target !== window && (e.target.src || e.target.href)) { showError('Risorsa non caricata: ' + (e.target.src || e.target.href)); return; }
  if (++errCount > 3) return;
  showError(e.error ? errText(e.error) : `Errore: ${e.message || '?'} ${e.filename ? '· ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno : ''}`);
}, true);
addEventListener('unhandledrejection', e => { if (++errCount > 3) return; showError(errText(e.reason, 'promessa')); });
// tempo massimo per ogni file: se su iPhone un file non risponde, il pulsante Entra si attiva comunque
const TMO = +(new URLSearchParams(location.search).get('tmo')) || 20000;
const stuck = [];
const partial = {}; // avanzamento dentro i file grandi
function track(p, name, w = 1, url) {
  loadTotal += w; let done = false, got = 0;
  if (url) partial[url] = f => { const g = w * .9 * f; if (!done && g > got) { loadDone += g - got; got = g; updateLoad(); } };
  updateLoad();
  const fin = () => { if (done) return; done = true; loadDone += w - got; updateLoad(); };
  p.then(fin, fin);
  setTimeout(() => { if (!done) { stuck.push(name || '?'); fin(); } }, TMO);
  return p;
}

// ---------- renderer / scena ----------
const canvas = document.getElementById('c');
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
// Se la visita precedente si e' interrotta (Safari ha chiuso la pagina per memoria), si riparte in versione leggera
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
// nuova versione: si dimenticano le chiusure avvenute con le versioni vecchie e si riprova quella completa
if (store.get('museo-ver') !== '13') { store.set('museo-ver', '13'); store.set('museo-lite', null); store.set('museo-crash', null); store.set('museo-run', null); }
const prevRun = store.get('museo-run');
if (IS_TOUCH && prevRun) store.set('museo-lite', '1');
if (/[?&]completo/.test(location.search)) { store.set('museo-lite', null); store.set('museo-crash', null); }
// peso previsto di tutti i file (vedi MODEL_MB): serve solo finché le sale non sono costruite
const LITE = IS_TOUCH && (store.get('museo-lite') === '1' || /[?&]leggero/.test(location.search));
const stage = s => store.set('museo-run', s);
addEventListener('pagehide', () => store.set('museo-run', null));
document.addEventListener('visibilitychange', () => { if (document.hidden) store.set('museo-run', null); else stage('visita'); });
stage('caricamento');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_TOUCH, powerPreference: 'high-performance' });
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); store.set('museo-lite', '1'); store.set('museo-run', null);
  setTimeout(() => location.reload(), 250);
}, false);
let pixelRatio = Math.min(devicePixelRatio, IS_TOUCH ? (LITE ? 1 : 1.5) : 1.25);
// iPad/iPhone: Safari chiude la pagina se la grafica supera ~1 GB, quindi rimpiccioliamo le immagini grandi
if (IS_TOUCH) {
  const shrink = (t, cap) => {
    const im = t.image; if (!im || !im.width) return; const mx = Math.max(im.width, im.height); if (mx <= cap) return;
    const k = cap / mx, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const g = c.getContext('2d'); if (!g) return; // limite canvas raggiunto: si usa l'immagine originale
    g.drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; try { renderer.initTexture(t); } catch (e) {}
  };
  const capFor = url => /(_nor|_rough|_n)\.jpg/.test(url) ? (LITE ? 256 : 512) : /(^|\/)art\//.test(url) ? (LITE ? 1024 : 1400) : (LITE ? 512 : 1024);
  const origLoad = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    return origLoad.call(this, url, t => { shrink(t, capFor(url)); onLoad && onLoad(t); }, onProgress, onError);
  };
}
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !LITE;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1612);
const MOB = IS_TOUCH ? 'm/' : ''; // telefoni e tablet: file alleggeriti (vedi scripts/mobile-assets.js)
const pmrem = new THREE.PMREMGenerator(renderer);
track(new RGBELoader().loadAsync(MOB + 'tex/museum_1k.hdr').then(hdr => { scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); }).catch(() => { scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; }));
scene.environmentIntensity = 0.8;
// iPhone/iPad: Safari ha un tetto fisso per la memoria dei <canvas> (~224-384 MB). Etichette, tessuti e immagini
// rimpicciolite sono canvas: appena la scheda grafica ne ha una copia, il canvas viene svuotato (1x1).
const canvasStats = { freed: 0, freedMB: 0 };
function freeUploadedCanvases() {
  const seen = new Set();
  const check = t => {
    if (!t || !t.isTexture || seen.has(t)) return; seen.add(t);
    const im = t.image;
    if (!(im instanceof HTMLCanvasElement) || im.width <= 1) return;
    const p = renderer.properties.get(t);
    if (!p.__webglTexture || p.__version !== t.version) { if (t.version > 0) try { renderer.initTexture(t); } catch (e) {} return; }
    { canvasStats.freed++; canvasStats.freedMB += im.width * im.height * 4 / 1e6; im.width = 1; im.height = 1; }
  };
  scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) check(m[k]); });
}
if (IS_TOUCH) {
  // subito dopo il caricamento sulla scheda grafica (three chiama texture.onUpdate), cosi' il picco resta basso
  const freeNow = t => { const im = t.image; if (im instanceof HTMLCanvasElement && im.width > 1) { canvasStats.freed++; canvasStats.freedMB += im.width * im.height * 4 / 1e6; im.width = 1; im.height = 1; } };
  Object.defineProperty(THREE.Texture.prototype, 'onUpdate', {
    configurable: true,
    get() { const own = this._onUpd; return own ? (t => { own(t); freeNow(t); }) : freeNow; },
    set(v) { this._onUpd = v; },
  });
  setInterval(() => { try { freeUploadedCanvases(); } catch (e) {} }, 300);
}

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 400);
camera.rotation.order = 'YXZ';
const MAXANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const hemi = new THREE.HemisphereLight(0xfff6ea, 0xcbbca6, 1.3);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3e2, 1.15);
sun.castShadow = true;
sun.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 6;
scene.add(sun, sun.target);

// faretti reali sui quadri più vicini (numero fisso: niente ricompilazioni)
const SPOTS = [];
// (tolti: 6 faretti che seguivano il visitatore facevano "accendere" i quadri solo da vicino.
//  Ora ogni quadro ha la sua luce fissa, sempre accesa: vedi emissiveIntensity e "pool" in addPainting)

// post-processing: occlusione ambientale (ombre di contatto negli angoli, sotto panche e cornici)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// su iPad/iPhone l'occlusione non si crea nemmeno: occupa 4 immagini grandi quanto lo schermo
const gtao = IS_TOUCH ? { enabled: false } : new GTAOPass(scene, camera, innerWidth, innerHeight);
if (!IS_TOUCH) {
  gtao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
}
// solo su PC: un leggero bagliore attorno a lucernari e lampade, e riflessi lucidi sul pavimento
const HQ = !IS_TOUCH && !/[?&]leggero/.test(location.search);
const bloom = HQ ? new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), .3, .5, .95) : null;
if (bloom) composer.addPass(bloom);
composer.addPass(new OutputPass());
const REFL = HQ ? (() => {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const size = () => rt.setSize(Math.round(innerWidth * pixelRatio / 2), Math.round(innerHeight * pixelRatio / 2)); size(); addEventListener('resize', size);
  return { rt, cam: new THREE.PerspectiveCamera(), u: { tRefl: { value: rt.texture }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 } } };
})() : null;
// il pavimento prende l'immagine della sala vista "sotto il pavimento" (come uno specchio), sfocata e
// più forte quando si guarda di taglio, come su un parquet verniciato o un marmo lucido
function glossFloor(m, k) {
  if (!REFL) return;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, REFL.u); sh.uniforms.uGloss = { value: k };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform mat4 uReflM; varying vec4 vRefl;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vRefl = uReflM * modelMatrix * vec4(transformed, 1.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tRefl; uniform float uGloss, uReflOn; varying vec4 vRefl;`)
      .replace('#include <opaque_fragment>', `if (uReflOn > .5) {
        vec2 ru = vRefl.xy / vRefl.w + normal.xz * .012; vec2 b = vec2(.005, .009); vec3 rc = texture2D(tRefl, ru).rgb * .36;
        rc += (texture2D(tRefl, ru + vec2(b.x, 0.)).rgb + texture2D(tRefl, ru - vec2(b.x, 0.)).rgb + texture2D(tRefl, ru + vec2(0., b.y)).rgb + texture2D(tRefl, ru - vec2(0., b.y)).rgb) * .16;
        float fr = .04 + .96 * pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 5.);
        outgoingLight += rc * uGloss * mix(.3, 1., fr) * (1. - .45 * clamp(roughnessFactor, 0., 1.));
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'gloss';
}
const REFL_BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
function updateRefl(on) {
  if (!REFL) return; REFL.u.uReflOn.value = on ? 1 : 0; if (!on) return;
  const c = camera, m = REFL.cam;
  m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.updateProjectionMatrix();
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
  m.position.set(c.position.x, -c.position.y, c.position.z); dir.y = -dir.y; up.y = -up.y; m.up.copy(up); m.lookAt(m.position.clone().add(dir)); m.updateMatrixWorld();
  REFL.u.uReflM.value.copy(REFL_BIAS).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
  for (const f of floorMeshes) f.userData.rv = f.visible, f.visible = false;
  const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(REFL.rt); renderer.render(scene, m); renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate = au; for (const f of floorMeshes) f.visible = f.userData.rv;
}
const filmPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = (vUv - .5) * vec2(1.15, 1.);
      float l = dot(c.rgb, vec3(.299,.587,.114)); c.rgb = mix(vec3(l), c.rgb, 1.08); c.rgb = (c.rgb - .5) * 1.1 + .5;
      c.rgb *= mix(.74, 1., smoothstep(.82, .22, length(d)));
      c.rgb += (rnd(vUv * 1500. + fract(uTime) * 91.) - .5) * .028;
      gl_FragColor = c; }`
});
composer.addPass(filmPass);

// ---------- util ----------
let seed = 11;
const srand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rnd = (a, b) => a + Math.random() * (b - a);
const srnd = (a, b) => a + srand() * (b - a);
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function noise(g, W, H, amt) { const id = g.getImageData(0, 0, W, H); for (let i = 0; i < id.data.length; i += 4) { const v = rnd(-amt, amt); id.data[i] += v; id.data[i + 1] += v; id.data[i + 2] += v; } g.putImageData(id, 0, 0); }
function textTex(w, h, draw) { const [c, g] = mkCanvas(w, h); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.userData.text = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t; }
function wrapText(g, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) { const test = line ? line + ' ' + w : w; if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = test; }
  if (line) g.fillText(line, x, y); return y;
}

// ---------- texture fotografiche ----------
const texL = new THREE.TextureLoader();
function tl(url, srgb) {
  let ok; track(new Promise(r => ok = r), url);
  const t = texL.load(url, ok, undefined, ok);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAXANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const PBR = {};
for (const n of ['herringbone_parquet', 'wood_floor', 'marble_tiles', 'large_floor_tiles_02', 'quatrefoil_jacquard_fabric', 'white_plaster_02', 'brown_leather', 'velour_velvet'])
  PBR[n] = { map: tl(`${MOB}tex/${n}_diff.jpg`, true), normalMap: tl(`${MOB}tex/${n}_nor.jpg`), roughnessMap: tl(`${MOB}tex/${n}_rough.jpg`) };
function pbrClone(n, rx, ry) {
  const o = {}; for (const [k, t] of Object.entries(PBR[n])) { const c = t.clone(); c.repeat.set(rx, ry); o[k] = c; } return o;
}
// tessuto damascato ricolorato per ogni sala
function recolor(url, hex) {
  const tex = new THREE.Texture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  let ok; track(new Promise(r => ok = r), 'tessuto');
  const im = new Image(); im.onload = () => job(() => {
    const k = IS_TOUCH ? Math.min(1, (LITE ? 512 : 1024) / Math.max(im.width, im.height)) : 1;
    const W = Math.max(1, Math.round(im.width * k)), H = Math.max(1, Math.round(im.height * k));
    const [c, g] = mkCanvas(W, H); g.drawImage(im, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H), a = d.data; let mean = 0;
    for (let i = 0; i < a.length; i += 4) mean += a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11; mean /= a.length / 4;
    const tc = new THREE.Color(hex); const tr = tc.r * 255, tg = tc.g * 255, tb = tc.b * 255;
    for (let i = 0; i < a.length; i += 4) { const l = (a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11) / mean; a[i] = tr * l; a[i + 1] = tg * l; a[i + 2] = tb * l; }
    g.putImageData(d, 0, 0); tex.image = c; tex.needsUpdate = true;
  }).then(ok, ok);
  im.onerror = ok;
  im.src = url; return tex;
}

// ---------- materiali ----------
const M = {
  gold: null, // creato più sotto con la texture di ornato
  brass: new THREE.MeshStandardMaterial({ color: 0xb8904a, metalness: 1, roughness: .32 }),
  black: new THREE.MeshStandardMaterial({ color: 0x0e0e0e, roughness: .45 }),
  satinBlack: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .6 }),
  marbleW: new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: .22 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: .8 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: .7 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: .9 }),
};
{
  const w = pbrClone('wood_floor', 1, 1);
  M.darkWood = new THREE.MeshStandardMaterial({ ...w, color: new THREE.Color(.42, .3, .22), roughness: .9 });
  M.oak = new THREE.MeshStandardMaterial({ ...pbrClone('wood_floor', 1, 1), color: new THREE.Color(1.35, 1.2, 1.05), roughness: .85 });
  M.leather = new THREE.MeshStandardMaterial({ ...pbrClone('brown_leather', 2, 1), color: new THREE.Color(.75, .6, .55) });
  M.velvet = new THREE.MeshStandardMaterial({ ...pbrClone('velour_velvet', 4, 1), color: new THREE.Color(.75, .25, .3) });
}
// ornato dorato (perline + foglie) usato come bump e patina
const ornTex = (() => {
  const [c, g] = mkCanvas(256, 256);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 256, 256);
  // fascia a foglie d'acanto stilizzate
  for (let i = 0; i < 4; i++) {
    const x = i * 64 + 32;
    const gr = g.createRadialGradient(x, 150, 4, x, 150, 34); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.7, '#9a9a9a'); gr.addColorStop(1, '#6a6a6a');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - 30, 185); g.bezierCurveTo(x - 30, 120, x - 6, 112, x, 108); g.bezierCurveTo(x + 6, 112, x + 30, 120, x + 30, 185); g.closePath(); g.fill();
    g.strokeStyle = '#555'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 112); g.lineTo(x, 182); g.stroke();
  }
  // perline
  for (let i = 0; i < 8; i++) { const x = i * 32 + 16; const gr = g.createRadialGradient(x - 3, 66, 1, x, 70, 13); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#707070'); g.fillStyle = gr; g.beginPath(); g.arc(x, 70, 12, 0, 7); g.fill(); }
  // listelli
  g.fillStyle = '#f0f0f0'; g.fillRect(0, 20, 256, 14); g.fillRect(0, 210, 256, 12);
  noise(g, 256, 256, 10);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
const ornMap = ornTex.clone(); ornMap.colorSpace = THREE.SRGBColorSpace;
M.gold = new THREE.MeshStandardMaterial({ color: 0xf2c872, metalness: 1, roughness: .28, bumpMap: ornTex, bumpScale: 2.2, map: ornMap, vertexColors: true, envMapIntensity: 3.2 });
M.goldDark = new THREE.MeshStandardMaterial({ color: 0xd9a95a, metalness: 1, roughness: .34, bumpMap: ornTex, bumpScale: 1.5, map: ornMap, vertexColors: true, envMapIntensity: 2.6 });
M.ebony = new THREE.MeshStandardMaterial({ color: 0x141110, roughness: .28, metalness: .1, vertexColors: true });

// texture procedurali di supporto
function radialTex(inner, outer, mid) {
  const [c, g] = mkCanvas(256, 256); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner); if (mid) gr.addColorStop(.5, mid); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const frameShadowTex = (() => { const [c, g] = mkCanvas(256, 256); g.shadowColor = 'rgba(0,0,0,1)'; g.shadowBlur = 26; g.shadowOffsetX = 600; g.fillStyle = '#000'; g.fillRect(28 - 600, 28, 200, 200); const t = new THREE.CanvasTexture(c); return t; })();
const poolTex = radialTex('rgba(255,235,200,1)', 'rgba(255,235,200,0)', 'rgba(255,235,200,.4)');
const blobTex = radialTex('rgba(0,0,0,.45)', 'rgba(0,0,0,0)');
function laylightTex() {
  const S = 512, [c, g] = mkCanvas(S, S);
  g.fillStyle = '#fbf8f0'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(225,215,195,${rnd(.05, .18)})`; g.fillRect(rnd(0, S), rnd(0, S), rnd(4, 30), rnd(4, 30)); }
  g.strokeStyle = '#3e3832'; g.lineWidth = 10;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.stroke(); g.beginPath(); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); }
  g.lineWidth = 3; g.strokeStyle = 'rgba(62,56,50,.7)';
  for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(i * S / 16, 0); g.lineTo(i * S / 16, S); g.stroke(); g.beginPath(); g.moveTo(0, i * S / 16); g.lineTo(S, i * S / 16); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function cofferTex() {
  const S = 512, [c, g] = mkCanvas(S, S); g.fillStyle = '#ddd3c2'; g.fillRect(0, 0, S, S); const n = 4, t = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * t, y = j * t; [[10, '#b4a690'], [22, '#c9bda9'], [34, '#e3d9c8']].forEach(([m, col]) => { g.fillStyle = col; g.fillRect(x + m, y + m, t - 2 * m, t - 2 * m); });
    g.fillStyle = '#c4a356'; g.beginPath(); g.arc(x + t / 2, y + t / 2, 9, 0, 7); g.fill();
  }
  noise(g, S, S, 5);
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; return tx;
}

// ---------- stanze ----------
const WT = .3;
const ROOMS = [
  { key: 'atrio', name: 'Atrio', x0: -8, z0: -8, x1: 8, z1: 8, h: 9, wall: [1.12, 1.07, .98], style: 'plaster', floor: 'marble',
    doors: [{ s: 'N', c: 0, w: 4, h: 5.2 }, { s: 'E', c: 0, w: 4, h: 5.2 }, { s: 'W', c: 0, w: 4, h: 5.2 }], dome: true },
  { key: 'figure', name: 'Figure e Fiori', x0: -6, z0: -44, x1: 6, z1: -8, h: 7.5, fabric: '#7da889', style: 'damask', floor: 'parquet', frame: 'gold',
    doors: [{ s: 'S', c: 0, w: 4, h: 5.2 }, { s: 'N', c: 0, w: 5, h: 5.6 }], art: 'figure', artH: 1.2,
    text: 'Volti come giardini: teste fiorite, mani aperte, corpi che diventano vegetazione. Il colore è posato a piccoli tocchi, come petali.' },
  { key: 'nube', name: 'La Nube', x0: -14, z0: -74, x1: 14, z1: -44, h: 14, wall: [1.1, 1.07, 1.0], style: 'plaster', floor: 'stone', frame: 'none',
    doors: [{ s: 'S', c: 0, w: 5, h: 5.6 }], art: 'giant1', giant: { side: 'N', w: 11 },
    text: 'Una sola opera, una sala intera. Luce e ombra si sciolgono in una nebbia di materia: avvicinati, poi allontanati.' },
  { key: 'blu', name: 'Il Serraglio', x0: 8, z0: -6, x1: 44, z1: 6, h: 7.5, fabric: null, style: 'damask', floor: 'parquet', frame: 'goldDark',
    doors: [{ s: 'W', c: 0, w: 4, h: 5.2 }, { s: 'E', c: 0, w: 4, h: 5.2 }], art: 'blu', artH: 1.15,
    text: 'Un serraglio immaginario dominato dal blu: cani, gatti, uccelli e creature ibride che abitano una giungla di segni.' },
  { key: 'rossa', name: 'Figure di Luce', x0: 44, z0: -8, x1: 60, z1: 8, h: 7.5, fabric: '#4a8a8c', style: 'damask', floor: 'parquet', frame: 'ebony',
    doors: [{ s: 'W', c: 0, w: 4, h: 5.2 }, { s: 'N', c: 52, w: 4, h: 5.2 }], art: 'rosso', artH: 1.3,
    text: 'Fondi rossi e figure di luce: biciclette, animali, segni che sembrano incisi nel colore.' },
  { key: 'granderosso', name: 'Le Mani e il Fiore', x0: 38, z0: -36, x1: 66, z1: -8, h: 12, wall: [1.1, 1.07, 1.0], style: 'plaster', floor: 'stone', frame: 'none',
    doors: [{ s: 'S', c: 52, w: 4, h: 5.2 }], art: 'giant2', giant: { side: 'N', w: 10 },
    text: 'Uccelli, fiori e mani su un rosso pieno. Il formato più grande della collezione.' },
  { key: 'ritmi', name: 'Ritmi', x0: -34, z0: -6, x1: -8, z1: 6, h: 7, wall: [1.2, 1.18, 1.12], style: 'plaster', floor: 'oak', frame: 'oak',
    doors: [{ s: 'E', c: 0, w: 4, h: 5.2 }, { s: 'W', c: 0, w: 4, h: 5.2 }], art: 'ritmi', artH: 1.25,
    text: 'Strisce, onde, zig-zag. La pittura diventa vibrazione ottica, quasi una partitura musicale.' },
  { key: 'materia', name: 'Materia e Silenzio', x0: -56, z0: -7, x1: -34, z1: 7, h: 7, wall: [.3, .29, .28], style: 'plaster', floor: 'oak', frame: 'black',
    doors: [{ s: 'E', c: 0, w: 4, h: 5.2 }, { s: 'S', c: -45, w: 4, h: 5.2 }], art: 'materia', artH: 1.35, dim: true,
    text: 'Superfici grattate, sabbie, argenti e ombre. Qui il quadro è prima di tutto materia, e silenzio.' },
  { key: 'onda', name: 'Onda', x0: -60, z0: 7, x1: -30, z1: 31, h: 12, wall: [1.1, 1.07, 1.0], style: 'plaster', floor: 'stone', frame: 'none',
    doors: [{ s: 'N', c: -45, w: 4, h: 5.2 }], art: 'giant3', giant: { side: 'S', w: 9 },
    text: 'Un ritmo rosso e bianco su fondo verde, che corre da un capo all’altro della tela.' },
];
const roomByKey = Object.fromEntries(ROOMS.map(r => [r.key, r]));
function sideInfo(R, s) {
  switch (s) {
    case 'N': return { a: R.x0, b: R.x1, pt: (t, o) => new THREE.Vector3(t, 0, R.z0 + o), n: new THREE.Vector3(0, 0, 1), rot: 0 };
    case 'S': return { a: R.x0, b: R.x1, pt: (t, o) => new THREE.Vector3(t, 0, R.z1 - o), n: new THREE.Vector3(0, 0, -1), rot: Math.PI };
    case 'W': return { a: R.z0, b: R.z1, pt: (t, o) => new THREE.Vector3(R.x0 + o, 0, t), n: new THREE.Vector3(1, 0, 0), rot: Math.PI / 2 };
    case 'E': return { a: R.z0, b: R.z1, pt: (t, o) => new THREE.Vector3(R.x1 - o, 0, t), n: new THREE.Vector3(-1, 0, 0), rot: -Math.PI / 2 };
  }
}
const doorWorld = (R, d) => sideInfo(R, d.s).pt(d.c, 0);

// ---------- collisioni ----------
const colliders = [];
function addCollider(x0, z0, x1, z1) { colliders.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }); }
function addColliderObj(cx, cz, w, d, rot = 0) { const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)); const hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2; addCollider(cx - hw, cz - hd, cx + hw, cz + hd); }
function resolve(p, r) {
  if (whiteOn) { ringClamp(p, r); return; }
  for (let it = 0; it < 3; it++) for (const b of colliders) {
    const qx = clamp(p.x, b.x0, b.x1), qz = clamp(p.z, b.z0, b.z1); const dx = p.x - qx, dz = p.z - qz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { const o = [[b.x0 - r - p.x, 0], [b.x1 + r - p.x, 0], [0, b.z0 - r - p.z], [0, b.z1 + r - p.z]]; o.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1])); p.x += o[0][0]; p.z += o[0][1]; }
    }
  }
}
const insideCollider = (x, z, m = 0) => colliders.some(b => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);

// ---------- geometria helper ----------
function worldUVBox(geo, pos, h, uvScale, grad = true) {
  geo.translate(pos.x, pos.y, pos.z);
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv; const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    if (ny > .5) uv.setXY(i, x / uvScale, z / uvScale); else if (nx > .5) uv.setXY(i, z / uvScale, y / uvScale); else uv.setXY(i, x / uvScale, y / uvScale);
    const yn = clamp(y / h, 0, 1); const f = grad ? (.74 + .26 * Math.min(1, yn / .7) - (yn > .86 ? (yn - .86) * .6 : 0)) : 1;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); return geo;
}
function box(w, h, d, mat, x, y, z, parent = scene, opts = {}) {
  const m = new THREE.Mesh(opts.rounded ? new RoundedBoxGeometry(w, h, d, 2, opts.rounded) : new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); if (opts.rot) m.rotation.y = opts.rot; m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false; parent.add(m); return m;
}
// estrusione di un profilo lungo un rettangolo con tagli a 45° (cornici, cornicioni)
function sweepFrame(w, h, profile, uvLen = .06) {
  const pos = [], uvs = [], cols = [], idx = [];
  const sides = [{ c: [0, h / 2], t: [1, 0], o: [0, 1], L: w }, { c: [0, -h / 2], t: [-1, 0], o: [0, -1], L: w }, { c: [w / 2, 0], t: [0, -1], o: [1, 0], L: h }, { c: [-w / 2, 0], t: [0, 1], o: [-1, 0], L: h }];
  let plen = [0]; for (let i = 1; i < profile.length; i++) plen.push(plen[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const tot = plen[plen.length - 1];
  const zmax = Math.max(...profile.map(p => p[1]));
  for (const s of sides) {
    const base = pos.length / 3;
    profile.forEach(([px, pz], i) => {
      const half = s.L / 2 + px;
      for (const e of [-1, 1]) {
        const x = s.c[0] + s.o[0] * px + s.t[0] * half * e, y = s.c[1] + s.o[1] * px + s.t[1] * half * e;
        pos.push(x, y, pz); uvs.push((e * half) / uvLen, plen[i] / tot);
        const shade = .72 + .28 * (pz / zmax); cols.push(shade, shade, shade);
      }
    });
    for (let i = 0; i < profile.length - 1; i++) { const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // orienta le facce verso l'esterno: se la normale media punta indietro, inverti
  return g;
}
const PROFILES = {
  gold: [[0, .02], [0, .04], [.006, .047], [.014, .05], [.02, .058], [.03, .062], [.038, .06], [.046, .07], [.058, .085], [.072, .09], [.086, .086], [.096, .074], [.102, .064], [.11, .068], [.12, .072], [.128, .066], [.134, .05], [.136, .03], [.136, 0]],
  goldDark: [[0, .02], [0, .038], [.008, .046], [.018, .05], [.028, .054], [.04, .064], [.055, .072], [.07, .07], [.082, .06], [.09, .064], [.098, .06], [.102, .04], [.102, 0]],
  ebony: [[0, .02], [0, .036], [.01, .045], [.02, .05], [.05, .052], [.065, .058], [.075, .056], [.08, .04], [.08, 0]],
  black: [[0, .015], [0, .062], [.006, .066], [.026, .066], [.03, .062], [.03, 0]],
  oak: [[0, .015], [0, .06], [.006, .064], [.03, .064], [.034, .06], [.034, 0]],
};
const FRAME_MAT = { gold: () => M.gold, goldDark: () => M.goldDark, ebony: () => M.ebony, black: () => M.satinBlack, oak: () => M.oak };

// ---------- costruzione architettura ----------
const doorsBuilt = new Map();
function buildRoom(R) {
  const W = R.x1 - R.x0, D = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  Object.assign(R, { cx, cz, W, D });
  const g = new THREE.Group(); scene.add(g); R.group = g;
  // pavimento fotografico
  const FL = { parquet: ['herringbone_parquet', 1.7, 1.1], oak: ['wood_floor', 2.6, 1.1], marble: ['marble_tiles', 3.2, .9], stone: ['large_floor_tiles_02', 4.2, 1] }[R.floor];
  const fm = new THREE.MeshStandardMaterial({ ...pbrClone(FL[0], W / FL[1], D / FL[1]), roughness: FL[2], envMapIntensity: .7 });
  if (R.floor === 'parquet') fm.color = new THREE.Color(.88, .82, .78);
  if (R.floor === 'stone') fm.color = new THREE.Color(1.35, 1.32, 1.25);
  if (R.floor === 'marble') fm.color = new THREE.Color(1.15, 1.12, 1.08);
  glossFloor(fm, { parquet: .45, oak: .38, marble: .95, stone: .35 }[R.floor]);
  fm.vertexColors = true; const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D, Math.ceil(W / BK.step), Math.ceil(D / BK.step)), fm); R.floorMesh = floor; floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz); fm.userData.white = "floor"; floor.userData.keep = true; floor.receiveShadow = true; g.add(floor); floorMeshes.push(floor);
  // muri
  let wallMat, uvScale;
  if (R.style === 'damask') {
    const map = R.fabric ? recolor(MOB + 'tex/quatrefoil_jacquard_fabric_diff.jpg', R.fabric) : PBR.quatrefoil_jacquard_fabric.map.clone();
    const nm = PBR.quatrefoil_jacquard_fabric.normalMap.clone(), rm = PBR.quatrefoil_jacquard_fabric.roughnessMap.clone();
    wallMat = new THREE.MeshStandardMaterial({ map, normalMap: nm, roughnessMap: rm, normalScale: new THREE.Vector2(.8, .8), vertexColors: true, color: R.fabric ? 0xffffff : new THREE.Color(1.15, 1.05, 1.05) });
    uvScale = .9;
  } else {
    const p = PBR.white_plaster_02;
    wallMat = new THREE.MeshStandardMaterial({ normalMap: p.normalMap.clone(), roughnessMap: p.roughnessMap.clone(), normalScale: new THREE.Vector2(.22, .22), vertexColors: true, color: new THREE.Color(...R.wall).multiplyScalar(.78) });
    uvScale = 3;
  }
  const geos = [], trimC = R.style === 'damask' ? M.cream : M.white;
  R.segs = [];
  for (const s of ['N', 'S', 'W', 'E']) {
    const si = sideInfo(R, s), doors = R.doors.filter(d => d.s === s).sort((a, b) => a.c - b.c);
    let cur = si.a; const intervals = [];
    for (const d of doors) { intervals.push([cur, d.c - d.w / 2]); cur = d.c + d.w / 2; } intervals.push([cur, si.b]);
    const horiz = s === 'N' || s === 'S';
    for (const [a, b] of intervals) {
      const len = b - a; if (len < .01) continue;
      const mid = (a + b) / 2, p = si.pt(mid, WT / 2);
      const ns = Math.ceil(len / BK.step), nh = Math.ceil(R.h / .35); const geo = horiz ? new THREE.BoxGeometry(len, R.h, WT, ns, nh, 1) : new THREE.BoxGeometry(WT, R.h, len, 1, nh, ns);
      geos.push(worldUVBox(geo, new THREE.Vector3(p.x, R.h / 2, p.z), R.h, uvScale));
      if (horiz) addCollider(a, p.z - WT / 2, b, p.z + WT / 2); else addCollider(p.x - WT / 2, a, p.x + WT / 2, b);
      R.segs.push({ s, a, b, len });
      const trims = [[.24, .03, .12, R.style === 'damask' ? M.darkWood : M.satinBlack]];
      if (R.style === 'damask') trims.push([1.05, .025, .525, M.darkWood], [.07, .05, 1.07, M.darkWood]);
      for (const [th, td, ty, tm] of trims) { const tp = si.pt(mid, WT + td / 2); horiz ? box(len, th, td, tm, tp.x, ty, tp.z, g) : box(td, th, len, tm, tp.x, ty, tp.z, g); }
    }
    for (const d of doors) {
      const p = si.pt(d.c, WT / 2), ns = Math.ceil(d.w / BK.step), nh = Math.ceil((R.h - d.h) / .35); const geo = horiz ? new THREE.BoxGeometry(d.w, R.h - d.h, WT, ns, nh, 1) : new THREE.BoxGeometry(WT, R.h - d.h, d.w, 1, nh, ns);
      geos.push(worldUVBox(geo, new THREE.Vector3(p.x, d.h + (R.h - d.h) / 2, p.z), R.h, uvScale));
    }
    const full = si.b - si.a, mid = (si.a + si.b) / 2;
    for (const [th, td, ty] of [[.46, .24, R.h - .23], [.16, .4, R.h - .08], [.06, .05, R.h - 1.25], [.12, .06, R.h - .55]]) {
      const tp = si.pt(mid, WT + td / 2); horiz ? box(full, th, td, trimC, tp.x, ty, tp.z, g) : box(td, th, full, trimC, tp.x, ty, tp.z, g);
    }
  }
  wallMat.userData.white = "wall"; const wm = new THREE.Mesh(mergeGeometries(geos), wallMat); R.wallMesh = wm; wm.receiveShadow = true; wm.userData.keep = true; g.add(wm); blockMeshes.push(wm);
  // soffitto e lucernario
  const ceilMat = new THREE.MeshStandardMaterial({ color: R.style === 'damask' ? 0xe6dccb : 0xf0ece4, roughness: .95, emissive: 0x2a2620 }); ceilMat.userData.white = "ceil";
  if (R.dome) buildDome(R, g, ceilMat);
  else {
    const m = 2.2, lw = W - 2 * m, ld = D - 2 * m;
    for (const [w, d, x, z] of [[W, m, cx, R.z0 + m / 2], [W, m, cx, R.z1 - m / 2], [m, ld, R.x0 + m / 2, cz], [m, ld, R.x1 - m / 2, cz]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilMat); p.rotation.x = Math.PI / 2; p.position.set(x, R.h, z); g.add(p); }
    const wellH = 1.3;
    for (const [w, x, z, ry] of [[lw, cx, R.z0 + m, 0], [lw, cx, R.z1 - m, Math.PI], [ld, R.x0 + m, cz, Math.PI / 2], [ld, R.x1 - m, cz, -Math.PI / 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, wellH), ceilMat); p.position.set(x, R.h + wellH / 2, z); p.rotation.y = ry; g.add(p); }
    const lt = laylightTex(); lt.repeat.set(lw / 4, ld / 4);
    const lay = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), new THREE.MeshBasicMaterial({ map: lt, color: R.dim ? new THREE.Color(.8, .78, .74) : new THREE.Color(1.3, 1.26, 1.18) }));
    lay.rotation.x = Math.PI / 2; lay.position.set(cx, R.h + wellH, cz); g.add(lay);
    for (const [w, d, x, z] of [[lw + .5, .3, cx, R.z0 + m], [lw + .5, .3, cx, R.z1 - m], [.3, ld, R.x0 + m, cz], [.3, ld, R.x1 - m, cz]]) box(w, .35, d, trimC, x, R.h - .12, z, g);
  }
  if (R.giant) {
    for (const s of ['N', 'S', 'W', 'E']) {
      if (s === R.giant.side || R.doors.some(d => d.s === s)) continue;
      const si = sideInfo(R, s), n = Math.floor((si.b - si.a) / 5.5);
      for (let i = 1; i < n; i++) {
        const t = si.a + (si.b - si.a) * i / n, p = si.pt(t, WT + .1), horiz = s === 'N' || s === 'S';
        horiz ? box(.7, R.h - .6, .2, M.white, p.x, (R.h - .6) / 2, p.z, g) : box(.2, R.h - .6, .7, M.white, p.x, (R.h - .6) / 2, p.z, g);
        const p2 = si.pt(t, WT + .16); horiz ? box(.9, .3, .32, M.white, p2.x, .15, p2.z, g) : box(.32, .3, .9, M.white, p2.x, .15, p2.z, g);
        const p3 = si.pt(t, WT + .16); horiz ? box(.95, .4, .34, M.white, p3.x, R.h - .8, p3.z, g) : box(.34, .4, .95, M.white, p3.x, R.h - .8, p3.z, g);
      }
    }
  }
}
function buildDome(R, g, ceilMat) {
  const r = 6.6, cx = R.cx, cz = R.cz;
  const shape = new THREE.Shape(); shape.moveTo(R.x0 - cx, R.z0 - cz); shape.lineTo(R.x1 - cx, R.z0 - cz); shape.lineTo(R.x1 - cx, R.z1 - cz); shape.lineTo(R.x0 - cx, R.z1 - cz);
  const hole = new THREE.Path(); hole.absarc(0, 0, r, 0, Math.PI * 2, true); shape.holes.push(hole);
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(shape, 64), ceilMat); ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, R.h, cz); g.add(ceil);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.6, 64, 1, true), new THREE.MeshStandardMaterial({ color: 0xe2d8c6, side: THREE.BackSide, roughness: .8 })); drum.position.set(cx, R.h + .8, cz); g.add(drum);
  const ct = cofferTex(); ct.repeat.set(20, 5);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 64, 24, 0, Math.PI * 2, .16, Math.PI / 2 - .16), new THREE.MeshStandardMaterial({ map: ct, side: THREE.BackSide, roughness: .85 })); dome.position.set(cx, R.h + 1.6, cz); g.add(dome);
  const oc = new THREE.Mesh(new THREE.CircleGeometry(r * Math.sin(.16) + .05, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.7) })); oc.rotation.x = Math.PI / 2; oc.position.set(cx, R.h + 1.6 + r * Math.cos(.16) - .02, cz); g.add(oc);
  const band = new THREE.Mesh(new THREE.TorusGeometry(r - .05, .09, 8, 96), M.brass); band.rotation.x = Math.PI / 2; band.position.set(cx, R.h + .02, cz); g.add(band);
  const band2 = band.clone(); band2.position.y = R.h + 1.6; g.add(band2);
}
function buildDoorFrames() {
  for (const R of ROOMS) for (const d of R.doors) {
    const p = doorWorld(R, d), key = `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
    if (!doorsBuilt.has(key)) doorsBuilt.set(key, { p, d, rooms: [R] }); else doorsBuilt.get(key).rooms.push(R);
  }
  for (const { p, d, rooms } of doorsBuilt.values()) {
    const horiz = d.s === 'N' || d.s === 'S', depth = WT * 2 + .24, pw = .42;
    const g = new THREE.Group(); g.position.copy(p); g.rotation.y = horiz ? 0 : Math.PI / 2; scene.add(g);
    for (const sx of [-1, 1]) {
      box(pw, d.h, depth, M.marbleW, sx * (d.w / 2 + pw / 2 - .05), d.h / 2, 0, g);
      box(pw + .14, .3, depth + .06, M.marbleW, sx * (d.w / 2 + pw / 2 - .05), .15, 0, g);
      box(pw + .16, .22, depth + .08, M.marbleW, sx * (d.w / 2 + pw / 2 - .05), d.h - .11, 0, g);
    }
    // architrave: scende 6 cm sotto il muro sopra il varco, cosi' le due facce di sotto non coincidono
    // (prima il marmo bianco e il tessuto della sala "litigavano" e sfarfallavano rosso/bianco)
    box(d.w + pw * 2 + .3, .56, depth + .1, M.marbleW, 0, d.h + .22, 0, g);
    box(d.w + pw * 2 + .6, .14, depth + .24, M.marbleW, 0, d.h + .57, 0, g);
    box(d.w, .02, depth, M.marbleW, 0, .01, 0, g);
    if (rooms.length === 2) {
      const [A, B] = rooms;
      for (const [from, to] of [[A, B], [B, A]]) {
        if (to.key === 'atrio') continue;
        const t = textTex(1024, 160, (c, w) => { c.fillStyle = '#c9a85a'; c.textAlign = 'center'; c.font = '800 92px "DM Sans", sans-serif'; c.fillText(to.name.toUpperCase().split('').join(String.fromCharCode(8202)), w / 2, 112); });
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(d.w + .8, (d.w + .8) * 160 / 1024), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: .6, roughness: .4 }));
        const toC = new THREE.Vector3(from.cx - p.x, 0, from.cz - p.z);
        const n = horiz ? new THREE.Vector3(0, 0, Math.sign(toC.z)) : new THREE.Vector3(Math.sign(toC.x), 0, 0);
        pl.position.copy(p).addScaledVector(n, depth / 2 + .08); pl.position.y = d.h + .98; pl.lookAt(pl.position.clone().add(n)); scene.add(pl);
      }
    }
  }
}

// ---------- quadri ----------
const loader = new THREE.TextureLoader();
const paintings = [], canvasMeshes = [];
function loadTex(url) { return new Promise(res => loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; res(t); }, undefined, () => res(null))); }
const lowTexP = {};
const lowTex = id => lowTexP[id] || (lowTexP[id] = track(loadTex('art_s/' + id + '.jpg'), 'quadro ' + id));

const TITLES = DATA.titles || {};
function fitText(c, t, x, y, maxW, size) { let s = size; while (s > 22 && c.measureText(t).width > maxW) { s -= 2; c.font = c.font.replace(/d+px/, s + 'px'); } c.fillText(t, x, y); }
function makeLabel(id, room) {
  return textTex(320, 200, (c, w, h) => {
    c.fillStyle = '#f7f4ee'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1c1a17'; c.font = '700 40px "DM Sans", sans-serif'; fitText(c, TITLES[id] || 'Senza titolo', 22, 62, w - 40, 40);
    c.font = '500 20px "DM Sans", sans-serif'; c.fillStyle = '#4a453d'; c.fillText('Inv. ' + id, 22, 102);
    c.fillStyle = '#6d665c'; c.font = '22px "DM Sans", sans-serif'; c.fillText(room.name, 22, 140); c.fillText('Archivio di famiglia', 22, 172);
  });
}
// lampada da quadro in ottone: paralume curvo aperto verso il quadro, due bracci al muro, fascia luminosa
const PL = (() => {
  const shade = new THREE.CylinderGeometry(.04, .04, 1, 28, 1, false); shade.rotateZ(Math.PI / 2);
  const cap = new THREE.SphereGeometry(.043, 16, 10);
  const inner = new THREE.MeshBasicMaterial({ color: 0xffe9c2 });
  const glowG = new THREE.PlaneGeometry(1, .018); glowG.rotateX(Math.PI / 2);
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: .22, side: THREE.FrontSide });
  const brassIn = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: .3, side: THREE.DoubleSide });
  const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, -.14, 0), new THREE.Vector3(0, -.02, .02), new THREE.Vector3(0, .07, .12), new THREE.Vector3(0, .01, .2));
  return { shade, cap, inner, glowG, brass, brassIn, arm: new THREE.TubeGeometry(curve, 16, .0075, 8), plate: new RoundedBoxGeometry(.07, .12, .012, 2, .004), knob: new THREE.SphereGeometry(.013, 12, 8) };
})();
function pictureLight(lw, ty) {
  const g = new THREE.Group(); g.position.set(0, ty, 0);
  const sh = new THREE.Mesh(PL.shade, PL.brass); sh.scale.set(lw, 1, 1); sh.position.set(0, 0, .22); sh.castShadow = true; g.add(sh);
  const inn = new THREE.Mesh(PL.glowG, PL.inner); inn.scale.set(lw * .96, 1, 1); inn.position.set(0, -.0405, .215); g.add(inn);
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(PL.cap, PL.brass); c.scale.set(.35, 1, 1); c.position.set(sx * lw / 2, 0, .22); g.add(c);
    const ax = sx * Math.min(lw * .3, .22);
    const arm = new THREE.Mesh(PL.arm, PL.brass); arm.position.set(ax, 0, .012); arm.castShadow = true; g.add(arm);
    const pl = new THREE.Mesh(PL.plate, PL.brass); pl.position.set(ax, -.14, .006); g.add(pl);
  }
  return g;
}
function addPainting(R, id, p, rotY, normal, w, h, style, opts = {}) {
  const g = new THREE.Group(); g.position.copy(p); g.rotation.y = rotY; scene.add(g);
  const prof = PROFILES[style];
  const depth = style === 'none' ? .07 : .03;
  const front = new THREE.MeshPhysicalMaterial({ color: 0xd8d2c6, roughness: .62, clearcoat: .45, clearcoatRoughness: .28, bumpScale: 1.6, emissive: 0x000000, emissiveIntensity: R.dim ? .4 : .28 });
  const side = style === 'none' ? new THREE.MeshStandardMaterial({ color: 0x24201c, roughness: .8 }) : M.linen;
  const cv = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), [side, side, side, side, front, side]);
  cv.position.z = depth / 2 + (prof ? .018 : .005); cv.castShadow = true; g.add(cv);
  let fw = 0;
  if (prof) {
    fw = prof[prof.length - 1][0];
    const fm = new THREE.Mesh(sweepFrame(w, h, prof), FRAME_MAT[style]()); fm.castShadow = true; g.add(fm);
    // retro cornice (chiude il profilo verso il muro)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w + fw * 2, h + fw * 2), M.satinBlack); back.position.z = .002; g.add(back);
    if (style === 'gold' || style === 'goldDark') { const l = new THREE.Mesh(new THREE.PlaneGeometry(w + .01, h + .01), M.linen); l.position.z = .019; g.add(l); }
  }
  const sh = new THREE.Mesh(new THREE.PlaneGeometry((w + fw * 2) * 1.12 + .16, (h + fw * 2) * 1.1 + .2), new THREE.MeshBasicMaterial({ map: frameShadowTex, transparent: true, depthWrite: false, opacity: prof ? .7 : .5, color: 0x000000 }));
  sh.position.set(.015, -.07, .0015); g.add(sh);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry((w + fw * 2) * 1.7 + .5, (h + fw * 2) * 1.6 + .7),
    new THREE.MeshBasicMaterial({ map: poolTex, color: R.dim ? 0xffd9a0 : 0xfff0d8, transparent: true, opacity: R.dim ? .38 : .2, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.position.set(0, .12, .004); g.add(pool);
  if ((style === 'gold' || style === 'goldDark') && !opts.noLamp) {
    const lw = Math.max(.35, w * .5), ty = h / 2 + fw + .13;
    g.add(pictureLight(lw, ty));
  }
  if (!opts.noLabel) {
    const lab = new THREE.Mesh(new THREE.BoxGeometry(.2, .125, .006), [M.white, M.white, M.white, M.white, new THREE.MeshStandardMaterial({ map: makeLabel(id, R), roughness: .6 }), M.white]);
    lab.position.set(w / 2 + fw + .28, (opts.labelY ?? 1.4) - p.y, .004); lab.userData.keep = true; g.add(lab);
  }
  const P = { id, room: R, group: g, mesh: cv, mat: front, w, h, fw, normal: normal.clone(), center: new THREE.Vector3(p.x, p.y, p.z).addScaledVector(normal, .06), hi: null, wantHi: false, giant: !!opts.giant };
  cv.userData.painting = P; cv.userData.keep = true; canvasMeshes.push(cv); paintings.push(P);
  (opts.giant ? track(loadTex('art/' + id + '.jpg')) : lowTex(id)).then(t => { if (t) { P.low = t; if (!P.hi) { front.map = t; front.emissiveMap = t; front.bumpMap = t; front.color.set(0xffffff); front.emissive.set(0xffffff); front.needsUpdate = true; } } });
  return P;
}
function setHi(P, on) {
  P = P.orig || P; // i quadri dell'anello bianco usano quelli del museo
  if (P.giant) return;
  if (on && !P.hi && !P.loadingHi) {
    P.loadingHi = true;
    loadTex('art/' + P.id + '.jpg').then(t => { P.loadingHi = false; if (!t) return; if (!P.wantHi) { t.dispose(); return; } P.hi = t; P.mat.map = t; P.mat.emissiveMap = t; P.mat.bumpMap = t; P.mat.needsUpdate = true; });
  }
  if (!on && P.hi) { P.hi.dispose(); P.hi = null; if (P.low) { P.mat.map = P.low; P.mat.emissiveMap = P.low; P.mat.bumpMap = P.low; P.mat.needsUpdate = true; } }
  P.wantHi = on;
}
function sizeFor(id, R) {
  const [pw, ph] = DATA.meta[id]; const a = pw / ph;
  let h = R.artH * srnd(.88, 1.15), w = h * a;
  if (w > 2.3) { w = 2.3; h = w / a; } if (h > 1.9) { h = 1.9; w = h * a; }
  return { id, w, h };
}
async function hangRoom(R) {
  const ids = DATA.rooms[R.art].ids; R.paintings = [];
  if (R.giant) {
    const id = ids[0], [pw, ph] = DATA.meta[id], a = pw / ph;
    let w = R.giant.w, h = w / a; if (h > R.h * .6) { h = R.h * .6; w = h * a; }
    const si = sideInfo(R, R.giant.side), cy = Math.max(h / 2 + .8, R.h * .43);
    const p = si.pt((si.a + si.b) / 2, WT); p.y = cy;
    R.paintings.push(addPainting(R, id, p, si.rot, si.n, w, h, 'none', { giant: true, labelY: 1.4 }));
    R.giantInfo = { si, w, h, p }; return;
  }
  const segs = R.segs.filter(s => s.len >= 2.4).map(s => ({ ...s, use: s.len - 1.3 }));
  const total = segs.reduce((t, s) => t + s.use, 0), items = ids.map(id => sizeFor(id, R));
  const fwE = (PROFILES[R.frame]?.at(-1)[0] || 0) * 2 + .1;
  let cum = 0;
  for (const [i, s] of segs.entries()) {
    const prev = Math.round(items.length * cum / total); cum += s.use;
    const next = i === segs.length - 1 ? items.length : Math.round(items.length * cum / total);
    const list = items.slice(prev, next); if (!list.length) continue;
    const si = sideInfo(R, s.s);
    let cols = list.map(it => [it]);
    const need = () => cols.reduce((t, c) => t + Math.max(...c.map(i => i.w)) + fwE, 0) + (cols.length + 1) * .6;
    if (need() > s.use) { cols = []; for (let k = 0; k < list.length; k += 2) cols.push(list.slice(k, k + 2)); }
    const widths = cols.map(c => Math.max(...c.map(i => i.w)) + fwE);
    const gap = (s.use - widths.reduce((a, b) => a + b, 0)) / (cols.length + 1);
    let t = s.a + .65 + gap;
    for (const [ci, c] of cols.entries()) {
      await breathe();
      const tc = t + widths[ci] / 2;
      if (c.length === 1) {
        // quadri più alti: centro a ~1,95 m
        const it = c[0], p = si.pt(tc, WT); p.y = Math.max(1.95, it.h / 2 + 1.25);
        R.paintings.push(addPainting(R, it.id, p, si.rot, si.n, it.w, it.h, R.frame));
      } else {
        const [b, tp] = c, yb = Math.max(1.5, b.h / 2 + 1.1), yt = yb + b.h / 2 + .5 + tp.h / 2 + fwE;
        const pb = si.pt(tc, WT); pb.y = yb; const pt = si.pt(tc, WT); pt.y = yt;
        R.paintings.push(addPainting(R, b.id, pb, si.rot, si.n, b.w, b.h, R.frame));
        R.paintings.push(addPainting(R, tp.id, pt, si.rot, si.n, tp.w, tp.h, R.frame, { noLabel: true, noLamp: true }));
      }
      t += widths[ci] + gap;
    }
  }
}

// ---------- arredi ----------
function bench(x, z, rot, len = 2.6) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(len, .16, .74, 4, .07), M.leather); seat.position.y = .41; seat.castShadow = true; seat.receiveShadow = true; g.add(seat);
  const bm = new THREE.MeshStandardMaterial({ color: 0x2a1c15, roughness: .5 });
  for (let i = 0; i < Math.floor(len / .3); i++) for (let j = 0; j < 2; j++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), bm); b.position.set(-len / 2 + .2 + i * .3 + (j ? .15 : 0), .488, j ? .14 : -.14); g.add(b); }
  const base = new THREE.Mesh(new THREE.BoxGeometry(len - .16, .08, .62), M.darkWood); base.position.y = .3; base.castShadow = true; g.add(base);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.03, .022, .28, 10), M.darkWood); l.position.set(sx * (len / 2 - .18), .14, sz * .24); l.castShadow = true; g.add(l); const f = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .015, 10), M.brass); f.position.set(sx * (len / 2 - .18), .008, sz * .24); g.add(f); }
  addColliderObj(x, z, len, .78, rot); return g;
}
function stool(x, z, rot, hgt = .34) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  placeModel('wooden_stool_02', g, m => { m.scale.setScalar(hgt / .18); m.rotation.y = Math.PI / 2; });
}
const stdCache = {};
const std2 = (c, o = {}) => stdCache[c + JSON.stringify(o)] || (stdCache[c + JSON.stringify(o)] = new THREE.MeshStandardMaterial({ color: c, roughness: .7, ...o }));
function plant(x, z, s = 1) { // pianta vera (modello scansionato Poly Haven)
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd(0, 6.28); g.scale.setScalar(s * 1.25); scene.add(g);
  placeModel('potted_plant_01', g, m => m.scale.setScalar(1.2));
  addCollider(x - .38 * s, z - .38 * s, x + .38 * s, z + .38 * s);
}
function stanchions(R) {
  const { si, w } = R.giantInfo; const off = WT + 1.6, n = Math.ceil((w + 2) / 2.2); const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (si.a + si.b) / 2 - (w + 2) / 2 + i * (w + 2) / n, p = si.pt(t, off); pts.push(p);
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.15, .17, .035, 24), M.brass); base.position.y = .018; g.add(base);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .95, 12), M.brass); post.position.y = .5; post.castShadow = true; g.add(post);
    const top = new THREE.Mesh(new THREE.SphereGeometry(.042, 16, 10), M.brass); top.position.y = .98; g.add(top);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i].clone().setY(.93), b = pts[i + 1].clone().setY(.93), m = a.clone().lerp(b, .5).setY(.74);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 20, .02, 10), M.velvet); rope.castShadow = true; scene.add(rope);
  }
  const a = pts[0], b = pts[pts.length - 1]; addCollider(Math.min(a.x, b.x) - .1, Math.min(a.z, b.z) - .1, Math.max(a.x, b.x) + .1, Math.max(a.z, b.z) + .1);
}
function infoTotem(R) {
  if (!R.text) return;
  const d = R.doors[0], si = sideInfo(R, d.s); const p = si.pt(d.c, WT + 2.4); const tang = new THREE.Vector3(si.n.z, 0, -si.n.x);
  p.addScaledVector(tang, d.w / 2 + 1.6);
  const g = new THREE.Group(); g.position.copy(p); g.rotation.y = si.rot; scene.add(g);
  const t = textTex(600, 900, (c, w, h) => {
    c.fillStyle = '#f6f2ea'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#b08a3e'; c.font = '600 22px "DM Sans"'; c.fillText('SALA', 50, 90);
    c.fillStyle = '#1c1a17'; c.font = '800 64px "DM Sans", sans-serif'; let y = wrapText(c, R.name, 50, 165, 500, 66);
    c.fillStyle = '#b08a3e'; c.fillRect(50, y + 30, 60, 3);
    c.fillStyle = '#3a352f'; c.font = '25px "DM Sans"'; wrapText(c, R.text, 50, y + 90, 500, 40);
    c.fillStyle = '#8d857a'; c.font = '20px "DM Sans"'; c.fillText(R.giant ? '1 opera' : DATA.rooms[R.art].ids.length + ' opere', 50, h - 60);
  });
  const face = new THREE.MeshStandardMaterial({ map: t, roughness: .7 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(.9, 1.35, .05), [M.black, M.black, M.black, M.black, face, face]); slab.position.y = 1.25; slab.castShadow = true; g.add(slab);
  box(.08, .6, .05, M.black, 0, .3, 0, g); box(.6, .03, .35, M.black, 0, .015, 0, g);
  addCollider(p.x - .35, p.z - .35, p.x + .35, p.z + .35);
}
// piccoli dettagli da museo vero
function exitSign(R) {
  const d = R.doors[0], si = sideInfo(R, d.s); const tang = new THREE.Vector3(si.n.z, 0, -si.n.x);
  const p = si.pt(d.c, WT + .06).addScaledVector(tang, -(d.w / 2 + 1.1)); p.y = d.h + .25;
  const t = textTex(256, 96, (c, w, h) => { c.fillStyle = '#0a7d3b'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '600 46px "DM Sans"'; c.fillText('USCITA', 70, 64); c.fillRect(18, 28, 28, 40); });
  const m = new THREE.Mesh(new THREE.BoxGeometry(.42, .16, .06), [M.white, M.white, M.white, M.white, new THREE.MeshBasicMaterial({ map: t, color: 0xdddddd }), M.white]);
  m.position.copy(p); m.rotation.y = si.rot; scene.add(m);
}
function securityCam(R) {
  const p = new THREE.Vector3(R.x0 + WT + .25, R.h - .9, R.z0 + WT + .25);
  const g = new THREE.Group(); g.position.copy(p); scene.add(g);
  box(.06, .05, .2, M.white, 0, .02, -.05, g); const body = box(.09, .08, .2, M.white, 0, -.05, .06, g); body.rotation.x = .35;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.025, 16), M.black); lens.position.set(0, -.085, .165); lens.rotation.x = .35; g.add(lens);
  g.lookAt(R.cx, 1, R.cz); g.rotation.x = 0;
}
function hygrometer(R) {
  const d = R.doors[0], si = sideInfo(R, d.s); const tang = new THREE.Vector3(si.n.z, 0, -si.n.x);
  const p = si.pt(d.c, WT + .02).addScaledVector(tang, d.w / 2 + .9); p.y = 1.5;
  const t = textTex(128, 96, c => { c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, 128, 96); c.fillStyle = '#9fb3a0'; c.fillRect(14, 14, 100, 48); c.fillStyle = '#123'; c.font = '600 22px "DM Sans"'; c.fillText('20.6°', 22, 38); c.font = '16px "DM Sans"'; c.fillText('52%', 26, 56); });
  const m = new THREE.Mesh(new THREE.BoxGeometry(.11, .085, .03), [M.white, M.white, M.white, M.white, new THREE.MeshStandardMaterial({ map: t }), M.white]);
  m.position.copy(p); m.rotation.y = si.rot; scene.add(m);
}
async function furnish() {
  for (const R of ROOMS) {
    await breathe();
    if (R.key === 'atrio') continue;
    infoTotem(R); exitSign(R); securityCam(R); hygrometer(R);
    if (R.giant) {
      stanchions(R);
      const { si } = R.giantInfo; const p = si.pt((si.a + si.b) / 2, (R.giant.side === 'N' || R.giant.side === 'S' ? R.D : R.W) * .55);
      R.benchSpots = [[p.x, p.z, 0, 4], [p.x - 5.5, p.z + (R.giant.side === 'S' ? -1 : 1), 0, 3]];
    } else {
      const long = R.W > R.D, L = long ? R.W : R.D, n = Math.max(1, Math.floor(L / 13)); R.benchSpots = [];
      for (let i = 0; i < n; i++) { const t = -L / 2 + L * (i + .5) / n; R.benchSpots.push([long ? R.cx + t : R.cx, long ? R.cz : R.cz + t, long ? 0 : Math.PI / 2, 2.8]); }
    }
    for (const b of R.benchSpots) bench(...b);
  }
}
function atrioDecor() {
  const R = roomByKey.atrio;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 6.3, z = sz * 6.3;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.42, .48, R.h - 1.2, 40), M.marbleW); col.position.set(x, (R.h - 1.2) / 2 + .6, z); col.castShadow = true; col.receiveShadow = true; scene.add(col);
    box(1.2, .6, 1.2, M.marbleW, x, .3, z); box(1.2, .6, 1.2, M.marbleW, x, R.h - .3, z);
    addCollider(x - .6, z - .6, x + .6, z + .6);
  }
  const dz = R.z1 - WT - .02;
  box(4.4, 6.4, .2, M.marbleW, 0, 3.2, dz - .02);
  const doorMat = new THREE.MeshStandardMaterial({ ...pbrClone('wood_floor', 1, 2), color: new THREE.Color(.55, .38, .26), roughness: .6 });
  for (const sx of [-1, 1]) {
    box(1.85, 5.6, .12, doorMat, sx * .95, 2.8, dz - .12);
    for (let i = 0; i < 3; i++) box(1.4, 1.4, .04, M.darkWood, sx * .95, 1.1 + i * 1.75, dz - .2);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.07, 16, 10), M.brass); knob.position.set(sx * .18, 2.7, dz - .22); scene.add(knob);
  }
  const title = textTex(2048, 300, (c, w) => { c.fillStyle = '#c9a85a'; c.textAlign = 'center'; c.font = '800 150px "DM Sans", sans-serif'; c.fillText('SERGIO MASI', w / 2, 190); });
  const tp = new THREE.Mesh(new THREE.PlaneGeometry(9, 9 * 300 / 2048), new THREE.MeshStandardMaterial({ map: title, transparent: true, metalness: .7, roughness: .35 })); tp.position.set(0, 7.3, dz - .05); tp.rotation.y = Math.PI; scene.add(tp);
  const wel = textTex(1000, 1300, (c, w, h) => {
    c.fillStyle = '#f6f2ea'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#b08a3e'; c.font = '600 30px "DM Sans"'; c.fillText('BENVENUTI', 80, 140);
    c.fillStyle = '#1c1a17'; c.font = '800 104px "DM Sans", sans-serif'; c.fillText('Le opere di', 80, 270); c.fillText('Sergio Masi', 80, 380);
    c.fillStyle = '#b08a3e'; c.fillRect(80, 430, 90, 4);
    c.fillStyle = '#3a352f'; c.font = '34px "DM Sans"';
    wrapText(c, 'Una vita passata tra pennelli, colori e materiali di recupero. Questa mostra raccoglie i suoi quadri, divisi per affinità: le figure fiorite, il serraglio di animali blu, i ritmi ottici, la materia, i grandi formati.', 80, 520, 840, 54);
    c.fillStyle = '#8d857a'; c.font = '28px "DM Sans"'; c.fillText('Prendetevi il tempo che serve.', 80, h - 110);
  });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.86, .04), [M.white, M.white, M.white, M.white, M.white, new THREE.MeshStandardMaterial({ map: wel, roughness: .7 })]); panel.position.set(-4.4, 2.2, R.z1 - WT - .03); scene.add(panel);
  const mp = textTex(1000, 1300, (c, w, h) => { c.fillStyle = '#f6f2ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#b08a3e'; c.font = '600 30px "DM Sans"'; c.fillText('PIANTA DEL MUSEO', 80, 140); drawPlan(c, 60, 200, w - 120, h - 330, { labels: true }); c.fillStyle = '#8d857a'; c.font = '26px "DM Sans"'; c.fillText('● Voi siete qui', 80, h - 80); });
  const mpanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.86, .04), [M.white, M.white, M.white, M.white, M.white, new THREE.MeshStandardMaterial({ map: mp, roughness: .7 })]); mpanel.position.set(4.4, 2.2, R.z1 - WT - .03); scene.add(mpanel);
  // scultura: piramide a scacchi (dalle foto dello studio)
  const ck = textTex(512, 512, c => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#e0306a' : '#3aa646'; c.fillRect(i * 32, j * 128, 32, 128); } noise(c, 512, 512, 16); });
  box(1.3, .9, 1.3, M.marbleW, 0, .45, 0, scene, { cast: true });
  const pyr = new THREE.Mesh(new THREE.ConeGeometry(.85, 1.7, 4, 1), new THREE.MeshStandardMaterial({ map: ck, roughness: .45 })); pyr.position.set(0, 1.75, 0); pyr.rotation.y = Math.PI / 4; pyr.castShadow = true; scene.add(pyr);
  addCollider(-.75, -.75, .75, .75);
  const desk = new THREE.Mesh(new RoundedBoxGeometry(3.2, 1.05, .8, 3, .05), doorMat); desk.position.set(5, .525, 4); desk.castShadow = true; scene.add(desk);
  box(3.3, .05, .9, M.marbleW, 5, 1.075, 4);
  for (let i = 0; i < 4; i++) box(.21, .015 * (i + 1), .3, std2(['#c9a85a', '#e8e2d4', '#3f5a48', '#762a2e'][i]), 4 + i * .25, 1.1 + .008 * (i + 1), 3.8);
  addCollider(3.35, 3.55, 6.65, 4.45);
  plant(-6.8, -2.8); plant(-6.8, 2.8); plant(6.8, -2.8, .9); plant(-2.8, -6.8, .9); plant(2.8, -6.8, .9);
  R.benchSpots = [[-3.5, 0, Math.PI / 2, 2.4], [3.5, 0, Math.PI / 2, 2.4]]; for (const b of R.benchSpots) bench(...b);
}

// ---------- pianta ----------
const WB = (() => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const r of ROOMS) { x0 = Math.min(x0, r.x0); z0 = Math.min(z0, r.z0); x1 = Math.max(x1, r.x1); z1 = Math.max(z1, r.z1); } return { x0, z0, x1, z1 }; })();
function planXf(x, y, w, h) { const s = Math.min(w / (WB.x1 - WB.x0), h / (WB.z1 - WB.z0)); const ox = x + (w - (WB.x1 - WB.x0) * s) / 2, oy = y + (h - (WB.z1 - WB.z0) * s) / 2; return { s, X: wx => ox + (wx - WB.x0) * s, Y: wz => oy + (wz - WB.z0) * s }; }
function drawPlan(c, x, y, w, h, o = {}) {
  const { s, X, Y } = planXf(x, y, w, h);
  for (const r of ROOMS) {
    c.fillStyle = o.current === r ? 'rgba(216,180,106,.35)' : (o.labels ? '#e8e1d4' : 'rgba(255,255,255,.08)'); c.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    c.strokeStyle = o.labels ? '#3a352f' : 'rgba(255,255,255,.55)'; c.lineWidth = o.labels ? 3 : 1.5; c.strokeRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
  }
  for (const { p, d } of doorsBuilt.values()) { const horiz = d.s === 'N' || d.s === 'S'; c.fillStyle = o.labels ? '#e8e1d4' : 'rgba(40,34,28,1)'; if (horiz) c.fillRect(X(p.x - d.w / 2), Y(p.z) - 3, d.w * s, 6); else c.fillRect(X(p.x) - 3, Y(p.z - d.w / 2), 6, d.w * s); }
  if (o.labels) {
    c.fillStyle = '#3a352f'; c.textAlign = 'center';
    for (const r of ROOMS) { c.font = `${Math.max(16, Math.min(24, (r.x1 - r.x0) * s / 7))}px "DM Sans"`; const ls = r.name.split(' '); ls.forEach((l, i) => c.fillText(l, X(r.cx), Y(r.cz) + 8 + (i - (ls.length - 1) / 2) * 26)); }
    c.fillStyle = '#c0392b'; c.beginPath(); c.arc(X(0), Y(6), 10, 0, 7); c.fill(); c.textAlign = 'left';
  }
}

// =========================================================================
//   PERSONE REALISTICHE (Microsoft Rocketbox, licenza MIT)
// =========================================================================
const AV_F = IS_TOUCH ? ['Female_Adult_07', 'Female_Adult_09'] : ['Female_Adult_01', 'Female_Adult_02', 'Female_Adult_07', 'Female_Adult_09', 'Female_Adult_15', 'Female_Adult_17'];
const AV_M = IS_TOUCH ? ['Male_Adult_02', 'Male_Adult_03'] : ['Male_Adult_02', 'Male_Adult_03', 'Male_Adult_06', 'Male_Adult_08', 'Male_Adult_14', 'Male_Adult_16'];
const AV_K = IS_TOUCH ? ['Female_Child_01'] : ['Female_Child_01', 'Male_Child_01', 'Male_Child_02'];
const AV = {}, CLIPS = {};
const gltfL = new GLTFLoader();
// modelli: geometria in un file di dati (base64) + texture come immagini normali
const MODEL_MB = IS_TOUCH ? { 'people2/anims.json': 1.9, 'models/potted_plant_01.json': 1, 'models/wooden_stool_02.json': .3, 'models/GreenChair_01.json': .3 } : { 'people2/anims.json': 12.5, 'models/potted_plant_01.json': 8.4, 'models/wooden_stool_02.json': 3.5, 'models/GreenChair_01.json': .8 };
const mb = url => MODEL_MB[url] || (IS_TOUCH ? .4 : 2.4);
const glbCode = `const dec=async(url,size,tell)=>{const r=await fetch(url,{priority:'low'});if(!r.ok)throw new Error(r.status);
  let j;if(r.body&&r.body.getReader){const rd=r.body.getReader(),td=new TextDecoder();let t='',n=0,last=0;for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;t+=td.decode(value,{stream:true});if(n-last>250000){last=n;tell(Math.min(1,n/size));}}t+=td.decode();j=JSON.parse(t);}else j=await r.json();
  const s=atob(j.glb),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b.buffer;}`;
let glbW = null; const glbWait = {}; let glbN = 0;
try {
  glbW = new Worker(URL.createObjectURL(new Blob([glbCode + ';onmessage=async e=>{const{id,url,size}=e.data;try{const b=await dec(url,size,p=>postMessage({id,p}));postMessage({id,b},[b]);}catch(x){postMessage({id,err:String(x&&x.message||x)});}}'], { type: 'text/javascript' })));
  glbW.onmessage = e => { const w = glbWait[e.data.id]; if (!w) return; if (e.data.p !== undefined) return w.tell(e.data.p); delete glbWait[e.data.id]; e.data.b ? w.res(e.data.b) : w.rej(new Error(e.data.err)); };
  glbW.onerror = () => { glbW = null; for (const k in glbWait) { glbWait[k].rej(new Error('worker')); delete glbWait[k]; } };
} catch (e) { glbW = null; }
async function glbPlain(url) { // riserva, se il processo a parte non è disponibile
  const s = atob((await (await fetch(MOB + url)).json()).glb), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer;
}
async function loadModel0(url) {
  let buf;
  if (glbW) buf = await new Promise((res, rej) => { const id = ++glbN; glbWait[id] = { res, rej, tell: p => partial[url]?.(p) }; glbW.postMessage({ id, url: new URL(MOB + url, location.href).href, size: mb(url) * 1e6 }); }).catch(() => glbPlain(url));
  else buf = await glbPlain(url);
  return await job(() => new Promise((res, rej) => gltfL.parse(buf, '', res, rej)));
}
const loadModel = loadModel0;
// arredi veri (Poly Haven, CC0): pianta, poltrona, sgabello
const phCache = {};
function phModel(id) {
  return phCache[id] ||= track(loadModel('models/' + id + '.json').then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; for (const m of [].concat(o.material)) { if (m.map) m.map.anisotropy = MAXANISO; if (m.transparent && m.alphaTest === 0) { m.alphaTest = .5; m.transparent = false; } } } });
    return g.scene;
  }), id, mb('models/' + id + '.json') * 2, 'models/' + id + '.json').catch(e => { console.warn(id, e); return null; });
}
function placeModel(id, parent, setup) {
  phModel(id).then(s => { if (!s) return; const m = s.clone(); setup?.(m); parent.add(m); m.updateMatrixWorld(true); if (whiteOn) setWhite(true); });
}
const pTex = {};
function personTex(file, srgb) {
  if (pTex[file]) return pTex[file];
  let ok; track(new Promise(r => ok = r), file);
  const t = texL.load(MOB + 'people2/' + file, ok, undefined, ok); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return pTex[file] = t;
}
function dressModel(n, scene) {
  scene.traverse(c => {
    if (!c.isMesh) return;
    for (const m of [].concat(c.material)) {
      const tag = m.name === 'opacity' ? 'op' : m.name;
      m.map = personTex(`${n}_${tag}.${tag === 'op' ? 'png' : 'jpg'}`, true);
      if (tag !== 'op') m.normalMap = personTex(`${n}_${tag}_n.jpg`, false);
      if (tag === 'op') { m.alphaTest = .35; m.side = THREE.DoubleSide; }
      m.needsUpdate = true;
    }
  });
}
const loadErrors = [];
const peoplePromise = LITE ? Promise.resolve([]) : Promise.allSettled([
  ...[...AV_F, ...AV_M, ...AV_K, 'Security_Male_01'].map(n => track(loadModel('people2/' + n + '.json').then(g => { dressModel(n, g.scene); AV[n] = g.scene; }).catch(e => { loadErrors.push(n + ': ' + e.message); throw e; }), n, mb('') * 2, 'people2/' + n + '.json')),
  track(loadModel('people2/anims.json').then(g => { for (const c of g.animations) CLIPS[c.name] = inPlace(c); }).catch(e => { loadErrors.push('animazioni: ' + e.message); throw e; }), 'animazioni', mb('people2/anims.json') * 2, 'people2/anims.json'),
]);
// le animazioni hanno lo spostamento "root motion" del bacino (fino a 1,3 m per ciclo):
// lo togliamo, altrimenti a ogni ripetizione il personaggio scatta indietro.
// Resta solo l'oscillazione naturale; la velocità del passo serve per sincronizzare i piedi.
function inPlace(c) {
  const t = c.tracks.find(t => /^Bip0\d\.position$/.test(t.name)); if (!t) return c;
  const v = t.values, n = v.length / 3; if (n < 2) return c;
  const dx = v[v.length - 3] - v[0], dz = v[v.length - 1] - v[2];
  const drift = Math.hypot(dx, dz);
  if (drift > 15) { // centimetri: c'è avanzamento vero
    const times = t.times, T = times[times.length - 1] - times[0] || 1;
    for (let i = 0; i < n; i++) { const f = (times[i] - times[0]) / T; v[i * 3] -= dx * f; v[i * 3 + 2] -= dz * f; }
    c.userData = { speed: drift / 100 / c.duration };
  }
  return c;
}
const isKid = n => /Child/.test(n), isFemale = n => /Female/.test(n);
const kidClipCache = {};
function clipFor(av, name) {
  const c = CLIPS[name]; if (!isKid(av)) return c;
  if (kidClipCache[name]) return kidClipCache[name];
  const tracks = c.tracks.map(t => {
    const nt = t.clone(); nt.name = t.name.replace(/^Bip01/, 'Bip02');
    if (t.name === 'Bip01.position') { const v = nt.values.slice(); for (let i = 0; i < v.length; i++) v[i] *= .7; nt.values = v; }
    return nt;
  });
  return kidClipCache[name] = new THREE.AnimationClip(name, c.duration, tracks);
}
const anim = (av, base) => { const pre = isFemale(av) ? 'f_' : 'm_'; return CLIPS[pre + base] ? pre + base : (CLIPS['f_' + base] ? 'f_' + base : 'm_' + base); };
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
const people = [];
function spawn(av, x, z, rotY, animBase, o = {}) {
  const root = SkeletonUtils.clone(AV[av]);
  root.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  const g = new THREE.Group(); g.add(root); g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(.8, .8), blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = .012; g.add(blob);
  const mixer = new THREE.AnimationMixer(root);
  const p = { av, g, root, mixer, actions: {}, kind: o.kind || 'viewer', radius: o.radius ?? .3, speed: rnd(.78, .95), wait: 0 };
  p.play = (base, fade = .5) => {
    const name = base.startsWith('f_') || base.startsWith('m_') ? base : anim(av, base);
    let a = p.actions[name]; if (!a) { a = p.actions[name] = mixer.clipAction(clipFor(av, name)); }
    if (p.cur === a) return a; a.reset(); a.play(); if (p.cur) p.cur.crossFadeTo(a, fade, false); p.cur = a; return a;
  };
  const a = p.play(animBase, 0); a.time = rnd(0, a.getClip().duration);
  people.push(p); return p;
}
function bone(p, name) { let b = null; p.root.traverse(c => { if (!b && c.isBone && c.name.endsWith(name)) b = c; }); return b; }
function attach(p, boneName, mesh, pos, rot) { const b = bone(p, boneName); if (!b) return; const s = 1 / .01; mesh.scale.setScalar(s); mesh.position.copy(pos).multiplyScalar(s); mesh.rotation.set(...rot); b.add(mesh); }

function spotFor(P, dist, lat = 0) { const tang = new THREE.Vector3(P.normal.z, 0, -P.normal.x); return P.center.clone().setY(0).addScaledVector(P.normal, dist).addScaledVector(tang, lat); }
const faceYaw = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

// navigazione per i visitatori che camminano
const adj = {};
function buildGraph() {
  for (const { p, d, rooms } of doorsBuilt.values()) if (rooms.length === 2) { const [A, B] = rooms; (adj[A.key] ||= []).push({ to: B, p, horiz: d.s === 'N' || d.s === 'S' }); (adj[B.key] ||= []).push({ to: A, p, horiz: d.s === 'N' || d.s === 'S' }); }
}
function routeRooms(a, b) {
  const prev = { [a.key]: null }, q = [a];
  while (q.length) { const r = q.shift(); if (r === b) break; for (const e of adj[r.key] || []) if (!(e.to.key in prev)) { prev[e.to.key] = { r, e }; q.push(e.to); } }
  const path = []; let k = b.key; while (prev[k]) { path.unshift(prev[k]); k = prev[k].r.key; } return path;
}
const roomAt = (x, z) => ROOMS.find(r => x > r.x0 + .05 && x < r.x1 - .05 && z > r.z0 + .05 && z < r.z1 - .05);
function planWalker(p) {
  const cur = roomAt(p.g.position.x, p.g.position.z) || p.room;
  const rooms = ROOMS.filter(r => r.paintings?.length);
  const pool = Math.random() < .55 && cur.paintings?.length ? cur.paintings : pick(rooms).paintings;
  const P = pick(pool), target = P.room, wps = [];
  for (const { r, e } of routeRooms(cur, target)) {
    const tw = new THREE.Vector3(e.to.cx - r.cx, 0, e.to.cz - r.cz);
    const dir = e.horiz ? new THREE.Vector3(0, 0, Math.sign(tw.z)) : new THREE.Vector3(Math.sign(tw.x), 0, 0);
    wps.push(e.p.clone().addScaledVector(dir, -1.4), e.p.clone().addScaledVector(dir, 1.4));
  }
  wps.push(spotFor(P, P.giant ? rnd(4, 7) : rnd(1.8, 2.6), rnd(-.6, .6)));
  Object.assign(p, { wps, look: P, room: target, wait: 0 });
}

const used = {};
function nextAv(list) { const k = list[0]; used[k] = ((used[k] ?? Math.floor(Math.random() * list.length)) + 1) % list.length; return list[used[k]]; }
const anyAdult = () => Math.random() < .5 ? nextAv(AV_F) : nextAv(AV_M);
const IDLES = ['idle_neutral_01', 'gestic_thoughtful_01', 'idle_look_around_01', 'headphones_idle', 'idle_neutral_01'];

function addViewer(P, o = {}) {
  const av = o.av || anyAdult(); const pos = spotFor(P, o.dist ?? rnd(1.7, 2.5), o.lat ?? rnd(-.6, .6));
  const idle = o.anim || pick(IDLES);
  const p = spawn(av, pos.x, pos.z, faceYaw(pos.x, pos.z, P.center.x, P.center.z) + rnd(-.12, .12), idle, { kind: 'viewer' });
  p.idleT = rnd(8, 20); return p;
}
function addBenchSitter(b, side = 1, off = 0, o = {}) {
  const [x, z, rot] = b; const av = o.av || anyAdult();
  const nx = Math.sin(rot + Math.PI / 2) * 0, along = new THREE.Vector3(Math.cos(rot), 0, -Math.sin(rot));
  const facing = rot + (side > 0 ? 0 : Math.PI);
  const pos = new THREE.Vector3(x, 0, z).addScaledVector(along, off).add(new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing)).multiplyScalar(.02));
  return spawn(av, pos.x, pos.z, facing, o.anim || pick(['sit_chair_idle_neutral_01', 'sit_chair_idle_neutral_01', 'sit_chair_idle_look_around']), { kind: 'static', radius: 0 });
}
function addPhotographer(P) {
  const av = anyAdult(); const pos = spotFor(P, 2.3, rnd(-.3, .3));
  const p = spawn(av, pos.x, pos.z, faceYaw(pos.x, pos.z, P.center.x, P.center.z), 'take_picture', { kind: 'static' });
  const phone = new THREE.Mesh(new THREE.BoxGeometry(.072, .15, .008), std2('#111', { roughness: .25, metalness: .4 }));
  attach(p, 'R_Hand', phone, new THREE.Vector3(.08, .02, .02), [0, 0, Math.PI / 2]);
  return p;
}
function sketchbook() {
  const t = textTex(256, 192, c => { c.fillStyle = '#fbfaf6'; c.fillRect(0, 0, 256, 192); c.strokeStyle = 'rgba(40,40,40,.75)'; c.lineWidth = 1.4; for (let i = 0; i < 30; i++) { c.beginPath(); c.moveTo(rnd(30, 226), rnd(30, 162)); c.bezierCurveTo(rnd(30, 226), rnd(30, 162), rnd(30, 226), rnd(30, 162), rnd(30, 226), rnd(30, 162)); c.stroke(); } });
  return new THREE.Mesh(new THREE.BoxGeometry(.3, .22, .01), [M.black, M.black, M.black, M.black, new THREE.MeshStandardMaterial({ map: t, roughness: .9 }), M.black]);
}
function addStudent(P, o = {}) { // studente in piedi che prende appunti/schizzi
  const av = o.av || anyAdult(); const pos = spotFor(P, o.dist ?? 2.2, o.lat ?? rnd(-.8, .8));
  const p = spawn(av, pos.x, pos.z, faceYaw(pos.x, pos.z, P.center.x, P.center.z), 'documents_note', { kind: 'static' });
  return p;
}
function addKidOnStool(P, dist, lat) {
  const av = pick(AV_K); const pos = spotFor(P, dist, lat); const yaw = faceYaw(pos.x, pos.z, P.center.x, P.center.z);
  stool(pos.x, pos.z, yaw, .33);
  const p = spawn(av, pos.x, pos.z, yaw, 'sit_chair_idle_neutral_01', { kind: 'static', radius: .35 });
  const sb = sketchbook(); sb.position.set(pos.x + Math.sin(yaw) * .32, .55, pos.z + Math.cos(yaw) * .32); sb.rotation.set(-1.0, yaw, 0, 'YXZ'); scene.add(sb);
  addCollider(pos.x - .25, pos.z - .25, pos.x + .25, pos.z + .25);
  return p;
}
function addKidCrouch(P, dist, lat) {
  const av = pick(AV_K); const pos = spotFor(P, dist, lat); const yaw = faceYaw(pos.x, pos.z, P.center.x, P.center.z);
  const p = spawn(av, pos.x, pos.z, yaw, 'crouch_idle', { kind: 'static', radius: .35 });
  const sb = sketchbook(); sb.position.set(pos.x + Math.sin(yaw) * .45, .012, pos.z + Math.cos(yaw) * .45); sb.rotation.set(-Math.PI / 2, 0, yaw, 'XYZ'); scene.add(sb);
  return p;
}
function addTeacher(P, lat) {
  const pos = spotFor(P, 2.6, lat); const tgt = spotFor(P, 7, 0);
  return spawn('Female_Adult_09', pos.x, pos.z, faceYaw(pos.x, pos.z, tgt.x, tgt.z) + .5, 'f_gestic_presentation_left_01', { kind: 'static' });
}
function addGuard(x, z, rot) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  placeModel('GreenChair_01', g, m => { m.position.z = .02; });
  addCollider(x - .35, z - .35, x + .35, z + .35);
  return spawn('Security_Male_01', x, z, rot, pick(['m_sit_chair_idle_neutral_01', 'm_sit_chair_idle_look_around']), { kind: 'static', radius: 0 });
}
// cavalletto da pittore in faggio: due gambe davanti ad "A", gamba posteriore, asta centrale,
// mensola per la tela e morsetto in alto. La tela guarda verso +Z, dove sta la pittrice.
const EASEL_WOOD = new THREE.MeshStandardMaterial({ ...pbrClone('wood_floor', .25, 2), color: new THREE.Color(1.5, 1.25, 1.0), roughness: .7 });
function beam(a, b, w, d, mat, parent) {
  const v = new THREE.Vector3().subVectors(b, a), len = v.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, d), mat); m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); m.castShadow = true; parent.add(m); return m;
}
function makeEasel(cw, ch) {
  const g = new THREE.Group(), W = EASEL_WOOD, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const top = 2.05, lean = .1; // la parte alta pende un po' all'indietro
  const zAt = y => .1 - lean * y / top;
  for (const s of [-1, 1]) beam(V(s * .34, 0, zAt(0)), V(s * .07, top, zAt(top)), .042, .03, W, g);
  beam(V(0, .45, zAt(.45) - .01), V(0, top + .1, zAt(top + .1) - .01), .045, .03, W, g); // asta centrale
  beam(V(0, top - .05, zAt(top) - .04), V(0, 0, -.62), .036, .028, W, g); // gamba posteriore
  beam(V(-.27, .38, zAt(.38)), V(.27, .38, zAt(.38)), .03, .022, W, g); // traverso basso
  beam(V(0, .62, zAt(.62) - .03), V(0, .5, -.42), .022, .02, W, g); // tirante verso la gamba posteriore
  // mensola con bordino, su cui appoggia la tela
  const ty = .86, tz = zAt(ty) + .045;
  const tray = new THREE.Mesh(new THREE.BoxGeometry(.72, .025, .1), W); tray.position.set(0, ty, tz); tray.castShadow = true; g.add(tray);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(.72, .045, .014), W); lip.position.set(0, ty + .03, tz + .045); g.add(lip);
  for (const s of [-1, 1]) { const br = new THREE.Mesh(new THREE.BoxGeometry(.03, .1, .07), W); br.position.set(s * .16, ty - .06, tz - .01); g.add(br); }
  // tela: telaio in legno chiaro, lino sui bordi, la copia sul davanti
  const tilt = Math.atan(lean / top);
  const cv = new THREE.Group(); cv.position.set(0, ty + .02 + ch / 2 * Math.cos(tilt), tz - .01 - ch / 2 * Math.sin(tilt)); cv.rotation.x = -tilt; g.add(cv);
  const face = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: .85 });
  const c = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, .028), [M.linen, M.linen, M.linen, M.linen, face, M.linen]); c.castShadow = true; cv.add(c);
  // morsetto che blocca la tela in alto
  const cl = new THREE.Mesh(new THREE.BoxGeometry(.11, .05, .06), W); cl.position.set(0, ch / 2 + .02, -.01); cv.add(cl);
  // tavolozza e pennelli sulla mensola
  const pal = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .008, 20), std2('#b58a5a', { roughness: .6 })); pal.scale.set(1.25, 1, .8); pal.position.set(.27, ty + .02, tz + .005); pal.rotation.z = -.05; g.add(pal);
  [['#c0392b', -.06], ['#f1c40f', .0], ['#2e86c1', .06], ['#27ae60', .03]].forEach(([col, dx], i) => { const d = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), std2(col, { roughness: .4 })); d.scale.y = .45; d.position.set(.27 + dx, ty + .028, tz + (i % 2 ? .03 : -.02)); g.add(d); });
  for (let i = 0; i < 3; i++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(.005, .004, .22, 6), std2(['#7b3f1d', '#1d1d1d', '#a0522d'][i], { roughness: .5 })); br.rotation.z = Math.PI / 2 + (i - 1) * .12; br.position.set(-.2 + i * .03, ty + .025, tz + (i - 1) * .02); g.add(br); }
  return { g, face };
}
function addCopyist(P) {
  const lat = (P.w / 2 + 1.0) * (Math.random() < .5 ? -1 : 1); const pos = spotFor(P, 2.5, lat);
  // il retro del cavalletto guarda il quadro (un po' di lato, così la pittrice vede sia l'originale sia la sua tela)
  const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = faceYaw(pos.x, pos.z, P.center.x, P.center.z) + Math.PI + (lat > 0 ? -.4 : .4); scene.add(g);
  const cw = .62, ch = Math.min(.9, cw * P.h / P.w);
  const { g: e, face } = makeEasel(cw * (ch < cw * P.h / P.w ? ch / (cw * P.h / P.w) : 1), ch); g.add(e);
  const tryTex = () => { if (P.low) { face.map = P.low; face.needsUpdate = true; } else setTimeout(tryTex, 500); }; tryTex();
  g.updateMatrixWorld(true);
  const c = g.localToWorld(new THREE.Vector3(0, 0, -.1)); addColliderObj(c.x, c.z, .9, .9, g.rotation.y);
  const pp = g.localToWorld(new THREE.Vector3(.12, 0, .8));
  spawn(nextAv(AV_F), pp.x, pp.z, g.rotation.y + Math.PI, 'documents_note', { kind: 'static' });
}
function addWalker() {
  const rooms = ROOMS.filter(r => r.paintings?.length); const R = pick(rooms); const P = pick(R.paintings);
  const pos = spotFor(P, rnd(2.2, 3.2), rnd(-1, 1));
  const av = anyAdult(); const p = spawn(av, pos.x, pos.z, rnd(0, 6.28), pick(IDLES), { kind: 'walker' });
  p.room = R; planWalker(p); p.wps = p.wps.slice(-1); p.wait = rnd(0, 8);
  return p;
}
async function populate() {
  const R = roomByKey, P = k => R[k].paintings;
  const fig = P('figure');
  await breathe(); addViewer(fig[3]); await breathe(); addViewer(fig[3], { lat: .75 }); await breathe(); addViewer(fig[9], { anim: 'gestic_thoughtful_01' }); await breathe(); addViewer(fig[17]); await breathe(); addViewer(fig[22]);
  await breathe(); addCopyist(fig[12]); await breathe(); addStudent(fig[6]); await breathe(); addStudent(fig[20]);
  await breathe(); addBenchSitter(R.figure.benchSpots[0], 1, .4); await breathe(); addBenchSitter(R.figure.benchSpots[1], -1, -.3);
  // La Nube: classe di bambini sugli sgabelli con la maestra
  const G = R.nube.paintings[0];
  await breathe(); addTeacher(G, -G.w / 2 + .4);
  for (let i = 0; i < 8; i++) { const a = (i / 7 - .5) * 1.5, dist = 4.6 + Math.cos(a) * .6 + (i % 2) * .9; await breathe(); (i % 3 === 1 ? addKidCrouch : addKidOnStool)(G, dist, Math.sin(a) * 4); }
  await breathe(); addViewer(G, { dist: 8, lat: 3.6, anim: 'idle_neutral_01' }); await breathe(); addViewer(G, { dist: 8.3, lat: 3, anim: 'headphones_idle' });
  await breathe(); addGuard(R.nube.x1 - 1.2, R.nube.z1 - 1.6, -Math.PI * .75);
  const blu = P('blu');
  await breathe(); addViewer(blu[2]); await breathe(); addViewer(blu[10], { anim: 'gestic_thoughtful_01' }); await breathe(); addViewer(blu[11]); await breathe(); addViewer(blu[24]); await breathe(); addViewer(blu[24], { lat: .7 }); await breathe(); addViewer(blu[30]);
  await breathe(); addStudent(blu[15]);
  await breathe(); addBenchSitter(R.blu.benchSpots[0], 1, .5); await breathe(); addBenchSitter(R.blu.benchSpots[0], 1, -.5); await breathe(); addBenchSitter(R.blu.benchSpots[1], -1, 0);
  await breathe(); addGuard(R.blu.x1 - 1, R.blu.z0 + 1, -Math.PI * .75);
  const ros = P('rossa'); await breathe(); addPhotographer(ros[1]); await breathe(); addViewer(ros[4]); await breathe(); addViewer(ros[7], { anim: 'gestic_thoughtful_01' });
  const GR = R.granderosso.paintings[0];
  await breathe(); addViewer(GR, { dist: 6, lat: -1 }); await breathe(); addViewer(GR, { dist: 6.2, lat: -.3 }); await breathe(); addBenchSitter(R.granderosso.benchSpots[0], -1, .6);
  const rit = P('ritmi'); await breathe(); addViewer(rit[1]); await breathe(); addViewer(rit[5]); await breathe(); addStudent(rit[9]); await breathe(); addViewer(rit[14], { anim: 'headphones_idle' });
  await breathe(); addGuard(R.ritmi.x0 + 1, R.ritmi.z1 - 1, Math.PI * .75);
  const mat = P('materia'); await breathe(); addViewer(mat[2], { anim: 'gestic_thoughtful_01' }); await breathe(); addViewer(mat[8]); await breathe(); addBenchSitter(R.materia.benchSpots[0], 1, 0);
  const ON = R.onda.paintings[0]; await breathe(); addViewer(ON, { dist: 5, lat: 1 }); await breathe(); addPhotographer(ON);
  // atrio: receptionist
  await breathe(); spawn('Female_Adult_07', 5, 4.85, Math.PI, 'f_idle_neutral_01', { kind: 'static' });
  await breathe(); addBenchSitter(R.atrio.benchSpots[0], 1, .3);
  for (let i = 0; i < (IS_TOUCH ? 5 : 12); i++) { await breathe(); addWalker(); }
}

let whiteOn = false; // museo bianco: niente visitatori
const viewDir = new THREE.Vector3();
function updatePeople(dt, camPos) {
  camera.getWorldDirection(viewDir);
  for (const p of people) {
    if (whiteOn) { p.g.visible = false; continue; }
    const d2 = p.g.position.distanceToSquared(camPos);
    const near = d2 < 40 * 40;
    if (p.kind === 'viewer') {
      p.idleT -= dt; if (p.idleT < 0) { p.idleT = rnd(10, 22); p.play(pick(IDLES), .8); }
    } else if (p.kind === 'walker') {
      if (p.wait > 0) {
        p.wait -= dt; if (p.wait <= 0) { p.faceTo = null; planWalker(p); }
        else if (p.faceTo != null) { let dy = p.faceTo - p.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.g.rotation.y += dy * Math.min(1, dt * 2.5); }
      } else {
        const tgt = p.wps[0];
        if (!tgt) { p.wait = rnd(6, 15); p.faceTo = p.look ? faceYaw(p.g.position.x, p.g.position.z, p.look.center.x, p.look.center.z) : null; p.play(pick(IDLES), .6); }
        else {
          const v = new THREE.Vector3(tgt.x - p.g.position.x, 0, tgt.z - p.g.position.z); const dd = v.length();
          if (dd < .3) p.wps.shift();
          else {
            v.normalize();
            for (const q of people) if (q !== p && q.radius) { const dx = p.g.position.x - q.g.position.x, dz = p.g.position.z - q.g.position.z, e = Math.hypot(dx, dz); if (e < .8 && e > 0) { v.x += dx / e * .5; v.z += dz / e * .5; } }
            { const dx = p.g.position.x - player.pos.x, dz = p.g.position.z - player.pos.z, e = Math.hypot(dx, dz); if (e < 1.1 && e > 0) { v.x += dx / e; v.z += dz / e; } }
            v.normalize();
            let dy = Math.atan2(v.x, v.z) - p.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            p.g.rotation.y += dy * Math.min(1, dt * 4);
            const sp = p.speed * (Math.abs(dy) > 1 ? .5 : 1);
            p.g.position.x += Math.sin(p.g.rotation.y) * sp * dt; p.g.position.z += Math.cos(p.g.rotation.y) * sp * dt;
            const a = p.play('walk_stroll_01', .45); a.timeScale = sp / (a.getClip().userData?.speed || .9);
          }
        }
      }
    }
    p.g.visible = !whiteOn && d2 < 70 * 70;
    if (IS_TOUCH && seenRooms && p.g.visible) {
      const x = p.g.position.x, z = p.g.position.z, r = roomAt(x, z), inRoom = !r || seenRooms.has(r.key);
      p.g.visible = inRoom && (x - camPos.x) * viewDir.x + (z - camPos.z) * viewDir.z > -1.5;
      p.acc = Math.min(.5, (p.acc || 0) + dt); // da lontano bastano meno pose al secondo
      if (p.g.visible && (d2 < 81 || (frames + (p.no ||= 1 + people.indexOf(p))) % 3 === 0)) { p.mixer.update(p.acc); p.acc = 0; }
    } else if (near) p.mixer.update(dt);
  }
}

// ---------- giocatore ----------
const player = { pos: new THREE.Vector3(0, 0, 5.5), yaw: 0, pitch: 0, vel: new THREE.Vector3(), third: false, phase: 0, speed: 0 };
let avatar = null;
const keys = {};
let focus = null, bigMap = false, focusTransition = null, aimed = null;
addEventListener('keydown', e => {
  keys[e.code] = true; if (!started) return;
  if (e.code === 'KeyE') { if (focus) exitFocus(); else if (aimed) enterFocus(aimed); }
  if (e.code === 'KeyM') { if (mapOpen) closeMap(); else openMap(); }
  if (e.code === 'Escape' && mapOpen) { closeMap(); return; }
  if (focus && e.code === 'ArrowRight') stepFocus(1);
  if (focus && e.code === 'ArrowLeft') stepFocus(-1);
  if (e.code === 'Escape') { if (focus) exitFocus(); else { startEl.classList.add('resume'); startEl.classList.remove('hide'); } }
});
addEventListener('keyup', e => keys[e.code] = false);
// ---------- comandi: cerchio-joystick dove clicchi, clic per andare ----------
const joyEl = document.getElementById('joy'), knobEl = document.getElementById('knob'), helpEl = document.getElementById('help');
const JOY_R = 70;
let joy = null, lookDrag = null, autoWalk = null, hoverP = null;
const mouse = { x: -1, y: -1, moved: false };
const ndc = new THREE.Vector2();
const floorMeshes = [], blockMeshes = [];
canvas.addEventListener('contextmenu', e => e.preventDefault());
// comandi da videogioco: metà sinistra = cerchio per muoversi, metà destra = trascina per guardare
// (col mouse: anche tasto destro ovunque). Un tocco/clic senza trascinare = avvicinati al quadro o vai sul pavimento.
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
const looks = new Map();
const lookEl = document.getElementById('lookring');
canvas.addEventListener('pointerdown', e => {
  if (!started) return;
  if (focus) { if (!focusTransition) exitFocus(); return; }
  if (focusTransition) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  document.body.classList.add('used');
  const rightSide = e.clientX > innerWidth * .45;
  if (e.button === 2 || e.button === 1 || rightSide || joy) {
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: e.button !== 0, touch: e.pointerType === 'touch' });
    return;
  }
  joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, active: false, touch: e.pointerType === 'touch' };
});
canvas.addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true;
  const L = looks.get(e.pointerId);
  if (L) {
    if (!L.moved && Math.hypot(e.clientX - L.x0, e.clientY - L.y0) > 8) { L.moved = true; helpEl.classList.remove('on'); if (lookEl && L.touch) { lookEl.style.left = L.x0 + 'px'; lookEl.style.top = L.y0 + 'px'; lookEl.classList.add('on'); } }
    if (L.moved) { const k = L.touch ? .0065 : .0042; player.yaw -= (e.clientX - L.x) * k; player.pitch = clamp(player.pitch - (e.clientY - L.y) * k, -1.15, 1.15); autoWalk = null; }
    L.x = e.clientX; L.y = e.clientY; return;
  }
  if (!joy || e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.x0, dy = e.clientY - joy.y0; const d = Math.hypot(dx, dy);
  if (!joy.active && d > 8) { joy.active = true; autoWalk = null; joyEl.style.left = joy.x0 + 'px'; joyEl.style.top = joy.y0 + 'px'; joyEl.classList.add('on'); helpEl.classList.remove('on'); }
  if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
  joy.dx = dx / JOY_R; joy.dy = dy / JOY_R; knobEl.style.transform = `translate(${dx}px,${dy}px)`;
});
function endPointer(e) {
  const L = looks.get(e.pointerId);
  if (L) { looks.delete(e.pointerId); if (lookEl) lookEl.classList.remove('on'); if (!L.moved) clickAt(e.clientX, e.clientY); return; }
  if (!joy || e.pointerId !== joy.id) return;
  const wasClick = !joy.active; joy = null; joyEl.classList.remove('on'); knobEl.style.transform = '';
  if (wasClick) clickAt(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
// salto (spazio o pulsante su touch) e schermo intero
let jumpV = 0, jumpY = 0;
const jump = () => { if (started && !focus && jumpY <= 0.001) jumpV = 3.1; };
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); jump(); } });
document.getElementById('jumpBtn')?.addEventListener('pointerdown', e => { e.stopPropagation(); jump(); });
document.getElementById('fsBtn')?.addEventListener('click', () => {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) { try { const p = f.call(el); if (p && p.catch) p.catch(() => {}); } catch (_) { } } }
});
if (TOUCH) document.body.classList.add('touch');
canvas.addEventListener('wheel', e => { if (!started || focus) return; player.pitch = clamp(player.pitch - e.deltaY * .0012, -1.1, 1.1); e.preventDefault(); }, { passive: false });
function pickAt(x, y) {
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); ray.far = 60;
  const hit = ray.intersectObjects([...canvasMeshes, ...floorMeshes, ...blockMeshes], false)[0];
  if (!hit) return null;
  if (hit.object.userData.painting) return { painting: hit.object.userData.painting, dist: hit.distance };
  if (floorMeshes.includes(hit.object)) return { floor: hit.point.clone(), dist: hit.distance };
  return null;
}
const walkMark = new THREE.Mesh(new THREE.RingGeometry(.22, .3, 40), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: .85, depthWrite: false }));
walkMark.rotation.x = -Math.PI / 2; walkMark.visible = false; scene.add(walkMark);
function clickAt(x, y) {
  const p = pickAt(x, y); if (!p) return;
  if (p.painting && p.dist < 30) { autoWalk = null; enterFocus(p.painting); return; }
  if (p.floor && roomAt(p.floor.x, p.floor.z)) { autoWalk = { t: p.floor.setY(0), stuck: 0, last: player.pos.clone() }; walkMark.position.set(p.floor.x, .02, p.floor.z); walkMark.visible = true; helpEl.classList.remove('on'); }
}
function doEnter() {
  if (startEl.classList.contains('hide')) return;
  startEl.classList.add('hide'); document.body.classList.add('inmuseo'); dispatchEvent(new Event('museoenter'));
  try {
  if (!started) {
    started = true; stage('visita'); setTimeout(() => store.set('museo-crash', null), 20000); player.pos.set(0, 0, 5.5); player.yaw = 0; player.pitch = 0;
    // volo morbido dalla vista d'ingresso all'altezza degli occhi
    focusTransition = { from: { pos: camera.position.clone(), q: camera.quaternion.clone() }, to: null, t: 0, back: true, dur: 2.8 };
    setTimeout(() => helpEl.classList.add('on'), 1800); setTimeout(() => helpEl.classList.remove('on'), 6500);
  }
  } catch (e) { showError(errText(e, 'entrata')); }
}
let lastEnter = 0;
const tapEnter = e => { if (enterBtn.disabled) return; const now = performance.now(); if (now - lastEnter < 600) return; lastEnter = now; if (e.type === 'touchend') e.preventDefault(); doEnter(); };
enterBtn.addEventListener('click', tapEnter);
enterBtn.addEventListener('touchend', tapEnter, { passive: false });
document.getElementById('prompt').addEventListener('click', () => { if (aimed) enterFocus(aimed); });

// ---------- osserva un quadro ----------
const focusEl = document.getElementById('focus'), hudEl = document.getElementById('hud');
const ray = new THREE.Raycaster();
function camForPainting(P) {
  const fovV = THREE.MathUtils.degToRad(camera.fov), fovH = 2 * Math.atan(Math.tan(fovV / 2) * camera.aspect);
  const W = P.w + P.fw * 2 + .2, H = P.h + P.fw * 2 + .2;
  const d = Math.max(H / 2 / Math.tan(fovV / 2), W / 2 / Math.tan(fovH / 2)) * 1.12 + .1;
  const pos = P.center.clone().addScaledVector(P.normal, d);
  return { pos, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, P.center, new THREE.Vector3(0, 1, 0))) };
}
function fillFocus(P) {
  document.getElementById('fTitle').textContent = TITLES[P.id] || 'Senza titolo';
  const list = P.room.paintings, i = list.indexOf(P);
  document.getElementById('fMeta').textContent = `Inv. ${P.id} · ${P.room.name} · ${i + 1} di ${list.length}`;
}
function enterFocus(P) { helpEl.classList.remove('on'); focus = P; setHi(P, true); focusTransition = { from: { pos: camera.position.clone(), q: camera.quaternion.clone() }, to: camForPainting(P), t: 0, back: false }; fillFocus(P); focusEl.classList.add('on'); hudEl.style.opacity = 0; }
function stepFocus(dir) { if (!focus) return; const list = focus.room.paintings; const P = list[(list.indexOf(focus) + dir + list.length) % list.length]; focus = P; setHi(P, true); fillFocus(P); focusTransition = { from: { pos: camera.position.clone(), q: camera.quaternion.clone() }, to: camForPainting(P), t: 0, back: false }; }
function exitFocus() {
  if (!focus) return; const P = focus; const sp = spotFor(P, Math.max(2, P.h * 1.4), 0); player.pos.set(sp.x, 0, sp.z); resolve(player.pos, .32);
  player.yaw = Math.atan2(-(P.center.x - sp.x), -(P.center.z - sp.z)); player.pitch = 0;
  focusTransition = { from: { pos: camera.position.clone(), q: camera.quaternion.clone() }, to: null, t: 0, back: true };
  focus = null; focusEl.classList.remove('on'); hudEl.style.opacity = 1;
}
document.getElementById('fBack').onclick = exitFocus;
document.getElementById('fNext').onclick = () => stepFocus(1);
document.getElementById('fPrev').onclick = () => stepFocus(-1);

// ---------- luce "cotta": calcolata una volta all'avvio e salvata nei colori dei vertici ----------
// per ogni punto di muri e pavimento: luce del lucernario (o della cupola), lampade e faretti sui quadri,
// luce rimbalzata, e angoli/spigoli che si scuriscono come in una stanza vera
const BK = { step: .3 };
function bakeRoomLight(R) {
  const { x0, x1, z0, z1, h, cx, cz } = R;
  // sorgente dal soffitto: lucernario rettangolare, o apertura della cupola nell'atrio
  const sky = [];
  if (R.dome) { for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) { const r = 6.6 * Math.sqrt((i + .5) / 6), a = (j + i * .5) / 12 * Math.PI * 2; sky.push([cx + Math.cos(a) * r, h, cz + Math.sin(a) * r]); } }
  else { const m = 2.2, lw = R.W - 2 * m, ld = R.D - 2 * m, n = 5; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sky.push([cx - lw / 2 + lw * (i + .5) / n, h, cz - ld / 2 + ld * (j + .5) / n]); }
  const skyA = (R.dome ? Math.PI * 6.6 * 6.6 : (R.W - 4.4) * (R.D - 4.4)) / sky.length, skyL = R.dim ? .35 : R.dome ? .8 : 1;
  // lampade: sui quadri con cornice dorata una lampada da quadro, sugli altri un faretto dal soffitto
  const lamps = [];
  for (const P of R.paintings || []) {
    const n = P.normal, t = new THREE.Vector3(n.z, 0, -n.x);
    if (P.giant) { for (const k of [-.3, 0, .3]) { const o = P.center.clone().addScaledVector(n, 4).addScaledVector(t, k * P.w); o.y = h - .6; lamps.push({ o, d: P.center.clone().addScaledVector(t, k * P.w).sub(o).normalize(), I: 5, k: 6 }); } continue; }
    if (P.group.children.some(c => c.isGroup)) {
      const lw = Math.max(.35, P.w * .5), top = P.center.y + P.h / 2 + P.fw + .13;
      for (const k of [-.4, 0, .4]) { const o = P.center.clone().addScaledVector(n, .2).addScaledVector(t, k * lw); o.y = top; lamps.push({ o, d: new THREE.Vector3(0, -1, 0).addScaledVector(n, -.28).normalize(), I: .55, k: 3 }); }
    } else {
      const o = P.center.clone().addScaledVector(n, 1.7); o.y = Math.min(h - .5, P.center.y + 2.3);
      lamps.push({ o, d: P.center.clone().sub(o).normalize(), I: 4.5 * (R.dim ? 1.6 : 1), k: 16 });
    }
  }
  const q = new THREE.Vector3(), N = new THREE.Vector3();
  const direct = (px, py, pz, nx, ny, nz) => {
    let e = 0;
    for (const s of sky) { const dx = s[0] - px, dy = s[1] - py, dz = s[2] - pz, r2 = dx * dx + dy * dy + dz * dz + .05, r = Math.sqrt(r2); const cp = (dx * nx + dy * ny + dz * nz) / r; if (cp > 0) e += cp * (dy / r) / r2; }
    e *= skyA * skyL / Math.PI;
    for (const L of lamps) {
      const dx = px - L.o.x, dy = py - L.o.y, dz = pz - L.o.z, r2 = dx * dx + dy * dy + dz * dz; if (r2 > 49) continue; const r = Math.sqrt(r2) || 1e-3;
      const cp = -(dx * nx + dy * ny + dz * nz) / r; if (cp <= 0) continue;
      const ca = (dx * L.d.x + dy * L.d.y + dz * L.d.z) / r; if (ca <= 0) continue;
      e += L.I * Math.pow(ca, L.k) * cp / (r2 + .04);
    }
    return e;
  };
  // spigoli: ogni superficie perpendicolare vicina toglie un po' di luce rimbalzata
  const ao = (px, py, pz, nx, ny, nz) => {
    let a = 1; const f = d => 1 - .62 * Math.exp(-Math.max(0, d) / .9);
    if (Math.abs(ny) < .5) { a *= f(py); a *= f(h - py) * .5 + .5; } // vicino al pavimento (e un po' al soffitto)
    if (Math.abs(nx) < .5) { a *= f(px - x0); a *= f(x1 - px); }
    if (Math.abs(nz) < .5) { a *= f(pz - z0); a *= f(z1 - pz); }
    return a;
  };
  const surf = [];
  const collect = (mesh, isFloor) => {
    const g = mesh.geometry, p = g.attributes.position, nrm = g.attributes.normal;
    if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
    mesh.updateMatrixWorld(); const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); N.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
      // solo le facce che guardano dentro la sala
      if (!isFloor && ((q.x - cx) * N.x + (q.z - cz) * N.z >= 0 || Math.abs(N.y) > .5)) continue;
      if (q.x < x0 - .5 || q.x > x1 + .5 || q.z < z0 - .5 || q.z > z1 + .5) continue;
      const d = direct(q.x, q.y + (isFloor ? .02 : 0), q.z, N.x, N.y, N.z);
      surf.push({ g, i, d, a: ao(q.x, q.y, q.z, N.x, N.y, N.z), floor: isFloor });
    }
  };
  if (R.wallMesh) collect(R.wallMesh, false);
  if (R.floorMesh) collect(R.floorMesh, true);
  // luce rimbalzata: una parte della luce media della sala, che arriva ovunque ma meno negli angoli
  const avg = surf.reduce((s, v) => s + v.d, 0) / (surf.length || 1), bounce = avg * (R.style === 'damask' || R.dim ? .45 : .75);
  for (const v of surf) v.e = v.d * (.6 + .4 * v.a) + bounce * v.a;
  // normalizzo per superficie: la luminosità media resta quella di prima, cambia solo come è distribuita
  for (const fl of [true, false]) {
    const L = surf.filter(v => v.floor === fl); if (!L.length) continue;
    const m = L.reduce((s, v) => s + v.e, 0) / L.length;
    for (const v of L) { const f = clamp(Math.pow(v.e / m, .9) * (fl ? 1 : R.style === "plaster" && !R.dim ? .8 : .9), .28, 2.4); v.g.attributes.color.setXYZ(v.i, f, f, f); }
  }
  R.wallMesh && (R.wallMesh.geometry.attributes.color.needsUpdate = true);
  R.floorMesh && (R.floorMesh.geometry.attributes.color.needsUpdate = true);
}

// ---------- costruzione mondo ----------
for (const R of ROOMS) { await breathe(); buildRoom(R); }
await breathe(); buildDoorFrames(); buildGraph();
for (const R of ROOMS) if (R.art) await hangRoom(R);
for (const R of ROOMS) { await breathe(); bakeRoomLight(R); }
await furnish(); await breathe(); atrioDecor();
built = true; updateLoad();
Promise.race([peoplePromise, new Promise(r => setTimeout(r, TMO * 1.5))]).then(async () => {
  if (stuck.length) showError('Alcuni file non hanno risposto in tempo (' + stuck.slice(0, 6).join(', ') + '). Il museo si apre lo stesso.');
  try {
    if (Object.keys(CLIPS).length && Object.keys(AV).length >= AV_F.length + AV_M.length + AV_K.length + 1) {
      await populate(); if (whiteOn) setWhite(true);
    }
  } catch (e) { loadErrors.push('persone: ' + e.message); }
  if (loadErrors.length) showError('Alcune persone non sono state caricate (' + loadErrors.length + '). Il museo funziona lo stesso.');
  peopleReady = true; updateLoad(); stage('pronto');
  if (LITE) showError(prevRun ? `La volta scorsa l'iPad ha chiuso il museo (fase: ${prevRun}). Ora parte la versione leggera, senza visitatori.` : 'Versione leggera: senza visitatori.');
});

// ---------- HUD ----------
const mini = document.getElementById('mini'), mctx = mini.getContext('2d');
const promptEl = document.getElementById('prompt'), roomEl = document.getElementById('roomname');
let curRoom = null, roomToast = 0;
// ---------- pianta grande: tocca una sala per andarci ----------
const bmEl = document.getElementById('bigmap'), bmCanvas = document.getElementById('bmCanvas'), bmCtx = bmCanvas.getContext('2d'), fadeEl = document.getElementById('fade');
let mapOpen = false, bmHover = null, bmBox = null;
function bmLayout() {
  const r = bmCanvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
  bmCanvas.width = Math.round(r.width * dpr); bmCanvas.height = Math.round(r.height * dpr);
  const pad = 30 * dpr; bmBox = { dpr, r, ...planXf(pad, pad, bmCanvas.width - pad * 2, bmCanvas.height - pad * 2) };
}
function drawBig() {
  if (!bmBox) bmLayout();
  const c = bmCtx, { s, X, Y, dpr } = bmBox; c.clearRect(0, 0, bmCanvas.width, bmCanvas.height);
  for (const r of ROOMS) {
    const x = X(r.x0), y = Y(r.z0), w = (r.x1 - r.x0) * s, h = (r.z1 - r.z0) * s, hov = r === bmHover, here = r === curRoom;
    c.fillStyle = hov ? 'rgba(227,194,122,.42)' : here ? 'rgba(227,194,122,.2)' : 'rgba(255,255,255,.07)'; c.fillRect(x, y, w, h);
    c.strokeStyle = hov ? '#e3c27a' : 'rgba(255,255,255,.55)'; c.lineWidth = (hov ? 2.5 : 1.5) * dpr; c.strokeRect(x, y, w, h);
    const n = r.giant ? '1 opera' : r.art ? DATA.rooms[r.art].ids.length + ' opere' : 'ingresso';
    c.textAlign = 'center'; c.fillStyle = hov ? '#fff' : 'rgba(243,239,230,.92)';
    const fs = Math.max(11, Math.min(22, w / 9 / dpr)) * dpr; c.font = `800 ${fs}px "DM Sans", sans-serif`;
    const words = r.name.split(' '); const lines = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : [r.name];
    lines.forEach((l, i) => c.fillText(l, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * fs * 1.05));
    c.font = `500 ${Math.max(9, fs * .45)}px "DM Sans", sans-serif`; c.fillStyle = 'rgba(227,194,122,.9)'; c.fillText(n.toUpperCase(), x + w / 2, y + h / 2 + (lines.length / 2) * fs * 1.05 + fs * .55);
  }
  for (const { p, d } of doorsBuilt.values()) { const horiz = d.s === 'N' || d.s === 'S'; c.fillStyle = 'rgba(16,15,13,1)'; if (horiz) c.fillRect(X(p.x - d.w / 2), Y(p.z) - 4 * dpr, d.w * s, 8 * dpr); else c.fillRect(X(p.x) - 4 * dpr, Y(p.z - d.w / 2), 8 * dpr, d.w * s); }
  // tu sei qui
  c.save(); c.translate(X(player.pos.x), Y(player.pos.z)); c.rotate(-player.yaw);
  c.fillStyle = '#e3c27a'; c.beginPath(); c.moveTo(0, -14 * dpr); c.lineTo(9 * dpr, 10 * dpr); c.lineTo(0, 5 * dpr); c.lineTo(-9 * dpr, 10 * dpr); c.closePath(); c.fill(); c.restore();
}
function bmRoomAt(e) {
  if (!bmBox) return null; const { r, dpr, s } = bmBox;
  const px = (e.clientX - r.left) * dpr, py = (e.clientY - r.top) * dpr;
  return ROOMS.find(R => px >= bmBox.X(R.x0) && px <= bmBox.X(R.x1) && py >= bmBox.Y(R.z0) && py <= bmBox.Y(R.z1)) || null;
}
function openMap() { if (!started || mapOpen) return; if (focus) exitFocus(); mapOpen = true; helpEl.classList.remove('on'); bmEl.hidden = false; requestAnimationFrame(() => { bmEl.classList.add('on'); bmLayout(); drawBig(); }); }
function closeMap() { mapOpen = false; bmEl.classList.remove('on'); setTimeout(() => { if (!mapOpen) bmEl.hidden = true; }, 350); }
function goToRoom(R) {
  let pos, yaw;
  if (R.key === 'atrio') { pos = new THREE.Vector3(0, 0, 5.5); yaw = 0; }
  else { const d = R.doors[0], si = sideInfo(R, d.s); pos = si.pt(d.c, WT + 2.6); yaw = Math.atan2(-si.n.x, -si.n.z); }
  closeMap(); fadeEl.classList.add('on'); autoWalk = null;
  setTimeout(() => { player.pos.copy(pos); player.vel.set(0, 0, 0); player.yaw = yaw; player.pitch = 0; setTimeout(() => fadeEl.classList.remove('on'), 120); }, 380);
}
mini.style.pointerEvents = 'auto'; mini.style.cursor = 'pointer';
mini.addEventListener('click', openMap);
bmCanvas.addEventListener('pointermove', e => { const R = bmRoomAt(e); if (R !== bmHover) { bmHover = R; bmCanvas.style.cursor = R ? 'pointer' : 'default'; drawBig(); } });
bmCanvas.addEventListener('click', e => { const R = bmRoomAt(e); if (R) goToRoom(R); });
document.getElementById('bmClose').addEventListener('click', closeMap);
bmEl.addEventListener('click', e => { if (e.target === bmEl) closeMap(); });
addEventListener('resize', () => { if (mapOpen) { bmLayout(); drawBig(); } });

// mappetta rotonda tipo radar: centrata su di te, girata dove guardi, mostra solo i dintorni
// e si "disegna" man mano che esplori (le zone mai visitate restano al buio)
const PPM = 6, RADAR_M = 13;
let planCv = null, fogCv = null, visCv = null, lastFog = null;
function radarInit() {
  const w = Math.ceil((WB.x1 - WB.x0) * PPM), h = Math.ceil((WB.z1 - WB.z0) * PPM);
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  planCv = mk(); fogCv = mk(); visCv = mk();
  drawPlan(planCv.getContext('2d'), 0, 0, w, h, {});
}
function revealFog() {
  const p = player.pos; if (lastFog && Math.hypot(p.x - lastFog.x, p.z - lastFog.z) < .7) return; lastFog = { x: p.x, z: p.z };
  const fx = (p.x - WB.x0) * PPM, fz = (p.z - WB.z0) * PPM, r = 11 * PPM, f = fogCv.getContext('2d');
  const g = f.createRadialGradient(fx, fz, r * .45, fx, fz, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  f.fillStyle = g; f.beginPath(); f.arc(fx, fz, r, 0, 7); f.fill();
  const v = visCv.getContext('2d'); v.globalCompositeOperation = 'source-over'; v.clearRect(0, 0, visCv.width, visCv.height);
  v.drawImage(planCv, 0, 0); v.globalCompositeOperation = 'destination-in'; v.drawImage(fogCv, 0, 0); v.globalCompositeOperation = 'source-over';
}
function drawMini() {
  if (!planCv) radarInit();
  revealFog();
  const S = mini.width, h = S / 2, k = h / (RADAR_M * PPM), c = mctx;
  c.clearRect(0, 0, S, S); c.save();
  c.beginPath(); c.arc(h, h, h - 2, 0, 7); c.clip();
  c.fillStyle = 'rgba(14,13,11,.78)'; c.fillRect(0, 0, S, S);
  c.translate(h, h); c.rotate(player.yaw); c.scale(k, k);
  c.translate(-(player.pos.x - WB.x0) * PPM, -(player.pos.z - WB.z0) * PPM);
  if (curRoom) { c.fillStyle = 'rgba(216,180,106,.16)'; c.fillRect((curRoom.x0 - WB.x0) * PPM, (curRoom.z0 - WB.z0) * PPM, (curRoom.x1 - curRoom.x0) * PPM, (curRoom.z1 - curRoom.z0) * PPM); }
  c.drawImage(visCv, 0, 0);
  c.fillStyle = 'rgba(255,255,255,.55)';
  if (!whiteOn) for (const p of people) { const dx = p.g.position.x - player.pos.x, dz = p.g.position.z - player.pos.z; if (dx * dx + dz * dz > RADAR_M * RADAR_M) continue; c.beginPath(); c.arc((p.g.position.x - WB.x0) * PPM, (p.g.position.z - WB.z0) * PPM, 2.4 / k, 0, 7); c.fill(); }
  c.restore();
  // tu: freccia fissa verso l'alto
  c.fillStyle = '#e3c27a'; c.beginPath(); c.moveTo(h, h - S * .075); c.lineTo(h + S * .05, h + S * .055); c.lineTo(h, h + S * .025); c.lineTo(h - S * .05, h + S * .055); c.closePath(); c.fill();
  // N che gira sul bordo
  const na = player.yaw - Math.PI / 2, nr = h - S * .085;
  c.font = `600 ${Math.round(S * .085)}px "DM Sans", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(243,239,230,.85)';
  c.fillText('N', h + Math.cos(na) * nr, h + Math.sin(na) * nr);
}
function onRoomChange(R) {
  if (audio) audio.wet.gain.value = R.giant || R.dome ? .95 : .5;
  curRoom = R; roomEl.querySelector('span').textContent = R.name; roomEl.querySelector('small').textContent = R.key === 'atrio' ? 'Ingresso' : 'Sala';
  roomEl.classList.add('on'); roomToast = 3.2;
  const near = new Set([R.key, ...(adj[R.key] || []).map(e => e.to.key)]);
  if (IS_TOUCH) { touchHi(); return; }
  for (const P of paintings) setHi(P, P.room.key === R.key || (near.has(P.room.key) && P.room.paintings.length < 22));
}
// iPhone/iPad: alta definizione per i quadri piu' vicini (ognuno ~4 MB di memoria grafica), gli altri restano leggeri
const HI_N = LITE ? 8 : 16;
function touchHi() {
  if (whiteOn) return;
  const pp = player.pos;
  const byDist = paintings.filter(P => !P.giant).map(P => [P, (P.center.x - pp.x) ** 2 + (P.center.z - pp.z) ** 2]).sort((a, b) => a[1] - b[1]);
  const keep = new Set(byDist.slice(0, HI_N).filter(x => x[1] < 22 * 22).map(x => x[0])); if (focus) keep.add(focus);
  for (const P of paintings) if (!P.giant) setHi(P, keep.has(P));
}
if (IS_TOUCH) setInterval(() => { if (started) try { touchHi(); } catch (e) {} }, 700);
let spotT = 0;
function updateSpots(camPos) {
  const cand = paintings.filter(P => P.center.distanceToSquared(camPos) < 15 * 15 && !P.giant).sort((a, b) => a.center.distanceToSquared(camPos) - b.center.distanceToSquared(camPos)).slice(0, SPOTS.length);
  SPOTS.forEach((s, i) => {
    const P = cand[i]; if (!P) { s.intensity = 0; return; }
    const R = P.room; s.position.copy(P.center).addScaledVector(P.normal, 1.7); s.position.y = Math.min(R.h - .5, P.center.y + 2.3);
    s.target.position.copy(P.center); s.target.updateMatrixWorld();
    const dist = s.position.distanceTo(P.center); s.angle = clamp(Math.atan((Math.max(P.w, P.h) / 2 + P.fw + .35) / dist), .2, .8);
    s.intensity = R.dim ? 26 : 14;
  });
}

// ---------- pulviscolo nella luce dei lucernari ----------
const dust = (() => {
  const N = 700, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = rnd(-9, 9); pos[i * 3 + 1] = rnd(.3, 6.5); pos[i * 3 + 2] = rnd(-9, 9); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ map: radialTex('rgba(255,248,230,1)', 'rgba(255,248,230,0)'), size: .014, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();
function updateDust(dt, t) {
  const a = dust.geometry.attributes.position, c = camera.position;
  for (let i = 0; i < a.count; i++) {
    let x = a.getX(i) + Math.sin(t * .2 + i) * .02 * dt, y = a.getY(i) + (Math.sin(t * .13 + i * 1.7) * .03 - .012) * dt, z = a.getZ(i) + Math.cos(t * .17 + i) * .02 * dt;
    if (y < .2) y = 6.5; if (x - c.x > 9) x -= 18; if (x - c.x < -9) x += 18; if (z - c.z > 9) z -= 18; if (z - c.z < -9) z += 18;
    a.setXYZ(i, x, y, z);
  }
  a.needsUpdate = true;
}

// ---------- suoni: passi con l'eco della sala e silenzio di fondo ----------
let audio = null, soundOn = true, lastStep = 0;
function initAudio() {
  if (audio) return;
  try {
    const ac = new AudioContext(), master = ac.createGain(); master.gain.value = .9; master.connect(ac.destination);
    const len = Math.floor(ac.sampleRate * 2.8), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
    const conv = ac.createConvolver(); conv.buffer = ir; const wet = ac.createGain(); wet.gain.value = .5; conv.connect(wet).connect(master);
    const nb = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate), nd = nb.getChannelData(0); let last = 0;
    for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; nd[i] = last * 3.2; }
    const room = ac.createBufferSource(); room.buffer = nb; room.loop = true; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const rg = ac.createGain(); rg.gain.value = .05; room.connect(lp).connect(rg).connect(master); room.start();
    const sb = ac.createBuffer(1, Math.floor(ac.sampleRate * .14), ac.sampleRate), sd = sb.getChannelData(0);
    for (let i = 0; i < sd.length; i++) { const t = i / ac.sampleRate; sd[i] = (Math.random() * 2 - 1) * Math.exp(-t * 46) + Math.sin(t * 2 * Math.PI * 110) * Math.exp(-t * 60) * .6; }
    audio = { ac, master, conv, wet, sb };
  } catch (e) { audio = null; }
}
function footstep() {
  if (!audio || !soundOn) return;
  const { ac, master, conv, sb } = audio; const s = ac.createBufferSource(); s.buffer = sb; s.playbackRate.value = .85 + Math.random() * .3;
  const stone = curRoom && (curRoom.floor === 'stone' || curRoom.floor === 'marble');
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (stone ? 1700 : 950) + Math.random() * 350; bp.Q.value = .8;
  const g = ac.createGain(); g.gain.value = stone ? .45 : .38; s.connect(bp).connect(g); g.connect(master); g.connect(conv); s.start();
}
const soundBtn = document.getElementById('sound');
if (soundBtn) soundBtn.addEventListener('click', () => { soundOn = !soundOn; soundBtn.textContent = soundOn ? 'Suono: attivo' : 'Suono: spento'; if (audio) audio.master.gain.value = soundOn ? .9 : 0; });

// ---------- loop ----------
const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
let intro = 0, frames = 0;
let qAcc = 0, qN = 0, qLevel = IS_TOUCH ? 1 : 0;
function adapt(dt) {
  if (document.hidden || qLevel >= 3) return; qAcc += dt; qN++;
  if (qAcc > 4) { const fps = qN / qAcc; qAcc = 0; qN = 0; if (fps < 36 && fps > 4) { qLevel++; if (qLevel === 1) { gtao.enabled = false; } else if (qLevel === 2 && bloom) { bloom.enabled = false; } else if (qLevel === 2) { pixelRatio = 1; renderer.setPixelRatio(1); composer.setPixelRatio(1); } else { pixelRatio = .8; renderer.setPixelRatio(.8); composer.setPixelRatio(.8); } } }
}
// ogni sala in un gruppo: da dove ci si trova si accendono solo le sale visibili attraverso le porte
const roomG = {}; let seenRooms = null;
const matSig = m => { let k = m.type; for (const p of ['roughness', 'metalness', 'bumpScale', 'emissiveIntensity', 'envMapIntensity', 'opacity', 'transparent', 'blending', 'side', 'depthWrite', 'alphaTest', 'vertexColors', 'polygonOffset', 'toneMapped']) k += '|' + m[p]; for (const p of ['color', 'emissive']) k += '|' + (m[p] ? m[p].r + ',' + m[p].g + ',' + m[p].b : ''); for (const p in m) if (m[p] && m[p].isTexture) k += '|' + p + m[p].uuid; return k + (m.normalScale ? m.normalScale.x + ',' + m.normalScale.y : ''); };
// cornici, lampade, cartellini e arredi fatti dello stesso materiale diventano un pezzo solo: stesso aspetto, molti meno disegni
const NIENTE = new THREE.MeshBasicMaterial({ visible: false });
async function mergeStatic(root) {
  root.updateMatrixWorld(true); const sets = new Map(), all = [];
  root.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.visible || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    const g = o.geometry, multi = Array.isArray(o.material), n = g.index ? g.index.count : g.attributes.position.count;
    const parts = multi ? g.groups.map(q => ({ m: o.material[q.materialIndex], s: q.start, c: q.count, q })) : [{ m: o.material, s: 0, c: n }];
    const rec = { o, multi, left: parts.length }; let any = false;
    for (const p of parts) {
      if (!p.m || p.m.isMeshPhysicalMaterial || p.m.isShaderMaterial || p.m.userData.white || (p.m.vertexColors && !g.attributes.color)) continue;
      const k = matSig(p.m) + (o.castShadow ? 'C' : '') + (o.receiveShadow ? 'R' : '') + o.renderOrder; p.rec = rec; any = true; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(p);
    }
    if (any) all.push(rec);
  });
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), nuovi = [];
  for (const list of sets.values()) {
    if (list.length < 2) continue; await breathe();
    const m = list[0].m, col = m.vertexColors; let I = 0; for (const p of list) I += p.c;
    const P = [], N = [], U = [], C = [], idx = new Uint32Array(I); let at = 0, base = 0;
    for (const p of list) {
      const o = p.rec.o, g = o.geometry, a = g.attributes, ix = g.index, map = new Map(), flip = o.matrixWorld.determinant() < 0; nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < p.c; i++) {
        const j = flip ? p.s + i - i % 3 + 2 - i % 3 : p.s + i, q = ix ? ix.getX(j) : j; let t = map.get(q);
        if (t === undefined) {
          t = base++; map.set(q, t); v.fromBufferAttribute(a.position, q).applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z);
          if (a.normal) v.fromBufferAttribute(a.normal, q).applyMatrix3(nm).normalize(); else v.set(0, 1, 0); N.push(v.x, v.y, v.z);
          if (a.uv) U.push(a.uv.getX(q), a.uv.getY(q)); else U.push(0, 0); if (col) C.push(a.color.getX(q), a.color.getY(q), a.color.getZ(q));
        }
        idx[at++] = t;
      }
      if (p.rec.multi) (p.rec.via ||= new Set()).add(p.q);
      p.rec.left--; await breathe();
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (col) G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    G.setIndex(new THREE.BufferAttribute(base < 65536 ? new Uint16Array(idx) : idx, 1));
    const M1 = new THREE.Mesh(G, m), s = list[0].rec.o; M1.castShadow = s.castShadow; M1.receiveShadow = s.receiveShadow; M1.renderOrder = s.renderOrder; nuovi.push(M1);
  }
  for (const M1 of nuovi) root.add(M1);
  for (const r of all) {
    if (!r.left) { if (r.o.children.length) r.o.material = NIENTE; else r.o.removeFromParent(); }
    else if (r.via) { const g = r.o.geometry, h = new THREE.BufferGeometry(); h.index = g.index; h.attributes = g.attributes; h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox; h.groups = g.groups.filter(q => !r.via.has(q)); r.o.geometry = h; }
  }
}
async function groupRooms() {
  const skip = new Set([walkMark, dust, ringG, sun.target, ...people.map(p => p.g)]), box = new THREE.Box3();
  scene.updateMatrixWorld();
  for (const o of [...scene.children]) {
    if (skip.has(o) || o.isLight || o.isCamera || o.isPoints || !o.visible) continue; let light = false; o.traverse(c => { if (c.isLight) light = true; }); if (light) continue;
    box.setFromObject(o); if (box.isEmpty()) continue;
    const R = ROOMS.find(r => box.min.x > r.x0 - .6 && box.max.x < r.x1 + .6 && box.min.z > r.z0 - .6 && box.max.z < r.z1 + .6); if (!R) continue;
    const g = roomG[R.key] ||= new THREE.Group(); if (!g.parent) scene.add(g); g.add(o);
  }
  scene.updateMatrixWorld(); cullRooms();
  for (const g of Object.values(roomG)) if (g.visible) await mergeStatic(g);
  // arredi e quadri non si muovono: inutile ricalcolarne la posizione a ogni fotogramma
  for (const g of Object.values(roomG)) { g.updateMatrixWorld(true); g.updateMatrixWorld = () => {}; }
  for (const p of people) { const up = p.g.updateMatrixWorld; p.g.updateMatrixWorld = function (f) { if (this.visible) up.call(this, f); }; }
}
function cullRooms() {
  if (whiteOn || !Object.keys(roomG).length) return;
  const cx = camera.position.x, cz = camera.position.z, seen = new Set(), H = Math.PI;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const go = (R, c, h, path) => { // c,h: direzione e mezza ampiezza di ciò che si vede passando dalle porte
    seen.add(R.key);
    for (const e of adj[R.key] || []) {
      if (path.includes(e.to.key)) continue; const w = 2.9, ax = e.p.x + (e.horiz ? w : 0), az = e.p.z + (e.horiz ? 0 : w), bx = e.p.x - (e.horiz ? w : 0), bz = e.p.z - (e.horiz ? 0 : w);
      let nc = c, nh = h;
      if (Math.abs(e.horiz ? cz - e.p.z : cx - e.p.x) > 1.2) {
        const a = Math.atan2(ax - cx, az - cz), d = wrap(Math.atan2(bx - cx, bz - cz) - a), m = a + d / 2, k = Math.abs(d) / 2;
        if (h < H) { const o = wrap(m - c), lo = Math.max(-h, o - k), hi = Math.min(h, o + k); if (lo >= hi) continue; nc = c + (lo + hi) / 2; nh = (hi - lo) / 2; } else { nc = m; nh = k; }
      }
      go(e.to, nc, nh, [...path, e.to.key]);
    }
  };
  const seeds = ROOMS.filter(r => cx > r.x0 - 1.2 && cx < r.x1 + 1.2 && cz > r.z0 - 1.2 && cz < r.z1 + 1.2);
  if (!seeds.length) { for (const g of Object.values(roomG)) g.visible = true; seenRooms = null; return; }
  const v = camera.getWorldDirection(new THREE.Vector3()), flat = Math.hypot(v.x, v.z) > .3, half = Math.min(H, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) / Math.max(.3, Math.hypot(v.x, v.z)) + .25);
  for (const r of seeds) go(r, flat ? Math.atan2(v.x, v.z) : 0, flat ? half : H, [r.key]);
  for (const k in roomG) roomG[k].visible = seen.has(k); seenRooms = seen;
}
// prova generale prima di aprire: programmi grafici e immagini passano alla scheda grafica poco per volta,
// così l'ingresso nel museo non scatta
async function warmLater(list, sale) {
  const nap = ms => new Promise(r => setTimeout(r, ms));
  while (!started) await nap(500); await nap(2500);
  for (const g of sale) { while (whiteOn) await nap(500); try { await mergeStatic(g); } catch (e) { console.warn(e); } }
  for (const o of list) {
    const tex = new Set(); o.traverse(c => { for (const m of [].concat(c.material || [])) for (const k in m) if (m[k] && m[k].isTexture && m[k].image && !m[k].isRenderTargetTexture) tex.add(m[k]); });
    for (const t of tex) { while (document.hidden || whiteOn) await nap(500); if (t.version > 0 && renderer.properties.get(t).__version !== t.version) { const im = t.image; if (im.decode) await im.decode().catch(() => {}); try { renderer.initTexture(t); } catch (e) {} await nap(50); } }
  }
}
async function warmUp() {
  const say = p => { warmP = p; updateLoad(); };
  const t0 = performance.now(), late = () => performance.now() - t0 > 15000;
  camera.position.set(0, 1.75, 6.6); camera.lookAt(0, 3.0, -14); camera.updateMatrixWorld(); scene.updateMatrixWorld();
  if (IS_TOUCH && !whiteOn) { await groupRooms(); say(.04); }
  // telefono: prima solo ciò che si vede dall'ingresso; il resto si prepara poco per volta durante la visita
  const rg = new Set(Object.values(roomG)), far = p => { const r = seenRooms && roomAt(p.g.position.x, p.g.position.z); return r && !seenRooms.has(r.key); }, lontani = new Set(people.filter(far).map(p => p.g)), dopo = [];
  const kids = scene.children.filter(o => !o.isLight && !rg.has(o) && !lontani.has(o)); for (const g of rg) if (g.visible) kids.push(...g.children); else dopo.push(g); dopo.push(...lontani);
  if (IS_TOUCH) warmLater(dopo, [...rg].filter(g => !g.visible));
  for (let i = 0; i < kids.length; i++) {
    await breathe(); renderer.setRenderTarget(composer.renderTarget1);
    try { renderer.compile(kids[i], camera, scene); } finally { renderer.setRenderTarget(null); }
    if (i % 8 === 0) say(.3 * i / kids.length);
  }
  // su telefono e tablet solo le immagini in vista: la memoria grafica è poca
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const tex = new Set();
  for (const kid of IS_TOUCH ? kids : [scene]) kid.traverse(o => { if (!o.material || (IS_TOUCH && o.isMesh && !o.isSkinnedMesh && !fr.intersectsObject(o))) return; for (const m of [].concat(o.material)) for (const k in m) if (m[k] && m[k].isTexture && m[k].image && !m[k].isRenderTargetTexture) tex.add(m[k]); });
  const list = [...tex], seenIm = new Set();
  for (let i = 0; i < list.length && !late(); i += 24) {
    const part = list.slice(i, i + 24), dec = [];
    for (const t of part) { const im = t.image; if (im instanceof HTMLImageElement && im.decode && !seenIm.has(im)) { seenIm.add(im); dec.push(im.decode().catch(() => {})); } }
    if (dec.length) await Promise.race([Promise.all(dec), new Promise(r => setTimeout(r, 500))]);
    for (const t of part) { await breathe(8); if (t.version > 0) try { renderer.initTexture(t); } catch (e) {} }
    say(.3 + .35 * i / list.length);
  }
  say(.65);
  renderer.setRenderTarget(composer.renderTarget1);
  let cp; try { cp = renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(null); }
  await Promise.race([cp, new Promise(r => setTimeout(r, 6000))]);
  // le forme passano alla scheda grafica a gruppi: si disegna (di nascosto) un pezzo di museo per volta
  const lit = o => { let l = false; o.traverse(c => { if (c.isLight) l = true; }); return l; };
  const parts = kids.filter(o => o.visible && !lit(o)), au = renderer.shadowMap.autoUpdate; let size = 6;
  // i visitatori sono i più pesanti: per ultimi e uno alla volta
  const alive = new Set(parts.filter(o => { let k = false; o.traverse(c => { if (c.isSkinnedMesh) k = true; }); return k; }));
  parts.sort((a, b) => alive.has(a) - alive.has(b));
  for (let i = 0; i < parts.length;) {
    await breathe(alive.has(parts[i]) ? 9 : 0); const t = performance.now(); let n = alive.has(parts[i]) ? 1 : size; if (n > 1) { const k = parts.slice(i, i + n).findIndex(o => alive.has(o)); if (k > 0) n = k; }
    const now = new Set(parts.slice(i, i + n)); i += n;
    const off = parts.filter(o => !now.has(o) && o.visible); for (const o of off) o.visible = false;
    try { renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(composer.renderTarget1); renderer.render(scene, camera); }
    finally { renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = au; for (const o of off) o.visible = true; }
    const ms = performance.now() - t; size = ms < 8 ? Math.min(64, size * 2) : ms > 14 ? Math.max(1, size >> 1) : size;
    say(.65 + .2 * Math.min(1, i / parts.length));
  }
  for (let i = 0; i < 3; i++) { await frame(); await frame(); warmNow = true; try { tickBody(); } finally { warmNow = false; } say(.86 + i * .04); }
}
let tickErr = 0;
function tick() {
  try { tickBody(); } catch (e) { if (tickErr++ < 1) showError(errText(e, 'disegno')); }
  requestAnimationFrame(tick);
}
function tickBody() {
  if (!started && !warmNow) return;
  frames++;
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  if (started && !focus && !focusTransition) {
    fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)); right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const want = new THREE.Vector3();
    if (keys.KeyW || keys.ArrowUp) want.add(fwd); if (keys.KeyS || keys.ArrowDown) want.sub(fwd);
    if (keys.KeyD) want.add(right); if (keys.KeyA) want.sub(right);
    if (keys.ArrowLeft) player.yaw += 1.6 * dt; if (keys.ArrowRight) player.yaw -= 1.6 * dt;
    const run = keys.ShiftLeft || keys.ShiftRight;
    if (want.lengthSq()) { want.normalize().multiplyScalar(run ? 4.2 : 1.6); autoWalk = null; }
    // cerchio-joystick: su/giù = avanti/indietro, sinistra/destra = gira
    if (joy && joy.active) {
      const dz = v => Math.abs(v) < .15 ? 0 : (v - Math.sign(v) * .15) / .85;
      const f = -dz(joy.dy), r = dz(joy.dx);
      const fast = Math.hypot(f, r) > .92 ? 1.6 : 1;
      want.addScaledVector(fwd, f * 2.0 * fast);
      if (joy.touch || looks.size) want.addScaledVector(right, r * 1.7 * fast); else player.yaw -= r * 1.7 * dt;
      if (!looks.size) player.pitch *= Math.max(0, 1 - dt * 1.2);
    }
    // clic sul pavimento: cammina fin lì da solo
    if (autoWalk) {
      const d = new THREE.Vector3(autoWalk.t.x - player.pos.x, 0, autoWalk.t.z - player.pos.z), len = d.length();
      if (len < .3) { autoWalk = null; walkMark.visible = false; }
      else {
        d.normalize(); want.addScaledVector(d, Math.min(1.7, len * 1.5 + .4));
        let dy = Math.atan2(-d.x, -d.z) - player.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); player.yaw += dy * Math.min(1, dt * 3.5);
        autoWalk.stuck += dt; if (autoWalk.stuck > 1) { if (player.pos.distanceTo(autoWalk.last) < .25) { autoWalk = null; walkMark.visible = false; } else { autoWalk.stuck = 0; autoWalk.last.copy(player.pos); } }
      }
    } else walkMark.visible = false;
    player.vel.lerp(want, Math.min(1, dt * 8)); player.pos.addScaledVector(player.vel, dt); resolve(player.pos, .32);
    for (const p of people) if (p.radius) { const dx = player.pos.x - p.g.position.x, dz = player.pos.z - p.g.position.z, d = Math.hypot(dx, dz), m = p.radius + .3; if (d < m && d > 0) { player.pos.x += dx / d * (m - d); player.pos.z += dz / d * (m - d); } }
    player.speed = player.vel.length(); if (jumpY <= 0) player.phase += dt * player.speed * 3.6;
    if (jumpV || jumpY > 0) { jumpY += jumpV * dt; jumpV -= 9.8 * dt; if (jumpY <= 0) { jumpY = 0; jumpV = 0; footstep(); } }
  }
  // telecamera
  if (!started) { intro += dt * .05; camera.position.set(Math.sin(intro) * 2.5, 1.75, 6.6); camera.lookAt(Math.sin(intro * .7) * 3, 3.0, -14); }
  else if (focusTransition) { const ft = focusTransition; ft.t = Math.min(1, ft.t + dt / (ft.dur || 1.1)); const k = ease(ft.t); const to = ft.back ? playerCamTarget() : ft.to; camera.position.lerpVectors(ft.from.pos, to.pos, k); camera.quaternion.slerpQuaternions(ft.from.q, to.q, k); if (ft.t >= 1) focusTransition = null; }
  else if (focus) { const to = camForPainting(focus); camera.position.copy(to.pos); camera.quaternion.copy(to.q); }
  else { const c = playerCamTarget(); camera.position.copy(c.pos); camera.quaternion.copy(c.q); }

  if (IS_TOUCH) cullRooms();
  if (peopleReady) updatePeople(dt, camera.position);
  const R = roomAt(player.pos.x, player.pos.z);
  if (started && R && R !== curRoom) onRoomChange(R);
  if (roomToast > 0) { roomToast -= dt; if (roomToast <= 0) roomEl.classList.remove('on'); }
  aimed = null;
  if (started && !focus && !focusTransition && !joy?.active && mouse.x >= 0 && (frames % 3 === 0)) {
    const p = pickAt(mouse.x, mouse.y);
    hoverP = p?.painting && p.dist < 30 ? p.painting : null;
    canvas.style.cursor = hoverP ? 'zoom-in' : (p?.floor ? 'pointer' : 'default');
    if (hoverP) { promptEl.style.left = mouse.x + 'px'; promptEl.style.top = (mouse.y + 26) + 'px'; }
  }
  if (focus || joy?.active) hoverP = null;
  aimed = hoverP;
  promptEl.classList.toggle('on', !!aimed);
  spotT -= dt; if (spotT < 0) { spotT = .25; updateSpots(camera.position); }
  const sc = started ? player.pos : camera.position; sun.position.set(sc.x + 2, 24, sc.z + 3); sun.target.position.set(sc.x, 0, sc.z);
  if (started) { drawMini(); adapt(dt); }
  updateDust(dt, t); filmPass.uniforms.uTime.value = t;
  if (started && !focus && player.speed > .35) { const st = Math.floor(player.phase / Math.PI); if (st !== lastStep) { lastStep = st; footstep(); } }
  updateRefl(started && !whiteOn && qLevel < 2);
  if (IS_TOUCH) { renderer.shadowMap.autoUpdate = !!warmNow; renderer.shadowMap.needsUpdate = frames % 3 === 0; }
  composer.render(dt);
}
const camTmp = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
function playerCamTarget() {
  eul.set(player.pitch, player.yaw, 0); camTmp.q.setFromEuler(eul);
  { const k = Math.min(1, player.speed / 1.6), bob = Math.abs(Math.sin(player.phase)) * .028 * k, sway = Math.sin(player.phase) * .012 * k; camTmp.pos.set(player.pos.x + Math.cos(player.yaw) * sway, 1.64 + bob + jumpY, player.pos.z - Math.sin(player.yaw) * sway); }
  return camTmp;
}
// ---------- museo bianco: un unico corridoio circolare, opere a destra e a sinistra, nessuna stanza ----------
// è un luogo a parte (lontano dal museo): pavimento grigio chiaro, muri e soffitto bianchi, quadri senza cornice
const RING_C = new THREE.Vector3(0, 0, 600), RING_W = 6;
const WHITE_FLOOR = new THREE.MeshStandardMaterial({ color: 0x9c9b98, roughness: .5 });
const WHITE_WALL_IN = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, emissive: 0x303030 });
const WHITE_WALL_OUT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, emissive: 0x303030, side: THREE.BackSide });
const WHITE_CEIL = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x9a9a98, side: THREE.BackSide });
const RING = { key: 'anello', name: 'Tutte le opere', paintings: [], ri: 0, ro: 0, h: 5 };
let ringG = null, museumPose = null;
function buildRing() {
  ringG = new THREE.Group(); ringG.position.copy(RING_C); ringG.visible = false; scene.add(ringG);
  // grandi formati ridotti (max 5,5 m) e sul muro esterno; gli altri alternati per bilanciare i due lati
  const items = paintings.map(P => { const k = P.giant ? Math.min(1, 5.5 / P.w) : 1; return { P, w: P.w * k, h: P.h * k }; });
  const outer = [], inner = []; let So = 0, Si = 0; const GAP = 1.3;
  for (const it of items.filter(i => i.P.giant)) { outer.push(it); So += it.w + GAP * 2; }
  for (const it of items.filter(i => !i.P.giant)) { if (Si <= So - RING_W * 2 * Math.PI) { inner.push(it); Si += it.w + GAP; } else if (Si + RING_W * 2 * Math.PI < So) { inner.push(it); Si += it.w + GAP; } else if (inner.length * 1 <= outer.length) { inner.push(it); Si += it.w + GAP; } else { outer.push(it); So += it.w + GAP; } }
  const ri = Math.max(Si / (2 * Math.PI), So / (2 * Math.PI) - RING_W) + .3, ro = ri + RING_W;
  const H = Math.max(4.6, ...items.map(i => i.h + 1.6));
  Object.assign(RING, { ri, ro, h: H });
  // architettura: due cilindri, pavimento e soffitto ad anello
  const floor = new THREE.Mesh(new THREE.RingGeometry(ri - .01, ro + .01, 160, 1), WHITE_FLOOR); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; ringG.add(floor); floorMeshes.push(floor);
  const ceil = new THREE.Mesh(new THREE.RingGeometry(ri - .01, ro + .01, 160, 1), WHITE_CEIL); ceil.rotation.x = -Math.PI / 2; ceil.position.y = H; ringG.add(ceil);
  const wi = new THREE.Mesh(new THREE.CylinderGeometry(ri, ri, H, 160, 1, true), WHITE_WALL_IN); wi.position.y = H / 2; ringG.add(wi); blockMeshes.push(wi);
  const wo = new THREE.Mesh(new THREE.CylinderGeometry(ro, ro, H, 160, 1, true), WHITE_WALL_OUT); wo.position.y = H / 2; ringG.add(wo); blockMeshes.push(wo);
  // quadri: sul muro esterno guardano verso il centro, su quello interno verso fuori
  const hang = (list, r, sign, startA) => {
    const C = 2 * Math.PI * r, T = list.reduce((s, i) => s + i.w, 0), gap = (C - T) / list.length; let s = gap / 2;
    for (const it of list) {
      const a = startA + (s + it.w / 2) / r * sign; s += it.w + gap;
      const radial = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), normal = radial.clone().multiplyScalar(-sign);
      const sag = sign < 0 ? it.w * it.w / (8 * r) : 0; // sul muro convesso i bordi sporgerebbero nel muro
      const y = it.P.giant ? .5 + it.h / 2 : Math.max(1.5, it.h / 2 + .45);
      const pos = radial.clone().multiplyScalar(r).addScaledVector(normal, .03 + sag).setY(y);
      const side = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: .9 });
      const cv = new THREE.Mesh(new THREE.BoxGeometry(it.w, it.h, .035), [side, side, side, side, it.P.mat, side]);
      cv.position.copy(pos); cv.lookAt(pos.clone().add(normal)); cv.castShadow = true; ringG.add(cv);
      const Q = { id: it.P.id, orig: it.P, room: RING, mesh: cv, mat: it.P.mat, w: it.w, h: it.h, fw: 0, normal, center: pos.clone().add(RING_C).addScaledVector(normal, .02), giant: it.P.giant };
      cv.userData.painting = Q; canvasMeshes.push(cv); RING.paintings.push(Q); it.P.ring = Q;
    }
  };
  hang(outer, ro, 1, 0); hang(inner, ri, -1, Math.PI);
  // ordine di visita: lungo il giro, prima un lato poi l'altro
  RING.paintings.sort((A, B) => (A.normal.dot(new THREE.Vector3(A.center.x - RING_C.x, 0, A.center.z - RING_C.z)) > 0) - (B.normal.dot(new THREE.Vector3(B.center.x - RING_C.x, 0, B.center.z - RING_C.z)) > 0) || Math.atan2(A.center.x - RING_C.x, A.center.z - RING_C.z) - Math.atan2(B.center.x - RING_C.x, B.center.z - RING_C.z));
}
// nel corridoio si resta tra i due muri
function ringClamp(p, r) {
  const dx = p.x - RING_C.x, dz = p.z - RING_C.z, d = Math.hypot(dx, dz) || 1;
  const k = clamp(d, RING.ri + r, RING.ro - r) / d; p.x = RING_C.x + dx * k; p.z = RING_C.z + dz * k;
}
function showMuseum(show) {
  for (const o of scene.children) { if (o.isLight || o === ringG || o === sun.target) continue; if (!show) { if (o.userData.vis === undefined) o.userData.vis = o.visible; o.visible = false; } else if (o.userData.vis !== undefined) { o.visible = o.userData.vis; delete o.userData.vis; } }
}
const TM0 = renderer.toneMapping; let envSaved = null, ringHiT = 0;
function setWhite(on) {
  if (on === whiteOn && ringG) { if (on) showMuseum(false); return; }
  if (!ringG) buildRing();
  whiteOn = on;
  if (focus) { focus = null; focusEl.classList.remove('on'); hudEl.style.opacity = 1; } focusTransition = null; autoWalk = null;
  // tutto il museo si spegne, resta solo l'anello (e viceversa)
  showMuseum(!on); ringG.visible = on;
  if (on) {
    museumPose = { pos: player.pos.clone(), yaw: player.yaw, pitch: player.pitch };
    const r = (RING.ri + RING.ro) / 2; player.pos.set(RING_C.x, 0, RING_C.z + r); player.yaw = -Math.PI / 2; player.pitch = 0;
    curRoom = RING; roomEl.querySelector('span').textContent = 'Sergio Masi'; roomEl.querySelector('small').textContent = RING.paintings.length + ' opere'; roomEl.classList.add('on'); roomToast = 3.2;
  } else if (museumPose) { player.pos.copy(museumPose.pos); player.yaw = museumPose.yaw; player.pitch = museumPose.pitch; curRoom = null; }
  player.vel.set(0, 0, 0);
  scene.background.set(on ? 0xe9e7e2 : 0x1a1612); hemi.color.set(on ? 0xffffff : 0xfff6ea); renderer.toneMapping = on ? THREE.NeutralToneMapping : TM0;
  if (on) { if (scene.environment) envSaved = scene.environment; scene.environment = null; } else if (envSaved) scene.environment = envSaved;
  hemi.intensity = on ? 2.3 : 1.3; hemi.groundColor.set(on ? 0xdedede : 0xcbbca6); sun.color.set(on ? 0xffffff : 0xfff3e2); document.body.classList.toggle('white', on);
  renderer.toneMappingExposure = on ? 1.0 : 1.15;
  store.set('museo-white', on ? '1' : null);
  const b = document.getElementById('whiteBtn'); if (b) { b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); }
  ringHi();
}
// alta definizione per i quadri vicini anche nell'anello
function ringHi() {
  if (!whiteOn || !ringG) return;
  const pp = player.pos, N = IS_TOUCH ? HI_N : 28;
  const near = RING.paintings.filter(Q => !Q.giant).map(Q => [Q.orig, (Q.center.x - pp.x) ** 2 + (Q.center.z - pp.z) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, N).map(x => x[0]);
  const keep = new Set(near); if (focus) keep.add(focus.orig || focus);
  for (const P of paintings) if (!P.giant) setHi(P, keep.has(P));
}
setInterval(() => { if (started && whiteOn) try { ringHi(); } catch (e) {} }, 700);
document.getElementById('whiteBtn')?.addEventListener('click', e => { e.stopPropagation(); setWhite(!whiteOn); });
if (store.get('museo-white') === '1') { const w = () => { if (started) setWhite(true); else setTimeout(w, 300); }; w(); }

window.DBG = { roomG, get seen() { return seenRooms && [...seenRooms]; }, get load() { return [loadDone, loadTotal, warmP, warmed]; }, REFL, bloom, setWhite, canvasStats, renderer, scene, camera, composer, gtao, get frames() { return frames; }, get ft() { return focusTransition; }, player, paintings, ROOMS, people, start() { started = true; startEl.classList.add('hide'); document.body.classList.add('inmuseo'); }, focus: P => enterFocus(P), exit: () => exitFocus() };
const fitScreen = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); };
addEventListener('resize', fitScreen);
{ const z = renderer.getSize(new THREE.Vector2()); if (z.x !== innerWidth || z.y !== innerHeight) fitScreen(); }
tick();
