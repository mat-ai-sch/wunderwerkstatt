/**
 * Fakultative, stufenweise Produktkorrektur für die lokale Schrankvorschau.
 * Nur die vier zugeordneten Produktartikel; keine Änderung an Originaldateien.
 * Die fotografiebasierten Materialien und Blattfarbattribute sind in den GLBs.
 * Die Ausgangsgeometrie bleibt modellhaft und ist kein Fotogrammetrie-Modell.
 */
const GROUPS = [
  {productId:'tischglanz-klein', file:'tischglanz-klein-farbkorrektur.glb', placements:['oben-links-07']},
  {productId:'tischglanz-gross', file:'tischglanz-gross-farbkorrektur.glb', placements:['oben-links-06','oben-links-08']},
  {productId:'landlicht-klein', file:'landlicht-klein-farbkorrektur.glb', placements:['unten-links-01','unten-links-02']},
  {productId:'landlicht-gross', file:'landlicht-gross-farbkorrektur.glb', placements:['unten-links-03','unten-links-04']}
];

function boundsInObjectSpace(T, root) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const result = new T.Box3();
  const tmp = new T.Box3();
  const matrix = root.matrixWorld.clone();
  root.traverse(object => {
    if (!object.isMesh || !object.geometry) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    if (!object.geometry.boundingBox || object.geometry.boundingBox.isEmpty()) return;
    matrix.multiplyMatrices(inverse, object.matrixWorld);
    result.union(tmp.copy(object.geometry.boundingBox).applyMatrix4(matrix));
  });
  return result;
}

/**
 * Attach at original placement roots after their anchors/stops are measured.
 * @param {{T: object, model: object, renderer?: object, assetBase?: string,
 *  load?: function, onChange?: function, onResult?: function}} options
 * @returns {{done: Promise<Array>, cancel: function}}
 *
 * T is the same THREE bundle as the scene. assetBase points at the folder
 * containing the four *-farbkorrektur.glb files. Inject `load` to use gzip loading.
 */
export function scheduleArrangementUpgrades({T, model, renderer, assetBase='./scene-grey/produktdetails/', load, onChange=()=>{}, onResult=()=>{}}) {
  if (!T || !model) throw new Error('THREE und das geladene Schrankmodell sind erforderlich.');
  const loader = new T.GLTFLoader();
  const results = [];
  let cancelled = false;
  let lastActivity = performance.now();
  const markActivity = () => { lastActivity = performance.now(); };
  const events = ['scroll','pointerdown','wheel','touchstart','keydown'];
  events.forEach(name => window.addEventListener(name, markActivity, {passive:true}));
  const cleanup = () => events.forEach(name => window.removeEventListener(name, markActivity));
  const waitIdle = () => new Promise(resolve => {
    const check = () => {
      if (cancelled) return resolve(false);
      if (performance.now() - lastActivity < 600) return setTimeout(check, 300);
      const idle = window.requestIdleCallback || (fn => setTimeout(fn, 50));
      idle(() => {
        if (cancelled) return resolve(false);
        if (performance.now() - lastActivity < 600) return setTimeout(check, 300);
        resolve(true);
      }, {timeout:2000});
    };
    setTimeout(check, 1000);
  });
  const defaultLoad = url => loader.loadAsync(url);
  const run = async () => {
    try {
      for (const group of GROUPS) {
        if (!await waitIdle()) break;
        const roots = group.placements.map(id => ({id, root:model.getObjectByName(`Content_Item_${id}`)}));
        if (roots.some(({root}) => !root || root.userData.productId !== group.productId)) {
          const outcome={productId:group.productId, success:false, reason:'Platzierung fehlt oder Artikelkennung stimmt nicht'};
          results.push(outcome); onResult(outcome); continue;
        }
        try {
          const gltf = await (load || defaultLoad)(assetBase + group.file, loader, group);
          if (cancelled) break;
          if (!gltf?.scene) throw new Error('Produktdatei enthält keine Szene');
          gltf.scene.updateWorldMatrix(true,true);
          const from = boundsInObjectSpace(T, gltf.scene);
          const fromSize = from.getSize(new T.Vector3());
          if (from.isEmpty() || Math.min(fromSize.x,fromSize.y,fromSize.z)<=1e-6) throw new Error('Produktgeometrie ist leer');
          const prepared=[];
          for (const {id,root} of roots) {
            // Dynamic hotspot anchors are non-meshes and remain unchanged.
            const target=boundsInObjectSpace(T,root), toSize=target.getSize(new T.Vector3());
            if (target.isEmpty() || Math.min(toSize.x,toSize.y,toSize.z)<=1e-6) throw new Error(`Leere Platzierung ${id}`);
            const scale=Math.min(toSize.x/fromSize.x,toSize.y/fromSize.y,toSize.z/fromSize.z);
            if (!Number.isFinite(scale) || scale<=0) throw new Error(`Ungültiger Maßstab ${id}`);
            const replacement=gltf.scene.clone(true);
            replacement.name=`Fotoabgleich_${id}`;
            replacement.userData.arrangementUpgrade=true;
            replacement.scale.setScalar(scale);
            const fromCenter=from.getCenter(new T.Vector3()), toCenter=target.getCenter(new T.Vector3());
            // Keep the bottom on the original resting plane. No non-uniform scaling.
            replacement.position.set(toCenter.x-fromCenter.x*scale,target.min.y-from.min.y*scale,toCenter.z-fromCenter.z*scale);
            replacement.traverse(part => {
              if (!part.isMesh) return;
              part.castShadow=true; part.receiveShadow=true;
              for (const material of Array.isArray(part.material)?part.material:[part.material]) {
                if (material?.map && renderer) material.map.anisotropy=renderer.capabilities.getMaxAnisotropy();
              }
            });
            prepared.push({id,root,replacement,scale});
          }
          if (cancelled) break;
          for (const item of prepared) {
            // Avoid duplicates if the helper is accidentally started twice.
            if (item.root.getObjectByName(`Fotoabgleich_${item.id}`)) continue;
            item.root.traverse(part => { if (part.isMesh) part.visible=false; });
            item.root.add(item.replacement);
          }
          model.updateWorldMatrix(true,true);
          onChange();
          const outcome={productId:group.productId,success:true,placements:prepared.map(({id})=>id),scales:prepared.map(({id,scale})=>({id,scale}))};
          results.push(outcome); onResult(outcome);
        } catch(error) {
          const outcome={productId:group.productId,success:false,reason:error?.message||String(error)};
          results.push(outcome);onResult(outcome);
        }
      }
      return results;
    } finally {cleanup();}
  };
  return {done:run(),cancel(){cancelled=true;cleanup();}};
}

