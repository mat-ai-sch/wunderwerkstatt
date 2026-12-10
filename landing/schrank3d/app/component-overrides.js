/** Apply locally exported reference-photo finishes before CabinetScene.addContents.
 * Original glTF remains untouched on disk; groups retain their userData.
 * Intentionally validates all inputs before replacing any meshes.
 */
export function mergeRefinedContents(contents, refined) {
  const bags=['innentuer-rechts-01','innentuer-rechts-02','innentuer-rechts-03'];
  const pots=[['unten-rechts-01','pot-front-left'],['unten-rechts-02','pot-front-right']];
  const name=id=>'Content_Item_'+id;
  const must=(scene,id)=>{
    const obj=scene.getObjectByName(name(id));
    if(!obj)throw new Error(`3D-Detail fehlt: ${name(id)}`);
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
    const old=must(contents,id), replacement=must(refined,id);
    if(!old.parent)throw new Error(`Tütenanker ohne Elternobjekt: ${id}`);
    if(!replacement.children.length)throw new Error(`Tütendetail leer: ${id}`);
    return {id,old,replacement,parent:old.parent};
  });
  const potChanges=pots.map(([id,kind])=>{
    const old=must(contents,id), replacement=must(refined,id);
    const orig=old.children.filter(child=>findMaterial(child,`Topftannen | Fotooberfläche ${kind}`));
    const next=replacement.children.filter(child=>findMaterial(child,`Originalfoto Zink | ${kind}`));
    if(orig.length!==1||next.length!==1)throw new Error(`Gefäßdetail ${id}: alt ${orig.length}, neu ${next.length}`);
    // Each source group is expressed relative to the same original parent.
    // Check translation, orientation and scale before moving its children.
    if(old.position.distanceTo(replacement.position)>1e-5 ||
       1-Math.abs(old.quaternion.dot(replacement.quaternion))>1e-5 ||
       old.scale.distanceTo(replacement.scale)>1e-5)
      throw new Error(`Gefäßkoordinaten stimmen nicht: ${id}`);
    return {id,old,original:orig[0],next:next[0]};
  });
  for(const {old,replacement,parent} of bagChanges){
    replacement.userData={...old.userData,...replacement.userData};
    parent.add(replacement);parent.remove(old);
  }
  for(const {old,original,next} of potChanges){old.remove(original);old.add(next);}
  return {bags:bagChanges.map(x=>x.id),pots:potChanges.map(x=>x.id)};
}
