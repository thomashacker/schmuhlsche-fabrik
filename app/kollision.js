// Genaue Kollision zwischen Teilen über Dreiecke (BVH), nicht nur über Hüllquader.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), a = new THREE.Box3(), b = new THREE.Box3();

function baum(g) {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundsTree ||= new MeshBVH(g);
}

// netze: [{ geo, welt }] eines Teils, welt = Weltmatrix des Meshes
export function stoesst(netzeA, netzeB) {
  for (const x of netzeA) {
    const bvh = baum(x.geo);
    a.copy(x.geo.boundingBox).applyMatrix4(x.welt);
    inv.copy(x.welt).invert();
    for (const y of netzeB) {
      if (!y.geo.boundingBox) y.geo.computeBoundingBox();
      b.copy(y.geo.boundingBox).applyMatrix4(y.welt);
      if (!a.intersectsBox(b)) continue;
      if (bvh.intersectsGeometry(y.geo, rel.multiplyMatrices(inv, y.welt))) return true;
    }
  }
  return false;
}

export function huelle(netze) {
  const h = new THREE.Box3();
  for (const n of netze) {
    if (!n.geo.boundingBox) n.geo.computeBoundingBox();
    h.union(b.copy(n.geo.boundingBox).applyMatrix4(n.welt));
  }
  return h;
}
