import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import { stoesst, huelle } from './kollision.js';
import { zuordnen } from './kabel.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
if (!location.search.includes('ohnebvh')) THREE.Mesh.prototype.raycast = acceleratedRaycast;   // Klick und Hover über BVH

// Koordinaten: three.js rechnet in Metern mit Y nach oben (glTF), die API spricht CAD:
// Millimeter, X rechts, Y nach hinten, Z nach oben.
const zuCad = v => [v.x * 1000, -v.z * 1000, v.y * 1000].map(n => Math.round(n * 10) / 10);
const vonCad = ([x, y, z]) => new THREE.Vector3(x / 1000, z / 1000, -y / 1000);
const ACHSE = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1), z: new THREE.Vector3(0, 1, 0) };
const mm = n => n.toFixed(1).replace('.', ',');
const $ = id => document.getElementById(id);
const ICH = Math.random().toString(36).slice(2, 10);

const view = $('view');
const dunkel = matchMedia('(prefers-color-scheme: dark)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
view.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(dunkel ? 0x1b1b1a : 0xf3f2ee);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
const sonne = new THREE.DirectionalLight(0xffffff, 1.4);
sonne.position.set(1, 2, 1.5);
scene.add(sonne);
const cam = new THREE.PerspectiveCamera(35, 1, 0.005, 50);
cam.add(new THREE.DirectionalLight(0xffffff, 0.6));
scene.add(cam);
const ctl = new OrbitControls(cam, renderer.domElement);
ctl.enableDamping = true;
ctl.dampingFactor = 0.12;

const modell = new THREE.Group();
scene.add(modell);
const marken = new THREE.Group();
scene.add(marken);
const box = new THREE.Box3(), mitte = new THREE.Vector3(), groesse = new THREE.Vector3();
const ebene = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);

let projekt, gruppen = [], teile = new Map(), licht = null;
let z = { auswahl: [], versteckt: [], stufen_aus: [], explosion: 0, schnitt: null, kamera: null, roentgen: false, deckkraft: {}, lage: {} };
const markiert = new Map();
let stoss = new Map();                  // bewegtes Teil -> Teile, an die es neu anstößt
let hover = null;
let kabel = [];                         // Kabelteile mit userData.kabel = { d, laenge, von, nach }
let neuZeichnen = true;
const zeichne = () => { neuZeichnen = true; };

// ---------- Laden ----------

// build123d schreibt Namen doppelt UTF-8-kodiert ("EmpfÃ¤nger")
const reparieren = s => { try { return decodeURIComponent(escape(s)); } catch { return s; } };

let strahlen = [];
function lichtStrahl(mesh) {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const lang = s.x > s.y ? (s.x > s.z ? 0 : 2) : (s.y > s.z ? 1 : 2);
  const duenn = k => {
    const f = [k, k, k];
    f[lang] = 1;
    return g.clone().applyMatrix4(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z))
      .applyMatrix4(new THREE.Matrix4().makeScale(...f)).applyMatrix4(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z));
  };
  const art = (farbe, o) => new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: o, depthWrite: false });
  mesh.geometry = duenn(0.5);
  mesh.material = art(0xff1a0a, 0.95);
  const glanz = new THREE.Mesh(duenn(3), art(0xff4020, 0.22));
  glanz.raycast = () => {};
  glanz.userData.glanz = true;
  mesh.add(glanz);
  strahlen.push({ kern: mesh.material, glanz: glanz.material, phase: Math.random() * 100, mesh });
}

function flackern(t) {
  let an = false;
  for (const s of strahlen) {
    if (!sichtbar(s.mesh)) continue;
    an = true;
    const p = s.phase + t / 1000;
    const f = 0.8 + 0.12 * Math.sin(p * 13) + 0.08 * Math.sin(p * 31 + 1.7) + (Math.sin(p * 2.3) > 0.985 ? -0.4 : 0);
    s.kern.opacity = 0.95 * f;
    s.glanz.opacity = 0.22 * f;
  }
  return an;
}

// Der CAD-Export legt jede Fläche als eigenes Mesh an (tausende Draw Calls). Pro Teil und Farbe
// wird daraus ein Mesh.
function zusammenfassen(t, liste) {
  if (liste.length === 1 && !Array.isArray(liste[0].material)) return liste;
  const inv = t.matrixWorld.clone().invert(), jeFarbe = new Map();
  for (const o of liste) {
    const m = [].concat(o.material)[0], k = m.color.getHexString();
    if (!jeFarbe.has(k)) jeFarbe.set(k, { m, geo: [] });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', o.geometry.attributes.position);
    if (o.geometry.attributes.normal) g.setAttribute('normal', o.geometry.attributes.normal);
    if (o.geometry.index) g.setIndex(o.geometry.index);
    jeFarbe.get(k).geo.push(g.applyMatrix4(inv.clone().multiply(o.matrixWorld)));
  }
  for (const o of liste) if (o !== t) o.removeFromParent();
  const neu = [];
  for (const { m, geo } of jeFarbe.values()) {
    const alleIndex = geo.every(g => g.index);
    const teileGeo = geo.map(g => { const x = alleIndex ? g : (g.index ? g.toNonIndexed() : g); if (!x.attributes.normal) x.computeVertexNormals(); return x; });
    const mesh = new THREE.Mesh(mergeGeometries(teileGeo), m);
    if (t.isMesh) t.geometry = new THREE.BufferGeometry();
    t.add(mesh);
    neu.push(mesh);
  }
  return neu;
}

// Boden: feines Raster alle 10 mm, kräftiger alle 100 mm
const boden = new THREE.Group();
scene.add(boden);
function raster() {
  boden.clear();
  const seite = Math.ceil(Math.max(groesse.x, groesse.z) * 3 / 0.1) * 0.1;
  const linie = (schritt, farbe, deckung) => {
    const g = new THREE.GridHelper(seite, Math.round(seite / schritt), farbe, farbe);
    g.material.transparent = true;
    g.material.opacity = deckung;
    g.material.depthWrite = false;
    return g;
  };
  boden.add(linie(0.01, dunkel ? 0x3a3a37 : 0xd6d3c9, 0.5), linie(0.1, dunkel ? 0x55554f : 0xb9b5a8, 0.9));
  boden.position.set(mitte.x, (projekt.boden ?? box.min.y * 1000) / 1000 - 0.0005, mitte.z);
  boden.traverse(o => { o.raycast = () => {}; });
}

// Ein Teil ist ein Kind der Baugruppe (Szene -> Baugruppe -> Teil -> …), egal wie tief es darunter verschachtelt ist
function teilWurzel(o, wurzel) {
  let t = o;
  while (t.parent && t.parent.parent && t.parent.parent !== wurzel) t = t.parent;
  return t;
}

async function laden() {
  projekt = await fetch('/api/projekt').then(r => r.json());
  document.title = `${projekt.titel} · Schmuhlsche Fabrik`;
  $('titel').textContent = projekt.titel;
  const lader = new GLTFLoader(), t = Date.now();
  const geladen = await Promise.all(projekt.gruppen.map(g =>
    lader.loadAsync(`/modell/${encodeURIComponent(g.datei)}?t=${t}`).then(r => ({ g, r })).catch(() => null)));
  if (teile.size && geladen.some(s => !s)) return;      // Build schreibt noch: altes Modell behalten
  griffLoesen();
  modell.clear();
  gruppen = [];
  teile = new Map();
  strahlen = [];
  stoss = new Map();
  hover = null;
  const farben = (projekt.farben || []).map(([muster, farbe, art]) => [new RegExp(muster), new THREE.Color(farbe), art]);
  licht = projekt.licht ? new RegExp(projekt.licht) : null;
  const regeln = liste => (liste || []).map(([m, e]) => [new RegExp(m), e]);
  const namen = regeln(projekt.namen), druck = regeln(projekt.druckdateien);
  const ersetze = (r, s) => { const g = r.find(([m]) => m.test(s)); return g ? s.replace(g[0], g[1]) : null; };
  for (const s of geladen) {
    if (!s) continue;
    const wurzel = s.r.scene, gid = s.g.datei.replace(/\.glb$/i, '');
    const gruppe = { id: gid, titel: s.g.titel, obj: wurzel, teile: [] };
    wurzel.updateMatrixWorld(true);
    const meshes = [], jeTeil = new Map();
    wurzel.traverse(o => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      const t = teilWurzel(o, wurzel);
      if (!t.userData.id) {
        const cad = reparieren(t.name || 'Teil').replace(/_/g, ' ');
        let id = `${gid}/${cad}`;
        while (teile.has(id)) id += '+';
        const name = ersetze(namen, cad) ?? cad.replace(/ \d+$/, '');
        t.userData = { id, name, cad, druck: ersetze(druck, cad), gruppe, licht: !!licht?.test(cad) };
        teile.set(id, t);
        gruppe.teile.push(t);
        jeTeil.set(t, []);
      }
      jeTeil.get(t).push(o);
    }
    for (const [t, liste] of jeTeil) {
      const regel = farben.find(([m]) => m.test(t.userData.cad));
      for (const o of zusammenfassen(t, liste)) {
        if (t.userData.licht) { lichtStrahl(o); continue; }
        const m = o.material.clone();
        m.metalness = regel?.[2] === 'metall' ? 0.7 : 0;
        m.roughness = regel?.[2] === 'metall' ? 0.35 : 0.7;
        if (regel) m.color.copy(regel[1]);
        o.material = m;
      }
    }
    modell.add(wurzel);
    gruppen.push(gruppe);
  }
  modell.updateMatrixWorld(true);
  box.setFromObject(modell);
  box.getCenter(mitte);
  box.getSize(groesse);
  raster();
  for (const t of teile.values()) {
    const b = new THREE.Box3().setFromObject(t), c = b.getCenter(new THREE.Vector3());
    const p = t.parent;
    t.userData.basis = t.position.clone();
    t.userData.basisQ = t.quaternion.clone();
    t.userData.mitte = t.worldToLocal(c.clone());           // Mitte im Teil: Verschiebung misst die Mitte, nicht den Ursprung
    t.userData.weg = p.worldToLocal(c.clone().add(c.clone().sub(mitte))).sub(p.worldToLocal(c.clone()));
  }
  modell.traverse(o => { if (o.isMesh && o.geometry.attributes.position?.count && !o.geometry.boundsTree) o.geometry.computeBoundsTree(); });
  kabel = [];
  if (projekt.kabel) {
    const daten = await fetch(`/modell/${encodeURIComponent(projekt.kabel)}?t=${t}`).then(r => r.ok ? r.json() : []).catch(() => []);
    kabel = zuordnen(daten, teile, vonCad, projekt.kabelziele ? new RegExp(projekt.kabelziele) : null);
  }
  baum();
  kabelListe();
  anwenden(z, true);
  $('stand').textContent = projekt.stand ? new Date(projekt.stand * 1000).toLocaleString('de-DE') : '–';
  zeichne();
}

// ---------- Seitenleiste ----------

function baum() {
  const el = $('baum');
  el.innerHTML = '';
  for (const g of gruppen) {
    const div = document.createElement('div');
    div.className = 'gruppe';
    div.innerHTML = `<div class="kopf"><span class="pfeil">▸</span><input type="checkbox"><span class="titel"></span><span class="n">${g.teile.length}</span></div><div class="teile"></div>`;
    div.querySelector('.titel').textContent = g.titel;
    const cb = div.querySelector('input');
    cb.onchange = () => api.stufe(g.id, cb.checked);
    div.querySelector('.pfeil').onclick = () => { div.classList.toggle('offen'); div.querySelector('.pfeil').textContent = div.classList.contains('offen') ? '▾' : '▸'; };
    const liste = div.querySelector('.teile');
    for (const t of [...g.teile].sort((a, b) => a.userData.name.localeCompare(b.userData.name, 'de', { numeric: true }))) {
      const zeile = document.createElement('div');
      zeile.className = 'teil';
      zeile.innerHTML = '<span class="name"></span><span class="auge" title="ein-/ausblenden">◉</span>';
      zeile.querySelector('.name').textContent = t.userData.name;
      zeile.title = t.userData.name;
      zeile.onclick = e => {
        if (e.target.classList.contains('auge')) return api.umschalten(t.userData.id);
        api.waehle(t.userData.id, e.shiftKey || e.ctrlKey);
      };
      zeile.ondblclick = () => api.fokus(t.userData.id);
      t.userData.zeile = zeile;
      liste.append(zeile);
    }
    g.box = cb;
    g.div = div;
    el.append(div);
  }
  filtern();
}

function filtern() {
  const q = $('suche').value.trim().toLowerCase();
  for (const g of gruppen) {
    let treffer = 0;
    for (const t of g.teile) {
      const ja = !q || t.userData.name.toLowerCase().includes(q) || t.userData.cad.toLowerCase().includes(q);
      t.userData.zeile.style.display = ja ? '' : 'none';
      treffer += ja;
    }
    g.div.style.display = treffer ? '' : 'none';
    if (q) g.div.classList.add('offen');
  }
  for (const t of kabel) {
    if (!t.userData.kabelZeile) continue;
    const k = t.userData.kabel, text = [t.userData.name, teile.get(k.von)?.userData.name, teile.get(k.nach)?.userData.name].join(' ');
    t.userData.kabelZeile.style.display = !q || text.toLowerCase().includes(q) ? '' : 'none';
  }
}
$('suche').oninput = filtern;

function leiste() {
  for (const g of gruppen) g.box.checked = !z.stufen_aus.includes(g.id);
  for (const t of teile.values()) {
    const id = t.userData.id, c = t.userData.zeile.classList;
    c.toggle('wahl', z.auswahl.includes(id));
    c.toggle('aus', z.versteckt.includes(id));
    c.toggle('bewegt', id in z.lage);
    t.userData.kabelZeile?.classList.toggle('wahl', z.auswahl.includes(id));
  }
  $('allesZurueck').hidden = !Object.keys(z.lage).length;
  const wahl = z.auswahl.filter(i => teile.has(i));
  if (!wahl.length) { $('info').innerHTML = '<span class="dim">Teil anklicken, mit Shift mehrere</span>'; return; }
  const h = new THREE.Box3();
  for (const i of wahl) h.union(new THREE.Box3().setFromObject(teile.get(i)));
  const [x0, y0, z0] = zuCad(h.min), [x1, y1, z1] = zuCad(h.max);
  const titel = wahl.length === 1 ? teile.get(wahl[0]).userData.name : `${wahl.length} Teile ausgewählt`;
  const unter = wahl.length === 1 ? teile.get(wahl[0]).userData.gruppe.titel : wahl.map(i => teile.get(i).userData.name).slice(0, 4).join(', ') + (wahl.length > 4 ? ' …' : '');
  $('info').innerHTML = `<b></b><span class="dim"></span><br>Breite ${mm(x1 - x0)} · Tiefe ${mm(Math.abs(y1 - y0))} · Höhe ${mm(z1 - z0)} mm`;
  $('info').querySelector('b').textContent = titel;
  $('info').querySelector('.dim').textContent = unter;
  const l = wahl.length === 1 && api.lage(wahl[0]);
  if (l?.verschoben) $('info').insertAdjacentHTML('beforeend', `<br><span class="dim">verschoben X ${mm(l.verschoben[0])} · Y ${mm(l.verschoben[1])} · Z ${mm(l.verschoben[2])} mm${l.gedreht ? ` · gedreht ${mm(l.gedreht)}°` : ''}</span>`);
}

// ---------- Darstellung ----------

const HELL = new THREE.Color(0xff7a1a), ROT = new THREE.Color(0xff1a1a), SCHWARZ = new THREE.Color(0), SCHEIN = new THREE.Color(0x9fc4ff);
const ENDE = new THREE.Color(0x1fb6ff);
function material(t, farbe, deckung, staerke = 0.45) {
  t.traverse(o => {
    if (!o.isMesh || o.userData.glanz) return;
    for (const m of [].concat(o.material)) {
      if (!m.emissive) continue;
      m.emissive.copy(farbe || SCHWARZ);
      m.emissiveIntensity = farbe ? staerke : 0;
      const glas = deckung < 1;
      if (m.transparent !== glas) { m.transparent = glas; m.needsUpdate = true; }
      m.opacity = deckung;
      m.depthWrite = !glas;
    }
  });
}

// Enden der gewählten Kabel: woher und wohin
function kabelEnden() {
  const e = new Set();
  for (const id of z.auswahl) { const k = teile.get(id)?.userData.kabel; if (k) [k.von, k.nach].forEach(i => i && e.add(i)); }
  return e;
}

function faerben() {
  const wahl = new Set(z.auswahl), anstoss = new Set(), enden = kabelEnden();
  for (const [a, liste] of stoss) { anstoss.add(a); liste.forEach(i => anstoss.add(i)); }
  const fokus = z.roentgen && (wahl.size || markiert.size);
  for (const t of teile.values()) {
    const id = t.userData.id, ende = enden.has(id) && !wahl.has(id);
    const wichtig = wahl.has(id) || markiert.has(id) || anstoss.has(id) || ende;
    const schein = id === hover && !wahl.has(id) && !anstoss.has(id);
    const farbe = anstoss.has(id) ? ROT : wahl.has(id) ? HELL : ende ? ENDE : schein ? SCHEIN : markiert.get(id);
    const deckung = z.deckkraft[id] ?? (fokus && !wichtig ? 0.12 : 1);
    material(t, farbe, deckung, anstoss.has(id) ? 0.8 : schein ? 0.22 : 0.45);
  }
  const namen = [...stoss].map(([a, l]) => `${teile.get(a).userData.name} → ${l.map(i => teile.get(i).userData.name).join(', ')}`);
  $('stoss').hidden = !namen.length;
  $('stoss').textContent = namen.length ? `Stößt an: ${namen.join(' · ')}` : '';
}

function platzieren() {
  for (const t of teile.values()) {
    const l = z.lage[t.userData.id];
    if (l) { t.position.fromArray(l.p); t.quaternion.fromArray(l.q); }
    else { t.position.copy(t.userData.basis); t.quaternion.copy(t.userData.basisQ); }
    t.position.addScaledVector(t.userData.weg, z.explosion);
  }
  modell.updateMatrixWorld(true);
}

function anwenden(patch, alles = false) {
  Object.assign(z, patch);
  if (typeof z.auswahl === 'string') z.auswahl = [z.auswahl];
  z.auswahl ||= [];
  const hat = k => alles || k in patch;
  if (hat('versteckt') || hat('stufen_aus')) {
    for (const t of teile.values()) t.visible = !z.versteckt.includes(t.userData.id);
    for (const g of gruppen) g.obj.visible = !z.stufen_aus.includes(g.id);
  }
  if (hat('explosion') || hat('lage')) {
    platzieren();
    $('explosion').value = Math.round(z.explosion * 100);
    pruefen();
  }
  if (hat('schnitt')) {
    const s = z.schnitt, planes = s ? [ebene] : [];
    modell.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) { m.clippingPlanes = planes; m.side = s ? THREE.DoubleSide : THREE.FrontSide; } });
    $('achse').value = s ? s.achse : '';
    if (s) {
      $('pos').value = Math.round(s.pos * 1000);
      const k = { x: 'x', y: 'z', z: 'y' }[s.achse], n = new THREE.Vector3();
      n[k] = s.achse === 'y' ? -1 : 1;
      const p = box.min[k] + (box.max[k] - box.min[k]) * (s.achse === 'y' ? 1 - s.pos : s.pos);
      n.multiplyScalar(s.richtung);
      ebene.set(n, -n.dot(new THREE.Vector3().setComponent('xyz'.indexOf(k), p)));
    }
  }
  faerben();
  if (hat('auswahl')) griffSetzen();
  if (teile.size) leiste();
  werkzeugLeiste();
  zeichne();
}

let sendeTimer = null, offen = {};
function setze(patch) {
  anwenden(patch);
  Object.assign(offen, patch);
  clearTimeout(sendeTimer);
  sendeTimer = setTimeout(() => {
    const p = offen;
    offen = {};
    fetch('/api/zustand', { method: 'POST', body: JSON.stringify({ quelle: ICH, patch: p }) }).catch(() => {});
  }, 80);
}

// ---------- Kollision ----------

function netze(t, basis = false) {
  let teilWelt = t.matrixWorld;
  if (basis) teilWelt = t.parent.matrixWorld.clone().multiply(new THREE.Matrix4().compose(t.userData.basis, t.userData.basisQ, t.scale));
  const inv = t.matrixWorld.clone().invert(), liste = [];
  t.traverse(o => {
    if (!o.isMesh || o.userData.glanz || !o.geometry.attributes.position?.count) return;
    liste.push({ geo: o.geometry, welt: teilWelt.clone().multiply(inv.clone().multiply(o.matrixWorld)) });
  });
  return liste;
}

function beruehrt(id, basis, ohne = null) {
  const t = teile.get(id), a = netze(t, basis), h = huelle(a), treffer = [];
  for (const [j, u] of teile) {
    if (j === id || u.userData.licht || ohne?.has(j) || (!basis && !sichtbar(u))) continue;
    const b = netze(u, basis);
    if (!h.intersectsBox(huelle(b))) continue;
    if (stoesst(a, b)) treffer.push(j);
  }
  return treffer;
}

// Nur neue Berührungen zählen: was schon im CAD aneinanderliegt (Schraube im Holz), ist gewollt.
function grund(id) {
  const t = teile.get(id);
  return t.userData.grund ||= new Set(beruehrt(id, true));
}
const neueStoesse = id => beruehrt(id, false, grund(id));

// nur: beim Ziehen allein die gezogenen Teile prüfen, die übrigen Einträge bleiben
function pruefen(nur = null) {
  if (!nur) stoss = new Map();
  if (z.explosion > 0) { stoss = new Map(); return; }
  for (const id of nur || Object.keys(z.lage)) {
    stoss.delete(id);
    if (!teile.has(id) || !sichtbar(teile.get(id)) || !(id in z.lage)) continue;
    const neu = neueStoesse(id);
    if (neu.length) stoss.set(id, neu);
  }
}

// ---------- Verschieben und Drehen ----------

const griff = new THREE.Object3D();
scene.add(griff);
// Verschieben und Drehen gleichzeitig: Pfeile (innen) und Ringe (außen) am selben Griff
function steuerung(art, groesse) {
  const t = new TransformControls(cam, renderer.domElement);
  t.setMode(art);
  t.setTranslationSnap(0.001);
  t.setRotationSnap(THREE.MathUtils.degToRad(5));
  t.setSpace('world');
  t.setSize(groesse);
  scene.add(t);
  return t;
}
const tcs = [steuerung('translate', 0.7), steuerung('rotate', 1.05)];
const tc = { get axis() { return tcs.find(t => t.axis)?.axis ?? null; } };
let modus = null, start = null, pruefTimer = null;

function auswahlTeile() { return z.auswahl.map(i => teile.get(i)).filter(Boolean); }

function griffSetzen() {
  const wahl = auswahlTeile();
  if (!modus || !wahl.length) return griffLoesen(false);
  const h = new THREE.Box3();
  wahl.forEach(t => h.union(new THREE.Box3().setFromObject(t)));
  griff.position.copy(h.getCenter(new THREE.Vector3()));
  griff.quaternion.identity();
  griff.updateMatrixWorld();
  tcs.forEach(t => t.attach(griff));
}
function griffLoesen(ganz = true) {
  tcs.forEach(t => t.detach());
  if (ganz) modus = null;
}

// Gleiche Weltbewegung auf alle gewählten Teile anwenden
function bewegeUm(D, teileListe, startWelt) {
  const tmp = new THREE.Matrix4(), s = new THREE.Vector3();
  const lage = { ...z.lage };
  teileListe.forEach((t, i) => {
    tmp.multiplyMatrices(D, startWelt[i]).premultiply(t.parent.matrixWorld.clone().invert());
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    tmp.decompose(p, q, s);
    p.addScaledVector(t.userData.weg, -z.explosion);
    lage[t.userData.id] = { p: p.toArray().map(n => +n.toFixed(6)), q: q.toArray().map(n => +n.toFixed(6)) };
  });
  return lage;
}

const ziehen = e => {
  ctl.enabled = !e.value;
  if (e.value) {
    const liste = auswahlTeile();
    start = { liste, welt: liste.map(t => t.matrixWorld.clone()), griff: griff.matrixWorld.clone().invert() };
    liste.forEach(t => grund(t.userData.id));         // einmalig jetzt, nicht mitten im Ziehen
  } else if (start) {
    griff.updateMatrixWorld();
    setze({ lage: bewegeUm(griff.matrixWorld.clone().multiply(start.griff), start.liste, start.welt) });
    start = null;
    griffSetzen();
  }
};
const aendern = () => {
  if (!start) return;
  griff.updateMatrixWorld();
  z.lage = bewegeUm(griff.matrixWorld.clone().multiply(start.griff), start.liste, start.welt);
  platzieren();
  clearTimeout(pruefTimer);
  const ids = start.liste.map(t => t.userData.id);
  pruefTimer = setTimeout(() => { pruefen(ids); faerben(); zeichne(); }, 150);
  zeichne();
};
// Immer nur ein Werkzeug: Liegt die Maus über einem Pfeil, ist der Ring aus und umgekehrt
for (const t of tcs) {
  const anderes = tcs.find(u => u !== t);
  t.addEventListener('axis-changed', () => {
    if (t.axis) { anderes.enabled = false; anderes.axis = null; }
    else if (!t.dragging) anderes.enabled = true;
  });
  t.addEventListener('dragging-changed', e => { if (!e.value && !t.axis) anderes.enabled = true; });
  t.addEventListener('dragging-changed', ziehen);
  t.addEventListener('objectChange', aendern);
  t.addEventListener('change', zeichne);
}

// ---------- Werkzeugleiste am Teil ----------

const werkzeug = $('werkzeug'), p3 = new THREE.Vector3();
function werkzeugLeiste() {
  const wahl = auswahlTeile();
  werkzeug.hidden = !wahl.length || messen;
  if (werkzeug.hidden) { $('mehrMenue').hidden = true; $('kabelZeile').hidden = true; return; }
  $('wahlName').textContent = wahl.length === 1 ? wahl[0].userData.name : `${wahl.length} Teile`;
  $('wahlName').title = wahl.map(t => t.userData.name).join('\n');
  werkzeug.querySelector('[data-tun=bewegen]').classList.toggle('on', modus === 'bewegen');
  werkzeug.querySelector('[data-tun=isolieren]').classList.toggle('on', z.roentgen);
  werkzeug.querySelector('[data-tun=zurueck]').hidden = !wahl.some(t => t.userData.id in z.lage);
  const druck = [...new Set(wahl.map(t => t.userData.druck).filter(Boolean))];
  $('druckInfo').hidden = !druck.length;
  $('druckInfo').innerHTML = druck.length ? `<span class="dim">Druckdatei</span><b></b><span class="dim klein"></span>` : '';
  if (druck.length) {
    $('druckInfo').querySelector('b').textContent = druck.join(', ');
    $('druckInfo').querySelector('.klein').textContent = projekt.druckordner || '';
  }
  $('cadInfo').textContent = wahl.length === 1 ? `im CAD: ${wahl[0].userData.cad}` : '';
  const k = wahl.length === 1 && wahl[0].userData.kabel;
  $('kabelZeile').hidden = !k;
  if (k) {
    const n = id => teile.get(id)?.userData.name ?? 'frei';
    $('kabelZeile').innerHTML = '<span class="ende"></span> → <span class="ende"></span> · ca. ';
    const [a, b] = $('kabelZeile').querySelectorAll('.ende');
    a.textContent = n(k.von);
    b.textContent = n(k.nach);
    $('kabelZeile').append(`${k.laenge} mm · Ø ${String(k.d).replace('.', ',')} mm`);
  }
  const d = z.deckkraft[wahl[0].userData.id] ?? 1;
  $('deckRegler').value = Math.round(d * 100);
  $('deckWert').textContent = `${Math.round(d * 100)} %`;
  werkzeugPosition();
}
function werkzeugPosition() {
  if (werkzeug.hidden) return;
  const h = new THREE.Box3();
  auswahlTeile().forEach(t => h.union(new THREE.Box3().setFromObject(t)));
  h.getCenter(p3);
  p3.y = h.max.y;
  p3.project(cam);
  const w = view.clientWidth, hh = view.clientHeight;
  const x = Math.min(Math.max((p3.x + 1) / 2 * w, 180), w - 180), y = Math.min(Math.max((1 - p3.y) / 2 * hh, 100), hh - 20);
  werkzeug.style.left = `${x}px`;
  werkzeug.style.top = `${y}px`;
  const kz = $('kabelZeile');                                    // Kabel: von → nach über der Leiste
  if (!kz.hidden) {
    kz.style.left = `${x}px`;
    kz.style.top = `${y - werkzeug.offsetHeight - 12 - kz.offsetHeight - 6}px`;
  }
}

// ---------- Kabelliste ----------

function kabelListe() {
  $('kabelBlock').hidden = !kabel.length;
  $('kabelZahl').textContent = kabel.length;
  const el = $('kabelListe');
  el.innerHTML = '';
  const n = id => teile.get(id)?.userData.name ?? 'frei';
  for (const t of [...kabel].sort((a, b) => a.userData.name.localeCompare(b.userData.name, 'de', { numeric: true }))) {
    const k = t.userData.kabel, zeile = document.createElement('div');
    zeile.className = 'kabel';
    zeile.innerHTML = '<span class="punkt"></span><span class="name"></span><span class="laenge"></span><span class="weg"></span>';
    const m = [].concat(t.children.find(c => c.isMesh)?.material ?? t.material ?? [])[0];
    zeile.querySelector('.punkt').style.background = m?.color ? `#${m.color.getHexString()}` : '#888';
    zeile.querySelector('.name').textContent = t.userData.name;
    zeile.querySelector('.laenge').textContent = `${k.laenge} mm`;
    zeile.querySelector('.weg').textContent = `${n(k.von)} → ${n(k.nach)}`;
    zeile.title = `${t.userData.name}\n${n(k.von)} → ${n(k.nach)}`;
    zeile.onclick = e => api.waehle(t.userData.id, e.shiftKey || e.ctrlKey);
    zeile.ondblclick = () => api.fokus([t.userData.id, k.von, k.nach].filter(Boolean));
    t.userData.kabelZeile = zeile;
    el.append(zeile);
  }
  filtern();
}
$('kabelKopf').onclick = () => {
  const zu = $('kabelListe').hidden = !$('kabelListe').hidden;
  $('kabelKopf').firstChild.textContent = `${zu ? '▸' : '▾'} Kabel `;
};

const tun = {
  bewegen: () => werkzeugModus('bewegen'),
  weg: () => { api.verstecke(z.auswahl); api.waehle(null); },
  isolieren: () => api.roentgen(),
  mehr: () => { $('mehrMenue').hidden = !$('mehrMenue').hidden; },
  nur: () => { $('mehrMenue').hidden = true; api.nur(z.auswahl); },
  zurueck: () => { $('mehrMenue').hidden = true; api.zuruecksetzen(z.auswahl); },
  zoom: () => { $('mehrMenue').hidden = true; api.fokus(z.auswahl); },
};
function werkzeugModus(m) {
  modus = modus === m ? null : m;
  griffSetzen();
  werkzeugLeiste();
  zeichne();
}
werkzeug.querySelectorAll('[data-tun]').forEach(b => b.onclick = () => tun[b.dataset.tun]());
$('deckRegler').oninput = e => api.deckkraft(z.auswahl, e.target.value / 100);

// ---------- Kamera ----------

const RICHTUNG = { iso: [1, -1.3, 0.75], vorne: [0, -1, 0], hinten: [0, 1, 0], links: [-1, 0, 0], rechts: [1, 0, 0], oben: [0, -0.001, 1] };
function blick(name = 'iso', ziel = mitte, r = groesse.length()) {
  const d = vonCad(RICHTUNG[name] || RICHTUNG.iso).normalize();
  const dist = r * 0.5 / Math.tan(cam.fov * Math.PI / 360) * 1.25;
  cam.position.copy(ziel).addScaledVector(d, dist);
  ctl.target.copy(ziel);
  ctl.update();
  zeichne();
}

let kamTimer = null;
ctl.addEventListener('change', () => {
  zeichne();
  clearTimeout(kamTimer);
  kamTimer = setTimeout(() => setze({ kamera: { pos: zuCad(cam.position), ziel: zuCad(ctl.target) } }), 400);
});

// ---------- Auswahl und Messen ----------

function sichtbar(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
const ray = new THREE.Raycaster(), maus = new THREE.Vector2();
ray.firstHitOnly = !new URLSearchParams(location.search).has('allehits');   // je Mesh nur der vorderste Treffer (BVH)
function treffer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  maus.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  cam.updateMatrixWorld();
  ray.setFromCamera(maus, cam);
  return ray.intersectObject(modell, true).find(h => {
    if (!h.object.isMesh || !sichtbar(h.object) || (z.schnitt && ebene.distanceToPoint(h.point) < 0)) return false;
    const t = teilVon(h.object);
    return t && (z.deckkraft[t.userData.id] ?? 1) > 0.2;     // fast unsichtbare Teile lassen Klicks durch
  });
}
function teilVon(o) {
  while (o && !o.userData.id) o = o.parent;
  return o;
}

const punkte = [];
let messen = false;
function messpunkt(h) {
  let p = h.point.clone();
  if ($('snap').checked && h.face) {
    const pos = h.object.geometry.attributes.position;
    let best = null, bd = groesse.length() * 0.006;
    for (const i of [h.face.a, h.face.b, h.face.c]) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(h.object.matrixWorld);
      const d = v.distanceTo(h.point);
      if (d < bd) { bd = d; best = v; }
    }
    if (best) p = best;
  }
  if (punkte.length === 2) { punkte.length = 0; marken.clear(); }
  punkte.push(p);
  const k = new THREE.Mesh(new THREE.SphereGeometry(groesse.length() * 0.004, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2d55, depthTest: false }));
  k.position.copy(p);
  k.renderOrder = 10;
  marken.add(k);
  if (punkte.length === 1) { $('mess').innerHTML = '<span class="dim">Zweiten Punkt anklicken</span>'; return zeichne(); }
  const [a, b] = punkte;
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color: 0xff2d55, depthTest: false }));
  l.renderOrder = 10;
  marken.add(l);
  const [ax, ay, az] = zuCad(a), [bx, by, bz] = zuCad(b);
  $('mess').innerHTML = `<b>${mm(a.distanceTo(b) * 1000)} mm</b>` +
    `<span class="dim">X ${mm(Math.abs(ax - bx))} · Y ${mm(Math.abs(ay - by))} · Z ${mm(Math.abs(az - bz))} mm</span>`;
  zeichne();
}
function messModus(an) {
  messen = an;
  $('messen').classList.toggle('on', an);
  $('messen').textContent = an ? 'Messen aus' : 'Messen an';
  if (!an) { punkte.length = 0; marken.clear(); $('mess').innerHTML = '<span class="dim">Einschalten, dann zwei Punkte anklicken</span>'; }
  werkzeugLeiste();
  zeichne();
}

let unten = null;
renderer.domElement.addEventListener('pointerdown', e => { unten = tc.axis ? null : [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!unten || e.button !== 0 || Math.hypot(e.clientX - unten[0], e.clientY - unten[1]) > 4) return;
  const h = treffer(e);
  if (messen) return h && messpunkt(h);
  const id = h ? teilVon(h.object)?.userData.id : null;
  if (e.shiftKey || e.ctrlKey) { if (id) api.waehle(id, true); }
  else api.waehle(id);
});
// Name unter der Maus: Schild folgt sofort, Suche höchstens einmal pro Bild, Teil leuchtet leicht auf
let schwebeEvent = null;
function schweben(id) {
  if (id === hover) return;
  hover = id;
  $('schwebe').hidden = !id;
  if (id) $('schwebe').textContent = teile.get(id).userData.name;
  faerben();
  zeichne();
}
renderer.domElement.addEventListener('pointermove', e => {
  const s = $('schwebe'), r = view.getBoundingClientRect();
  s.style.left = `${e.clientX - r.left}px`;
  s.style.top = `${e.clientY - r.top}px`;
  if (e.buttons || start || tc.axis) return schweben(null);
  if (!schwebeEvent) requestAnimationFrame(() => {
    const ev = schwebeEvent;
    schwebeEvent = null;
    const h = treffer(ev);
    schweben(h ? teilVon(h.object)?.userData.id ?? null : null);
  });
  schwebeEvent = e;
});
renderer.domElement.addEventListener('pointerleave', () => schweben(null));
renderer.domElement.addEventListener('dblclick', e => {
  const h = treffer(e);
  if (h && !messen) api.fokus(teilVon(h.object).userData.id);
});

// ---------- API: dieselben Funktionen für Knöpfe, Tastatur, Server-Befehle und Claude ----------

const ids = x => x === 'alle' ? [...teile.keys()] : [].concat(x ?? []).filter(i => teile.has(i));
const api = {
  teile(suche = '') {
    const q = suche.toLowerCase();
    return [...teile.values()].filter(t => !q || t.userData.id.toLowerCase().includes(q)).map(t => api.info(t.userData.id));
  },
  info(id) {
    const t = teile.get(id);
    if (!t) return null;
    const b = new THREE.Box3().setFromObject(t), [x0, y0, z0] = zuCad(b.min), [x1, y1, z1] = zuCad(b.max);
    return {
      id, name: t.userData.name, cad: t.userData.cad, druck: t.userData.druck, gruppe: t.userData.gruppe.titel, sichtbar: sichtbar(t),
      min: [x0, Math.min(y0, y1), z0], max: [x1, Math.max(y0, y1), z1],
      groesse: [x1 - x0, Math.abs(y1 - y0), z1 - z0].map(n => Math.round(n * 10) / 10),
      ...(id in z.lage ? { lage: api.lage(id) } : {}),
    };
  },
  abstand(a, b) {
    const A = api.info(a), B = api.info(b);
    if (!A || !B) return null;
    const luecke = [0, 1, 2].map(i => Math.round(Math.max(A.min[i] - B.max[i], B.min[i] - A.max[i]) * 10) / 10);
    return { luecke, ueberlappt: luecke.every(l => l < 0), text: 'Lücke je Achse in mm (negativ = überlappt in dieser Achse)' };
  },
  zustand: () => ({ ...z, markiert: [...markiert.keys()], stoss: Object.fromEntries(stoss) }),
  auswahl: () => [...z.auswahl],
  waehle(x, dazu = false) {
    const neu = ids(x);
    let wahl = neu;
    if (dazu) {
      wahl = [...z.auswahl];
      for (const i of neu) wahl = wahl.includes(i) ? wahl.filter(j => j !== i) : [...wahl, i];
    }
    $('mehrMenue').hidden = true;
    setze({ auswahl: wahl });
    return wahl;
  },
  verstecke(x) { setze({ versteckt: [...new Set([...z.versteckt, ...ids(x)])] }); },
  zeige(x = 'alle') {
    const weg = new Set(ids(x));
    setze({ versteckt: z.versteckt.filter(i => !weg.has(i)), stufen_aus: x === 'alle' ? [] : z.stufen_aus });
  },
  umschalten(id) { z.versteckt.includes(id) ? api.zeige(id) : api.verstecke(id); },
  nur(x) {
    const bleibt = new Set(ids(x));
    setze({ versteckt: [...teile.keys()].filter(i => !bleibt.has(i)), stufen_aus: [] });
  },
  stufe(id, an) { setze({ stufen_aus: an ? z.stufen_aus.filter(s => s !== id) : [...new Set([...z.stufen_aus, id])] }); },
  deckkraft(x, wert = 1) {
    const d = { ...z.deckkraft };
    for (const i of ids(x)) { if (wert >= 1) delete d[i]; else d[i] = Math.max(0.05, +wert); }
    setze({ deckkraft: d });
  },
  roentgen(an = !z.roentgen) { setze({ roentgen: !!an }); },
  explosion(f) { setze({ explosion: Math.max(0, Math.min(1, +f || 0)) }); },
  schnitt(achse, pos = 0.5, richtung = 1) { setze({ schnitt: achse ? { achse, pos, richtung } : null }); },
  blick(name) { blick(name); },
  fokus(x) {
    const liste = ids(x);
    if (!liste.length) return;
    api.waehle(liste);
    const b = new THREE.Box3();
    liste.forEach(i => b.union(new THREE.Box3().setFromObject(teile.get(i))));
    blick('iso', b.getCenter(new THREE.Vector3()), Math.max(b.getSize(new THREE.Vector3()).length(), 0.03));
  },
  kamera(pos, ziel) {
    if (!pos) return { pos: zuCad(cam.position), ziel: zuCad(ctl.target) };
    cam.position.copy(vonCad(pos));
    ctl.target.copy(vonCad(ziel));
    ctl.update();
    zeichne();
  },
  // Bewegen in CAD-Millimetern bzw. Grad, um die gemeinsame Mitte der Teile
  verschiebe(x, [dx = 0, dy = 0, dz = 0]) {
    const liste = ids(x).map(i => teile.get(i));
    const D = new THREE.Matrix4().makeTranslation(vonCad([dx, dy, dz]));
    setze({ lage: bewegeUm(D, liste, liste.map(t => t.matrixWorld.clone())) });
    griffSetzen();
    return api.lage(liste[0]?.userData.id);
  },
  drehe(x, achse = 'z', grad = 90) {
    const liste = ids(x).map(i => teile.get(i)), h = new THREE.Box3();
    liste.forEach(t => h.union(new THREE.Box3().setFromObject(t)));
    const c = h.getCenter(new THREE.Vector3());
    const D = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)
      .multiply(new THREE.Matrix4().makeRotationAxis(ACHSE[achse], THREE.MathUtils.degToRad(grad)))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    setze({ lage: bewegeUm(D, liste, liste.map(t => t.matrixWorld.clone())) });
    griffSetzen();
    return api.lage(liste[0]?.userData.id);
  },
  zuruecksetzen(x = 'alle') {
    const lage = { ...z.lage };
    for (const i of ids(x)) delete lage[i];
    setze({ lage });
    griffSetzen();
  },
  lage(id) {
    const t = teile.get(id), l = z.lage[id];
    if (!t || !l) return null;
    const mitte = (p, q) => t.parent.localToWorld(t.userData.mitte.clone().applyMatrix4(new THREE.Matrix4().compose(p, q, t.scale)));
    const vorher = mitte(t.userData.basis, t.userData.basisQ);
    const jetzt = mitte(new THREE.Vector3().fromArray(l.p), new THREE.Quaternion().fromArray(l.q));
    const a = zuCad(vorher), b = zuCad(jetzt);
    const gedreht = THREE.MathUtils.radToDeg(t.userData.basisQ.angleTo(new THREE.Quaternion().fromArray(l.q)));
    return { verschoben: b.map((n, i) => Math.round((n - a[i]) * 10) / 10), gedreht: Math.round(gedreht * 10) / 10 };
  },
  stoesse: () => Object.fromEntries([...stoss].map(([a, l]) => [a, l])),
  // Verkabelungsplan: jedes Kabel mit Enden (Bauteil-IDs), Länge und Ø
  kabel: (suche = '') => kabel.filter(t => !suche || t.userData.id.toLowerCase().includes(suche.toLowerCase()))
    .map(t => ({ id: t.userData.id, name: t.userData.name, ...t.userData.kabel,
      vonName: teile.get(t.userData.kabel.von)?.userData.name ?? null, nachName: teile.get(t.userData.kabel.nach)?.userData.name ?? null })),
  // Teil an einer Bildschirmstelle (Anteil 0–1 der Ansicht)
  unter(fx, fy) {
    const r = renderer.domElement.getBoundingClientRect();
    const h = treffer({ clientX: r.left + fx * r.width, clientY: r.top + fy * r.height });
    return h ? teilVon(h.object)?.userData.id : null;
  },
  markiere(x, farbe = '#2f7bff') {
    for (const i of ids(x)) markiert.set(i, new THREE.Color(farbe));
    faerben(); zeichne();
  },
  entmarkiere(x = 'alle') {
    for (const i of ids(x)) markiert.delete(i);
    faerben(); zeichne();
  },
  neu: () => laden(),
  async bild(name = 'ansicht') {
    ctl.update();
    renderer.render(scene, cam);
    const daten = renderer.domElement.toDataURL('image/png');
    return fetch('/api/bild', { method: 'POST', body: JSON.stringify({ name, daten }) }).then(r => r.json());
  },
  leistung() {
    let meshes = 0, dreiecke = 0;
    modell.traverse(o => { if (o.isMesh) { meshes++; dreiecke += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    renderer.render(scene, cam);
    return { meshes, dreiecke: Math.round(dreiecke), drawCalls: renderer.info.render.calls, pixelRatio: renderer.getPixelRatio() };
  },
};
window.werkbank = api;

// ---------- Bedienung ----------

$('alle').onclick = () => api.zeige('alle');
$('allesZurueck').onclick = () => api.zuruecksetzen('alle');
$('explosion').oninput = e => api.explosion(e.target.value / 100);
$('achse').onchange = e => api.schnitt(e.target.value, $('pos').value / 1000, z.schnitt?.richtung || 1);
$('pos').oninput = e => z.schnitt && api.schnitt(z.schnitt.achse, e.target.value / 1000, z.schnitt.richtung);
$('dreh').onclick = () => z.schnitt && api.schnitt(z.schnitt.achse, z.schnitt.pos, -z.schnitt.richtung);
$('messen').onclick = () => messModus(!messen);
document.querySelectorAll('[data-blick]').forEach(b => b.onclick = () => blick(b.dataset.blick));
addEventListener('keydown', e => {
  if (e.target.matches?.('input')) return;
  const k = e.key.toLowerCase(), wahl = z.auswahl.length > 0;
  if (k === 'escape') { if (modus) werkzeugModus(modus); else { messModus(false); api.waehle(null); } }
  else if (k === 'h' && wahl) tun.weg();
  else if (k === 'i' && wahl) tun.isolieren();
  else if (k === 'f' && wahl) tun.zoom();
  else if (k === 'g' && wahl) tun.bewegen();
  else if (k === 'a') api.zeige('alle');
  else if (k === 'm') messModus(!messen);
  else if (k === 'x') api.roentgen();
});

function groesseAnpassen() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  zeichne();
}
new ResizeObserver(groesseAnpassen).observe(view);

// ---------- Verbindung zum Server ----------

function verbinden() {
  const es = new EventSource('/api/events');
  es.onopen = () => $('verbindung').classList.add('an');
  es.onerror = () => $('verbindung').classList.remove('an');
  es.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.typ === 'zustand' && m.quelle !== ICH) {
      const { kamera, ...rest } = m.patch;
      z.kamera = kamera ?? z.kamera;
      if (Object.keys(rest).length) anwenden(rest);
    } else if (m.typ === 'befehl' && typeof api[m.aufruf] === 'function') {
      api[m.aufruf](...(m.args || []));
    } else if (m.typ === 'neu') {
      laden();
    }
  };
}

z = { ...z, ...(await fetch('/api/zustand').then(r => r.json())) };
await laden();
$('lade').remove();
groesseAnpassen();
if (z.kamera) api.kamera(z.kamera.pos, z.kamera.ziel); else blick('iso');
verbinden();
let letzterFlacker = 0;
renderer.setAnimationLoop(t => {
  if (ctl.update()) neuZeichnen = true;
  if (t - letzterFlacker > 60 && flackern(t)) { letzterFlacker = t; neuZeichnen = true; }
  if (!neuZeichnen) return;
  neuZeichnen = false;
  werkzeugPosition();
  renderer.render(scene, cam);
});
