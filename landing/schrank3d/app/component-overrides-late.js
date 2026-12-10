/** Apply details after addContents, preserving original selectable roots and anchors.
 * Lookup from CabinetScene.model because addContents reparents Content_Door_R.
 * The loader asset must have the same root names and local parent coordinate system.
 */
export function applyRefinedContents(model, refined, maxAnisotropy=1) {
  const bags=['innentuer-rechts-01','innentuer-rechts-02','innentuer-rechts-03'];
  const pots=[['unten-rechts-01','pot-front-left'],['unten-rechts-02','pot-front-right']];
  const must=(root,id)=>{
    const obj=root.getObjectByName('Content_Item_'+id);
    if(!obj)throw new Error(`3D-Detail fehlt: ${id}`);
    return obj;
  };
  const findMaterial=(object,name)=>{
    let hit=false;
    object.traverse(o=>{
      for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat?.name===name)hit=true;
    });
    return hit;
  };
  const bagChanges=bags.map(id=>{
    const old=must(model,id),replacement=must(refined,id);
    if(!old.parent||!replacement.children.length||old.userData.wunderRefined)throw new Error(`Tütendetail nicht einsetzbar: ${id}`);
    old.updateMatrix();replacement.updateMatrix();
    // Both roots were exported relative to the same Content_Door_R coordinate system.
    // Compensate the original root transform while retaining its identity for selection.
    const delta=old.matrix.clone().invert().multiply(replacement.matrix);
    return {id,old,replacement,delta,oldChildren:[...old.children]};
  });
  const potChanges=pots.map(([id,kind])=>{
    const old=must(model,id),replacement=must(refined,id);
    if(old.userData.wunderRefined)throw new Error(`Gefäßdetail schon eingesetzt: ${id}`);
    const orig=old.children.filter(child=>findMaterial(child,`Topftannen | Fotooberfläche ${kind}`));
    const next=replacement.children.filter(child=>findMaterial(child,`Originalfoto Zink | ${kind}`));
    if(orig.length!==1||next.length!==1)throw new Error(`Gefäßdetail ${id}: alt ${orig.length}, neu ${next.length}`);
    if(old.position.distanceTo(replacement.position)>1e-5||1-Math.abs(old.quaternion.dot(replacement.quaternion))>1e-5||old.scale.distanceTo(replacement.scale)>1e-5)
      throw new Error(`Gefäßkoordinaten stimmen nicht: ${id}`);
    return {id,old,original:orig[0],next:next[0]};
  });
  const style=group=>group.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.castShadow=true;obj.receiveShadow=true;
    for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])if(mat?.map)mat.map.anisotropy=maxAnisotropy;
  });
  for(const {old,replacement,delta,oldChildren} of bagChanges){
    for(const child of oldChildren)child.traverse(obj=>{if(obj.isMesh)obj.visible=false;});
    replacement.name='Detail_Papiertuete';replacement.userData={};replacement.matrixAutoUpdate=false;replacement.matrix.copy(delta);
    old.add(replacement);old.userData.wunderRefined=true;style(replacement);
  }
  for(const {old,original,next} of potChanges){
    original.traverse(obj=>{if(obj.isMesh)obj.visible=false;});old.add(next);old.userData.wunderRefined=true;style(next);
  }
  model.updateMatrixWorld(true);
  return {bags:bagChanges.map(x=>x.id),pots:potChanges.map(x=>x.id)};
}
