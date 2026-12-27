// 3D view of the real case (parts exported from the CAD files). three.js is loaded only when the section comes near.
const COLORS = [
  ['Ruby Red', '#721932', '#fff1dc', '#ecd3da'], ['Sakura Pink', '#f6aec3', '#4d1440', '#fbe3ea'],
  ['Lavender Dream', '#c6a9e2', '#4d1440', '#e6daf4'], ['Sky Blue', '#9fc6ec', '#4d1440', '#d8e8f8'],
  ['Magic Mint', '#a6dcba', '#4d1440', '#d8f1e3'], ['Moon Pearl', '#f1e6e2', '#4d1440', '#e3d9e4'],
  ['Midnight Black', '#1e1e1f', '#fff1dc', '#d5d2da'], ['Butter Cream', '#fbe99a', '#4d1440', '#fbf1c9']];
const HINGE = [-3, 24.9], OPEN = 160 * Math.PI / 180;
const $ = id => document.getElementById(id);
const sec = $('model'), stage = $('stage'), lid = $('lid'), snd = $('snd'), sw = $('swatches');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let cur = 0, open = false, sound = true, view = null;

/* ---- lid sounds, made in the browser ---- */
let ac, noiseBuf;
function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC(); noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state !== 'running') ac.resume();
  return ac;
}
function env(t, peak, attack, len) {
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  g.connect(ac.destination); return g;
}
function tone(t, f0, f1, peak, len, type = 'sine', attack = 0.003) {
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + len); o.connect(env(t, peak, attack, len)); o.start(t); o.stop(t + len + 0.02);
}
function hiss(t, f0, f1, q, peak, attack, len) {
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(); s.buffer = noiseBuf; b.type = 'bandpass'; b.Q.value = q;
  b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + len);
  s.connect(b); b.connect(env(t, peak, attack, len)); s.start(t, Math.random() * 0.3); s.stop(t + len + 0.02);
}
function openSound() {
  if (!sound || !audio()) return; const t = ac.currentTime + 0.02;
  hiss(t, 3200, 2200, 2, 0.5, 0.002, 0.05); tone(t, 420, 180, 0.22, 0.08, 'triangle');       // magnet lets go
  hiss(t + 0.06, 500, 1500, 0.8, 0.12, 0.25, 0.75);                                          // cover swings
  [1319, 1568, 2093, 2637].forEach((f, i) => tone(t + 0.5 + i * 0.09, f, f, 0.07, 0.9));     // little stars
}
function closeSound(delay) {
  if (!sound || !audio()) return; const t = ac.currentTime + 0.02;
  if (delay > 0.2) hiss(t, 1300, 450, 0.8, 0.11, 0.2, delay);
  const e = t + delay; tone(e, 150, 62, 0.6, 0.2); hiss(e, 900, 300, 0.9, 0.45, 0.002, 0.09); // cover lands
  hiss(e + 0.03, 3600, 2600, 2.5, 0.4, 0.001, 0.04); tone(e + 0.03, 520, 260, 0.16, 0.06, 'triangle'); // magnet snaps
}

/* ---- controls ---- */
sw.innerHTML = COLORS.map((c, i) => `<button type="button" id="c${i}" data-i="${i}" aria-pressed="${!i}"><i style="background:${c[1]}"></i>${c[0]}</button>`).join('');
function setColor(i) {
  cur = i; sec.style.setProperty('--tint', COLORS[i][3]);
  [...sw.children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  if (view) view.color();
}
function setOpen(v) {
  if (!view || v === open) return; open = v;
  lid.textContent = open ? 'ปิดฝา' : 'เปิดฝา';
  const d = view.lid(open); open ? openSound() : closeSound(d);
}
sw.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setColor(+b.dataset.i); });
lid.addEventListener('click', () => setOpen(!open));
snd.addEventListener('click', () => { sound = !sound; snd.setAttribute('aria-pressed', sound); snd.textContent = sound ? 'เสียง: เปิด' : 'เสียง: ปิด'; });

/* ---- scene ---- */
async function build() {
  const [T, { OrbitControls }, { RoomEnvironment }, buf] = await Promise.all([
    import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js'),
    fetch('model.bin?v=2').then(r => { if (!r.ok) throw Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })]);
  const hl = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), geo = {};
  let o = 4 + hl;
  for (const [n, nv, ni] of meta) {
    const g = geo[n] = new T.BufferGeometry(), p = new Float32Array(new Int16Array(buf, o, nv * 3)).map(v => v / 200);
    o += Math.ceil(nv * 6 / 4) * 4;
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(buf, o, nv * 4), 4, true)); o += nv * 4;
    g.setIndex(new T.BufferAttribute(new Uint32Array(buf, o, ni), 1)); o += ni * 4;
  }
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = T.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 10, 2000);
  const pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
  const sun = new T.DirectionalLight('#fff4e4', 2.1); sun.position.set(90, 190, 190); sun.target.position.set(20, 46, 10);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.25; sun.shadow.bias = -0.0005; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -130, right: 90, top: 100, bottom: -90, near: 40, far: 500 }); scene.add(sun, sun.target);

  const std = (color, rough, metal = 0) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const book = std('#fff', 0.5), gold = std('#e6ab45', 0.34, 0.45), word = std('#fff', 0.5);
  const mats = { body: book, panel: book, cover: book, insert: book, gold, text: word, pages: std('#f6ead2', 0.85), key: gold, screws: std('#8d8f96', 0.35, 0.8), mirror: std('#dfe6ee', 0.06, 1) };
  const root = new T.Group(), door = new T.Group(); root.add(door); scene.add(root);
  door.position.set(HINGE[0], 0, HINGE[1]);
  const pick = [];
  for (const n in geo) {
    const m = new T.Mesh(geo[n], mats[n]); m.castShadow = n !== 'mirror'; m.receiveShadow = true; m.userData.n = n;
    if (['cover', 'mirror', 'insert', 'gold', 'text'].includes(n)) { m.position.set(-HINGE[0], 0, -HINGE[1]); door.add(m); } else root.add(m);
    pick.push(m);
  }
  const block = new T.Mesh(new T.BoxGeometry(50, 86, 5.8), std('#0b0a0e', 0.3)); block.position.set(33, 46, 20); root.add(block);
  const tex = await new T.TextureLoader().loadAsync('img/home.png'); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const lcd = new T.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0 });
  const scr = new T.Mesh(new T.PlaneGeometry(43.6, 58.05), lcd); scr.position.set(11.2 + 21.8, 19.99 + 29.03, 23); root.add(scr); pick.push(scr);
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const x = sc.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(50,10,30,.42)'); gr.addColorStop(1, 'rgba(50,10,30,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const floor = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  r.domElement.setAttribute('role', 'img'); r.domElement.setAttribute('aria-label', 'โมเดล 3D ของ TAROMI ลากเพื่อหมุนดู'); stage.append(r.domElement);
  const ctl = new OrbitControls(cam, r.domElement); ctl.enableZoom = false; ctl.enablePan = false; ctl.enableDamping = true; ctl.minPolarAngle = 0.5; ctl.maxPolarAngle = 1.75;
  r.domElement.style.touchAction = 'pan-y';                       // a vertical swipe still scrolls the page
  let turnA = 0, turnB = 0, ang = 0, from = 0, to = 0, t0 = 0, dur = 0, dirty = true, seen = true, last = 0;
  const target = new T.Vector3(), off = new T.Vector3().setFromSphericalCoords(1, 1.36, -0.42); cam.position.copy(off);
  function frame() {                                              // keep the whole book in view, closed or open
    const k = (1 - Math.cos(Math.min(ang, Math.PI))) / 2, tan = Math.tan(cam.fov * Math.PI / 360);
    target.set(33 - 36 * k, 48, 13); off.copy(cam.position).sub(ctl.target).normalize();
    const dist = Math.max(66 / tan, (52 + 36 * k) / (tan * cam.aspect)) + 12;
    ctl.target.copy(target); cam.position.copy(target).addScaledVector(off, dist);
    floor.scale.set(110 + 90 * k, 62, 1); floor.position.set(33 - 36 * k, -4, 12);
  }
  function size() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); frame(); dirty = true; }
  view = {
    color() { book.color.set(COLORS[cur][1]); word.color.set(COLORS[cur][2]); book.roughness = cur === 6 ? 0.42 : 0.5; dirty = true; },
    lid(v) { from = ang; to = v ? OPEN : 0; dur = calm ? 0.01 : Math.max(0.15, (v ? 1.15 : 0.85) * Math.abs(to - from) / OPEN); t0 = performance.now(); turnA = ctl.getAzimuthalAngle(); turnB = v ? 0.1 : -0.42; dirty = true; return dur; }
  };
  function tick(now) {
    requestAnimationFrame(tick); if (!seen) return;
    if (t0) {
      const p = Math.min(1, Math.max(0, (now - t0) / 1000 / dur)), e = to > from ? 1 - (1 - p) ** 3 : p * p;   // opens softly, falls shut
      ang = from + (to - from) * e; door.rotation.y = -ang; const l = Math.max(0, Math.min(1, (ang / OPEN - 0.45) / 0.4)); lcd.color.setScalar(l);
      const s = new T.Spherical().setFromVector3(cam.position.clone().sub(ctl.target)); s.theta = turnA + (turnB - turnA) * p * p * (3 - 2 * p);
      cam.position.setFromSpherical(s).add(ctl.target);                                    // turn to face the screen
      frame(); dirty = true; if (p === 1) t0 = 0;
    }
    if (ctl.update() || dirty) { dirty = false;
      const a = ctl.getAzimuthalAngle() + 0.55; sun.position.set(sun.target.position.x + 200 * Math.sin(a), 190, sun.target.position.z + 200 * Math.cos(a)); // light stays over the viewer's shoulder
      r.render(scene, cam); }
  }
  let down; const ray = new T.Raycaster();
  r.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  r.domElement.addEventListener('click', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const b = r.domElement.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
    if (ray.intersectObjects(pick, false).length) setOpen(!open);
  });
  const ro = new ResizeObserver(size); ro.observe(stage);
  const vis = new IntersectionObserver(es => { seen = es[0].isIntersecting; dirty = true; }); vis.observe(stage);
  view.color(); size(); requestAnimationFrame(tick);
  stage.classList.add('ready'); lid.disabled = false;
}
const near = new IntersectionObserver(es => {
  if (!es.some(e => e.isIntersecting)) return; near.disconnect();
  build().catch(err => { console.error(err); view = null; $('wait').textContent = 'เปิดโมเดล 3D ในเบราว์เซอร์นี้ไม่ได้ ลองอัปเดตเบราว์เซอร์หรือโหลดหน้าใหม่'; });
}, { rootMargin: '500px' });
near.observe(sec); setColor(0);
