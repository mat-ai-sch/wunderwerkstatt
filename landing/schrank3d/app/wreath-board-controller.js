/** Source-based, reduced-geometry wreaths for the presentation board.
 * The existing product roots and clickable anchors are never replaced.
 * Originals are restored outside the board view; downloads are sequential.
 */
const DEFINITIONS={
 waldgefluester:{placement:'saisonbrett-01',file:'saisonbrett-01-70.glb',bytes:5324896},
 adventsliebe:{placement:'saisonbrett-02',file:'saisonbrett-02-70.glb',bytes:6451232},
 waldruhe:{placement:'saisonbrett-03',file:'saisonbrett-03-70.glb',bytes:6031144}
};
export function createWreathBoardController({T,model,renderer,load,prepare=()=>{},onChange=()=>{},assetBase='./scene-grey/produktdetails/'}) {
 const records=new Map();let boardActive=false,focus=null,disposed=false,queue=null;
 const changed=(shadow=false)=>{if(shadow&&renderer)renderer.shadowMap.needsUpdate=true;onChange()};
 const reflect=rec=>{
  const show=boardActive&&Boolean(rec.replacement);let modified=false;
  for(const {mesh,visible} of rec.originals){const v=show?false:visible;if(mesh.visible!==v){mesh.visible=v;modified=true}}
  if(rec.replacement&&rec.replacement.visible!==show){rec.replacement.visible=show;modified=true}
  return modified;
 };
 for(const [id,def] of Object.entries(DEFINITIONS)){
  const root=model.getObjectByName('Content_Item_'+def.placement);
  if(!root||root.userData.productId!==id)throw Error('Kranzplatzierung fehlt: '+id);
  const originals=[];root.traverse(mesh=>{if(mesh.isMesh)originals.push({mesh,visible:mesh.visible})});
  if(!originals.length)throw Error('Kranzgeometrie fehlt: '+id);
  records.set(id,{id,def,root,originals,replacement:null,promise:null,error:null});
 }
 const ensure=id=>{
  const rec=records.get(id);if(!rec||disposed)return Promise.resolve(null);
  if(rec.promise)return rec.promise;
  rec.promise=(async()=>{try{
   const gltf=await load(assetBase+rec.def.file,rec.def.bytes);
   if(disposed)return null;
   prepare(gltf.scene);
   const rep=gltf.scene.getObjectByName('Content_Item_'+rec.def.placement);
   if(!rep||rep.userData.productId!==id)throw Error('Falsche Kranzdatei: '+id);
   rec.root.updateMatrix();rep.updateMatrix();const delta=rec.root.matrix.clone().invert().multiply(rep.matrix);
   rep.name='Detail_Kranz_'+id;rep.userData={};rep.matrixAutoUpdate=false;rep.matrix.copy(delta);rep.visible=false;
   rep.traverse(part=>{if(!part.isMesh)return;part.castShadow=true;part.receiveShadow=true;for(const m of Array.isArray(part.material)?part.material:[part.material])if(m?.map&&renderer)m.map.anisotropy=renderer.capabilities.getMaxAnisotropy()});
   rec.root.add(rep);rec.replacement=rep;model.updateMatrixWorld(true);reflect(rec);changed(false);return rec;
  }catch(error){rec.error=error;console.warn('Kranzdetail:',id,error.message);return null}})();return rec.promise;
 };
 const startQueue=()=>{
  if(queue||!boardActive||disposed)return;
  queue=(async()=>{let changedShadow=false;
   while(boardActive&&!disposed){
    const pending=[...records.values()].filter(rec=>!rec.promise&&!rec.error);
    if(!pending.length)break;
    const rec=pending.find(entry=>entry.id===focus)||pending[0];
    const loaded=await ensure(rec.id);if(loaded)changedShadow=true;
   }
   if(changedShadow&&!disposed)changed(true);
  })().finally(()=>{queue=null;if(boardActive&&!disposed&&[...records.values()].some(r=>!r.promise&&!r.error))startQueue()});
 };
 function update(state){
  if(disposed)return;
  const names=[state.focused,state.from,state.to].filter(id=>records.has(id));
  const nextActive=names.length>0;focus=names[0]||null;
  if(nextActive!==boardActive){boardActive=nextActive;let modified=false;for(const rec of records.values())modified=reflect(rec)||modified;if(modified)changed(true)}
  if(boardActive)startQueue();
 }
 return {update,ready:ensure,dispose(){disposed=true;boardActive=false;for(const rec of records.values())reflect(rec)}};
}
