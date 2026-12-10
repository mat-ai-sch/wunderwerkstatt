/** PP1_006: Projektion dreier unveränderter Originalbildausschnitte auf die
 * drei bereits vorhandenen Kapsel-Meshes. Vordere Ansicht angenähert; Rückseite,
 * Bildwinkel und unmessbare Tiefe bleiben nicht belegbar. Keine neuen Teile. */
export function projectLandlichtPhoto(scene, productId, texture, T) {
  let pods=0, components=0, matchedSoil=0;
  scene.traverse(object=>{
    if(!object.isMesh||!object.material)return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    if(materials.length!==1)return;
    const material=materials[0],name=material.name||'';
    if(name.includes('Floristische Einlage · dunkle trockene Fasern')){
      const copy=material.clone();copy.color.setHex(0x504831);copy.name+=' | Fotoabgleich';object.material=copy;matchedSoil++;
    }
    if(productId!=='landlicht-klein'||!name.includes('Blaugrüne Saatkapsel mit weißgrauem Belag'))return;
    const geometry=object.geometry.clone(), index=geometry.index, position=geometry.getAttribute('position');
    if(!index||!position)throw new Error('Kapselgeometrie unvollständig');
    const parent=new Int32Array(position.count).fill(-1);
    function root(x){let p=x;while(parent[p]!==p)p=parent[p];while(parent[x]!==x){let t=parent[x];parent[x]=p;x=t;}return p;}
    for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);for(const x of [a,b,c])if(parent[x]===-1)parent[x]=x;parent[root(b)]=root(a);parent[root(c)]=root(a);}
    const groups=new Map();for(let i=0;i<parent.length;i++){if(parent[i]<0)continue;const r=root(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i);}
    const pieces=[...groups.values()].filter(x=>x.length>20).map(indices=>{let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;for(const i of indices){minX=Math.min(minX,position.getX(i));maxX=Math.max(maxX,position.getX(i));minY=Math.min(minY,position.getY(i));maxY=Math.max(maxY,position.getY(i));minZ=Math.min(minZ,position.getZ(i));maxZ=Math.max(maxZ,position.getZ(i));}return {indices,minX,maxX,minY,maxY,minZ,maxZ,center:(minX+maxX)/2};}).sort((a,b)=>a.center-b.center);
    if(pieces.length!==3)throw new Error(`Erwartet drei Kapseln, erhalten ${pieces.length}`);
    const uv=new Float32Array(position.count*2);
    for(let k=0;k<pieces.length;k++){const q=pieces[k],cx=(q.minX+q.maxX)/2,cy=(q.minY+q.maxY)/2,cz=(q.minZ+q.maxZ)/2;for(const i of q.indices){const x=position.getX(i),y=position.getY(i),z=position.getZ(i);uv[2*i]=(k+(0.02+0.96*(x-q.minX)/(q.maxX-q.minX)))/3;uv[2*i+1]=0.02+0.96*(y-q.minY)/(q.maxY-q.minY);position.setXYZ(i,cx+(x-cx)*1.35,cy+(y-cy)*1.35,cz+(z-cz)*1.35);}}
    geometry.setAttribute('uv',new position.constructor(uv,2));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();object.geometry=geometry;
    const copy=material.clone();copy.map=texture;copy.color.setHex(0xffffff);copy.vertexColors=false;copy.roughness=.85;copy.name+=' | Originalfoto-Ausschnitte';copy.needsUpdate=true;object.material=copy;pods++;components+=pieces.length;
  });
  return {productId,pods,components,matchedSoil};
}
