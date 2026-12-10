/** Reuse the approved front galvanized-pot surfaces for the two rear pots.
 * Requires applyRefinedContents to have completed successfully.  All
 * placements and selection anchors are retained; photo textures are shared.
 */
export function applyRearZincPots(T, model) {
  const mapping = [
    ['unten-rechts-01', 'pot-front-left', 'unten-rechts-03', 'pot-rear-left'],
    ['unten-rechts-02', 'pot-front-right', 'unten-rechts-04', 'pot-rear-right']
  ];
  const names = obj => (Array.isArray(obj.material) ? obj.material : [obj.material]).filter(Boolean).map(m => m.name);
  const hasMaterial = (root, material) => { let found=false; root.traverse(o => {if(names(o).includes(material)) found=true}); return found; };
  const get = id => { const obj=model.getObjectByName('Content_Item_'+id); if(!obj) throw Error(`Topfposition fehlt: ${id}`); return obj; };
  const bounds = (root, piece) => {
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert(), box=new T.Box3(), tmp=new T.Box3(), mat=root.matrixWorld.clone();
    piece.traverse(o=>{ if(!o.isMesh || !o.geometry) return; if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      if(!o.geometry.boundingBox || o.geometry.boundingBox.isEmpty())return;
      mat.multiplyMatrices(inverse,o.matrixWorld); box.union(tmp.copy(o.geometry.boundingBox).applyMatrix4(mat)); });
    return box;
  };
  const changes=mapping.map(([frontId,frontName,rearId,rearName])=>{
    const front=get(frontId),rear=get(rearId);
    if(rear.userData.rearZincApplied)throw Error(`Topf bereits bearbeitet: ${rearId}`);
    const source=front.children.filter(c=>hasMaterial(c,`Originalfoto Zink | ${frontName}`));
    const target=rear.children.filter(c=>hasMaterial(c,`Topftannen | Fotooberfläche ${rearName}`));
    if(source.length!==1 || target.length!==1) throw Error(`Gefäßgeometrie ${rearId}: Quelle ${source.length}, Ziel ${target.length}`);
    const a=bounds(front,source[0]),b=bounds(rear,target[0]);
    if(a.isEmpty()||b.isEmpty())throw Error(`Leeres Gefäß: ${rearId}`);
    const sizeA=a.getSize(new T.Vector3()),sizeB=b.getSize(new T.Vector3());
    if(Math.min(sizeA.x,sizeA.y,sizeA.z,sizeB.x,sizeB.y,sizeB.z)<1e-7)throw Error(`Ungültige Gefäßgröße: ${rearId}`);
    const scale=new T.Vector3(sizeB.x/sizeA.x,sizeB.y/sizeA.y,sizeB.z/sizeA.z);
    if(Math.max(scale.x,scale.y,scale.z)>1.5 || Math.min(scale.x,scale.y,scale.z)<.5)throw Error(`Unerwartete Größenabweichung: ${rearId}`);
    return {frontId,rearId,source:source[0],rear,target:target[0],a,b,scale};
  });
  for(const c of changes){
    const replacement=new T.Group(); replacement.name=`Referenzzink_${c.rearId}`;
    replacement.scale.copy(c.scale);
    const ac=c.a.getCenter(new T.Vector3()),bc=c.b.getCenter(new T.Vector3());
    replacement.position.set(bc.x-ac.x*c.scale.x,c.b.min.y-c.a.min.y*c.scale.y,bc.z-ac.z*c.scale.z);
    replacement.add(c.source.clone(true));
    c.target.traverse(o=>{if(o.isMesh)o.visible=false}); c.rear.add(replacement);
    c.rear.userData.rearZincApplied=true;
  }
  model.updateMatrixWorld(true);
  return changes.map(c=>({frontId:c.frontId,rearId:c.rearId,scale:c.scale.toArray()}));
}

