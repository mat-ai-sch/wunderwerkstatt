/**
 * Hide only the three explicit, unrequested pod/stem materials of the four
 * Adventsbaum placements. Existing roots, needles, signs, pots and tags remain.
 * This is a reversible runtime change; neither reference photos nor GLB change.
 */
const targets = ['unten-rechts-01', 'unten-rechts-02', 'unten-rechts-03', 'unten-rechts-04'];
const unwanted = new Set([
  'Topftannen | Grüne Stängel',
  'Topftannen | Hell geaderte Kapseln',
  'Topftannen | Sichtbare Kapseladern',
]);

export function removeUnwantedBuds(model) {
  const candidates=[];
  const found=[];
  for (const id of targets) {
    const root=model.getObjectByName(`Content_Item_${id}`);
    if (!root || root.userData.productId !== 'adventsbaum') throw new Error(`Adventsbaum nicht gefunden: ${id}`);
    let count=0;
    root.traverse(object=>{
      if (!object.isMesh || !object.material) return;
      const materials=Array.isArray(object.material) ? object.material : [object.material];
      const names=materials.map(material=>material?.name);
      if (!names.some(name=>unwanted.has(name))) return;
      // Never hide a mesh that also contains a material used by a preserved element.
      if (!names.every(name=>unwanted.has(name))) throw new Error(`Gemischtes Adventsbaum-Mesh: ${id} ${names.join(', ')}`);
      candidates.push(object);count++;
    });
    found.push({id,count});
  }
  // Protect against unexpectedly changed exporters or materials.
  const expected=[3,1,3,0];
  if (found.some((entry,index)=>entry.count!==expected[index]))
    throw new Error(`Abweichende Adventsbaum-Geometrie: ${JSON.stringify(found)}`);
  for (const object of candidates) object.visible=false;
  return {placements:found, hiddenMeshes:candidates.length};
}
