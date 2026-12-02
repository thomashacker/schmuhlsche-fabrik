// Verkabelungsplan: Kabel aus kabel.json (Mittellinie in CAD-mm) den Bauteilen an ihren Enden zuordnen.
import * as THREE from 'three';

const box = new THREE.Box3(), groesse = new THREE.Vector3();

// Kleinstes Bauteil, dessen Hülle den Punkt enthält: die Wago gewinnt gegen das Nest, das sie umschließt
function enthaltendes(p, kandidaten) {
  let best = null, bestV = Infinity;
  for (const { t, b } of kandidaten) {
    if (!b.containsPoint(p)) continue;
    b.getSize(groesse);
    const v = groesse.x * groesse.y * groesse.z;
    if (v < bestV) { best = t; bestV = v; }
  }
  return best;
}

// Kabelende: erst am Punkt selbst, dann in Steckrichtung weiter (der Stecker ist nicht modelliert).
// Zuerst nur echte Anschlüsse (ziele, bis 8 cm Stecker), sonst irgendein Bauteil direkt am Ende.
function ende(punkte, vonCad, ziele, alle) {
  const p = vonCad(punkte.at(-1)), richtung = p.clone().sub(vonCad(punkte.at(-2))).normalize();
  for (const [kandidaten, weit] of [[ziele, 0.08], [alle, 0.01]]) {
    for (let s = 0; s <= weit; s += 0.002) {
      const t = enthaltendes(p.clone().addScaledVector(richtung, s), kandidaten);
      if (t) return t;
    }
  }
  return null;
}

// daten: [{name, d, farbe, laenge, punkte}] · teile: Map id -> Objekt · vonCad: [x,y,z] mm -> Weltpunkt
// zielMuster: RegExp auf CAD-Namen der Bauteile, an denen Kabel wirklich enden (Klemmen, Buchsen, Sensoren)
export function zuordnen(daten, teile, vonCad, zielMuster = null) {
  const nachName = new Map([...teile.values()].map(t => [t.userData.cad, t]));
  const kabel = new Set(daten.map(k => nachName.get(k.name)).filter(Boolean));
  const alle = [...teile.values()].filter(t => !kabel.has(t) && !t.userData.licht)
    .map(t => ({ t, b: box.clone().setFromObject(t).expandByScalar(0.001) }));
  const ziele = zielMuster ? alle.filter(({ t }) => zielMuster.test(t.userData.cad))
    .map(({ t }) => ({ t, b: box.clone().setFromObject(t).expandByScalar(0.004) })) : [];
  const erg = [];
  for (const k of daten) {
    const t = nachName.get(k.name);
    if (!t || k.punkte.length < 2) continue;
    const von = ende([...k.punkte].reverse(), vonCad, ziele, alle), nach = ende(k.punkte, vonCad, ziele, alle);
    t.userData.kabel = { d: k.d, laenge: k.laenge, von: von?.userData.id ?? null, nach: nach?.userData.id ?? null };
    erg.push(t);
  }
  return erg;
}
