// A small, separately measured winter setting. No geometry or material of the
// photographed products is changed; the generated textures are local accents.
import * as T from '../vendor/scene-engine.js?v=kranzwechsel-20261122';

const smooth=n=>{n=Math.max(0,Math.min(1,n));return n*n*(3-2*n);};
const board=new Set(['waldgefluester','adventsliebe','waldruhe']);
const random=seed=>{let x=seed>>>0;return()=>((x=(1664525*x+1013904223)>>>0)/4294967296);};
// The provisional geometry remains in the source for further development,
// but is deliberately not shown after the visual quality review.
const provisionalVisualsEnabled=new URLSearchParams(location.search).has('winter-study');

// Consolidate individual botanical blades into a handful of 3D meshes. The
// bundled engine exports PlaneGeometry, so its vertices are reused here.
function bladeMesh(quads,color){
  if(!quads.length)return null;
  const n=quads.length,geometry=new T.PlaneGeometry(1,1,2*n-1,1);
  const position=geometry.attributes.position,indices=[];
  for(let i=0;i<n;i++){
    const q=quads[i],a=2*i,b=a+1,c=2*n+a,d=c+1;
    position.setXYZ(a,...q[0]);position.setXYZ(b,...q[1]);
    position.setXYZ(c,...q[2]);position.setXYZ(d,...q[3]);
    indices.push(a,c,b,b,c,d);
  }
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({color,roughness:1,side:T.DoubleSide,transparent:true,depthWrite:false});
  return new T.Mesh(geometry,material);
}

// Irregular fine stems occupy real positions beside the cabinet. These are
// scenery objects, separate from all product and cabinet meshes.
function makeWinterPlants(mobile){
  const root=new T.Group(),materials=[],owned=[],rng=random(7820);
  const stems=[],warm=[],light=[],frost=[];
  const centers=mobile?[[-.77,.33,.46],[1.32,.31,.39]]:
    [[-.77,.36,.52],[-1.35,.24,.39],[1.29,.35,.45],[1.76,.21,.34]];
  function line(target,a,b,width){
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1;
    const px=-dy/length*width,py=dx/length*width;
    target.push([[a[0]-px,a[1]-py,a[2]],[a[0]+px,a[1]+py,a[2]],[b[0]-px*.42,b[1]-py*.42,b[2]],[b[0]+px*.42,b[1]+py*.42,b[2]]]);
  }
  for(const [cx,cz,height] of centers){
    const count=mobile?28:42;
    for(let i=0;i<count;i++){
      const x=cx+(rng()-.5)*.16,z=cz+(rng()-.5)*.15;
      const h=height*(.40+rng()*.80),lean=(rng()-.5)*h*1.05;
      const start=[x,.016,z],mid=[x+lean*.32,h*.56,z+(rng()-.5)*.025],tip=[x+lean,h,z+(rng()-.5)*.055];
      line(stems,start,mid,.0031);line(stems,mid,tip,.0020);
      // Delicate tapered seed branches at varied angles; no repeated sprites.
      if(rng()<.75){
        const branchCount=4+Math.floor(rng()*6),size=h*(.08+rng()*.12);
        for(let j=0;j<branchCount;j++){
          const t=.68+j/branchCount*.29,side=(j%2?1:-1),spread=size*(.35+rng()*.65);
          const b=[x+lean*t,h*t,z],e=[b[0]+side*spread,b[1]+spread*(.2+rng()*.5),z];
          line(warm,b,e,.0016);
          const seed=[e[0]+side*spread*.22,e[1]+spread*.22,z];
          line(rng()<.55?light:frost,e,seed,.0028+rng()*.0016);
          if(rng()<.46){const e2=[b[0]+side*spread*.56,b[1]+spread*.82,z];line(light,b,e2,.0014);}
        }
      }
    }
  }
  for(const [quads,color] of [[stems,0x8d8069],[warm,0xa39479],[light,0xc1b49a],[frost,0xe6e2d7]]){
    const mesh=bladeMesh(quads,color);if(!mesh)continue;
    // A color-stable natural palette avoids overexposure from the shop's
    // strong studio lights; all geometry is still spatial and independent.
    mesh.material.dispose();mesh.material=new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:T.DoubleSide});
    mesh.frustumCulled=false;
    root.add(mesh);materials.push([mesh.material,1]);owned.push(mesh.geometry);
  }
  return {root,materials,owned};
}

// A few low warm pinpoints, in the scene behind the plant group. One draw
// call, with a soft warm halo and individually timed gentle glimmers.
function makeWinterLights(mobile){
  const rng=random(6325),count=mobile?8:12,geometry=new T.PlaneGeometry(1,1,2*count-1,1);
  const pos=geometry.attributes.position,uv=geometry.attributes.uv,norm=geometry.attributes.normal,indices=[];
  for(let i=0;i<count;i++){
    const left=i%2===0,x=left?(-1.36+rng()*.65):(1.19+rng()*.63);
    const y=.12+rng()*.41,z=.27+rng()*.10,r=.050+rng()*.020,phase=rng()*6.28;
    const a=2*i,b=a+1,c=2*count+a,d=c+1;
    for(const [n,dx,dy,u,v] of [[a,-r,r,0,1],[b,r,r,1,1],[c,-r,-r,0,0],[d,r,-r,1,0]]){
      pos.setXYZ(n,x+dx,y+dy,z);uv.setXY(n,u,v);norm.setXYZ(n,phase,0,0);
    }
    indices.push(a,c,b,b,c,d);
  }
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{clock:{value:0},strength:{value:0}},
    vertexShader:`varying vec2 vUv;varying float vPhase;void main(){vUv=uv;vPhase=normal.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform float clock;uniform float strength;varying vec2 vUv;varying float vPhase;
      void main(){float d=length(vUv-.5);float core=1.0-smoothstep(.02,.12,d);float halo=(1.0-smoothstep(.08,.50,d))*.38;
      float pulse=.75+.25*sin(clock*.75+vPhase);gl_FragColor=vec4(vec3(.88,.53,.20),strength*pulse*(core*.95+halo));
      #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(geometry,material);mesh.frustumCulled=false;
  return {mesh,geometry,material};
}

// Three small, softly blended contact drifts replace the previously rejected
// solid blue stripe. They sit at the objects' feet, never over the products.
function makeContactSnow(mobile){
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=128;
  const ctx=canvas.getContext('2d');
  for(const [x,y,rx,ry,opacity] of [[98,82,112,30,.55],[198,72,142,40,.64],[286,82,100,29,.50]]){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,`rgba(255,255,253,${opacity})`);g.addColorStop(.55,`rgba(248,250,248,${opacity*.65})`);g.addColorStop(1,'rgba(241,244,241,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:T.DoubleSide});
  const geometry=new T.PlaneGeometry(1,1),root=new T.Group();
  for(const [x,width,z] of (mobile?[[-.82,.78,.02],[1.38,.58,-.09]]:[[-1.02,1.0,.03],[1.65,.78,-.10]])){
    const patch=new T.Mesh(geometry,material);patch.scale.set(width,.27,1);
    patch.position.set(x,.015,z);patch.frustumCulled=false;root.add(patch);
  }
  return {root,texture,geometry,material};
}

// Add small, real surface patches only to the separate scenery tree. Their
// position is sampled from upward-facing needle geometry, so snow follows the
// boughs instead of painting the entire tree a uniform gray.
function makeSnowOnBranches(part,mobile){
  const source=part.geometry,positions=source?.attributes?.position,normals=source?.attributes?.normal;
  if(!positions||!normals)return null;
  const idx=source.index,total=idx?idx.count:positions.count,rng=random(42834),patches=[];
  for(let t=0;t+2<total;t+=3){
    if(rng()>.15)continue;
    const ids=[0,1,2].map(n=>idx?idx.getX(t+n):t+n);
    const ny=ids.reduce((v,i)=>v+normals.getY(i),0)/3;
    if(ny<.12)continue;
    const points=ids.map(i=>[positions.getX(i),positions.getY(i),positions.getZ(i)]);
    const center=[0,1,2].map(k=>points.reduce((v,p)=>v+p[k],0)/3);
    const fraction=.45+rng()*.38,offset=.00012+rng()*.00008;
    const tip=points.map(p=>[p[0]*fraction+center[0]*(1-fraction),p[1]*fraction+center[1]*(1-fraction)+offset,p[2]*fraction+center[2]*(1-fraction)]);
    patches.push([tip[0],tip[1],tip[2],tip[2]]);
    if(patches.length>=(mobile?420:850))break;
  }
  const mesh=bladeMesh(patches,0xf1f2e9);if(mesh){mesh.material.roughness=1;mesh.renderOrder=1;mesh.frustumCulled=false;}
  return mesh;
}

// All flakes share one draw call. Their spatial positions and slow movement
// are real scene coordinates rather than a screen-sized overlay.
function createSnowfall(mobile){
  const count=mobile?34:50,rng=random(38615),geometry=new T.PlaneGeometry(1,1,2*count-1,1);
  const positions=geometry.attributes.position,uvs=geometry.attributes.uv,normals=geometry.attributes.normal,indices=[];
  for(let i=0;i<count;i++){
    const left=i%2===0,cx=left?(-1.18+rng()*.64):(1.25+rng()*.50);
    const cy=rng()*1.95,cz=-.35-rng()*.8,r=.014+rng()*.011;
    const phase=rng()*6.28,speed=.055+rng()*.035,a=2*i,b=a+1,c=2*count+a,d=c+1;
    for(const [index,x,y,u,v] of [[a,-r,r,0,1],[b,r,r,1,1],[c,-r,-r,0,0],[d,r,-r,1,0]]){
      positions.setXYZ(index,cx+x,cy+y,cz);uvs.setXY(index,u,v);normals.setXYZ(index,phase,cy,speed);
    }
    indices.push(a,c,b,b,c,d);
  }
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{clock:{value:0},strength:{value:0}},
    vertexShader:`uniform float clock; varying vec2 vUv; varying float vFade;
      void main(){
        vUv=uv;vec3 p=position;
        // Wrap the flake centre, not the individual quad vertices. This keeps
        // flakes intact when they re-enter at the top of the small scene.
        float centreY=mod(normal.y-clock*normal.z+1.95,1.95);
        p.y=centreY+(position.y-normal.y);
        p.x+=sin(clock*.55+normal.x)*.018;
        vFade=smoothstep(0.0,.12,centreY)*(1.0-smoothstep(1.80,1.95,centreY));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
      }`,
    fragmentShader:`uniform float strength; varying vec2 vUv; varying float vFade;
      void main(){
        float d=length(vUv-vec2(.5));
        float edge=1.0-smoothstep(.19,.50,d);
        float core=1.0-smoothstep(.02,.28,d);
        vec3 tint=mix(vec3(.50,.57,.54),vec3(.98,.99,.97),core);
        gl_FragColor=vec4(tint,strength*vFade*(edge*.42+core*.52));
        #include <colorspace_fragment>
      }`});
  return {mesh:new T.Mesh(geometry,material),geometry,material};
}

function createGroundSetting(mobile){
  const root=new T.Group();root.name='winter-ground-setting';
  const materials=[],owned=[];
  // A translucent, organically edged island, not a full-screen background.
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=384;
  const ctx=canvas.getContext('2d'),rng=random(5183);ctx.clearRect(0,0,768,384);
  ctx.save();ctx.translate(384,192);ctx.scale(1,.50);
  const snow=ctx.createRadialGradient(-30,-10,24,0,0,355);
  snow.addColorStop(0,'rgba(255,255,253,.99)');snow.addColorStop(.56,'rgba(250,251,249,.98)');
  snow.addColorStop(.82,'rgba(229,234,230,.84)');snow.addColorStop(1,'rgba(229,234,230,0)');
  ctx.fillStyle=snow;ctx.beginPath();ctx.arc(0,0,355,0,Math.PI*2);ctx.fill();
  // Very low-frequency translucent snow drifts add depth without a hard edge.
  for(let i=0;i<22;i++){
    const x=(rng()-.5)*620,y=(rng()-.5)*400,r=15+rng()*72;
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,`rgba(155,170,167,${.018+rng()*.028})`);g.addColorStop(1,'rgba(185,194,184,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const groundGeometry=new T.PlaneGeometry(3.55,1.36,44,24);
  const pos=groundGeometry.attributes.position;
  // Gentle surface irregularity is real geometry, not a painted backdrop.
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i);
    // Two lower rounded snow drifts provide actual height at the contact edge.
    const left=.065*Math.exp(-((x+1.05)**2/.12+(y-.20)**2/.08));
    const right=.075*Math.exp(-((x-1.25)**2/.13+(y+.04)**2/.08));
    const drift=.022*Math.exp(-((x-.3)**2/.32+(y+.15)**2/.08));
    const edge=Math.pow(Math.abs(y)/.68,4),shape=1-.25*edge;
    pos.setX(i,x*shape);pos.setY(i,y+.035*Math.sin(x*4.1)*edge);
    pos.setZ(i,.006*Math.sin(x*4.1)*Math.cos(y*5.2)+left+right+drift);
  }
  groundGeometry.computeVertexNormals();
  // Snow keeps its white reflectance in the existing studio lighting; only
  // this separate surface changes, never the cabinet or product materials.
  const groundMaterial=new T.MeshBasicMaterial({map:texture,color:0xffffff,transparent:true,depthWrite:false,side:T.DoubleSide});
  // A gentle receding terrain slope remains legible to the original level
  // camera while retaining actual depth during the existing camera moves.
  const ground=new T.Mesh(groundGeometry,groundMaterial);ground.rotation.x=-1.12;ground.position.set(.32,-.095,-.07);
  // Its previous radial border produced a visible green-gray ellipse against
  // the cream page. Keep the terrain geometry without drawing that border.
  ground.visible=false;
  ground.renderOrder=0;root.add(ground);materials.push([groundMaterial,1]);owned.push(groundGeometry,texture);
  // Explicit contact shadows stay cheap and local even while the camera moves.
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=256;shadowCanvas.height=128;
  const sc=shadowCanvas.getContext('2d');sc.translate(128,64);sc.scale(1,.36);
  const shade=sc.createRadialGradient(0,0,3,0,0,110);shade.addColorStop(0,'rgba(71,79,67,.23)');shade.addColorStop(.6,'rgba(71,79,67,.10)');shade.addColorStop(1,'rgba(71,79,67,0)');
  sc.fillStyle=shade;sc.beginPath();sc.arc(0,0,110,0,Math.PI*2);sc.fill();
  const shadowTexture=new T.CanvasTexture(shadowCanvas);shadowTexture.colorSpace=T.SRGBColorSpace;
  const shadowGeometry=new T.PlaneGeometry(1.1,.70);
  const shadowMaterial=new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,side:T.DoubleSide});
  for(const [x,z,s] of [[0,.12,1],[1.01,.28,.48]]){
    const mesh=new T.Mesh(shadowGeometry,shadowMaterial);mesh.rotation.x=-Math.PI/2;mesh.position.set(x,.016,z);mesh.scale.set(s,s,s);root.add(mesh);
  }
  materials.push([shadowMaterial,1]);owned.push(shadowGeometry,shadowTexture);
  const dark=[],mid=[],light=[],frost=[];
  const treeSites=[{x:-.83,z:-.36,h:.85,seed:48},{x:-1.16,z:-.67,h:.53,seed:89},
    {x:1.46,z:-.40,h:.73,seed:129},{x:1.76,z:-.68,h:.46,seed:912}];
  // Retain the rejected study for reference without constructing it at runtime.
  const legacySymbolSketches=false;
  for(const t of legacySymbolSketches?treeSites:[]){
    const rng=random(t.seed),levels=mobile?8:10,branches=mobile?6:7;
    // Irregular layered boughs radiate in x/z and therefore produce parallax.
    for(let tier=0;tier<levels;tier++){
      const f=(tier+.5)/levels,y=.09+t.h*(.1+f*.85),radius=t.h*(.24*(1-f)+.012);
      for(let j=0;j<branches;j++){
        const angle=j*Math.PI*2/branches+tier*.82+(rng()-.5)*.23;
        const len=radius*(.78+rng()*.40),dx=Math.cos(angle),dz=Math.sin(angle);
        const tip=[t.x+dx*len,y-len*(.18+rng()*.12),t.z+dz*len];
        const rootPoint=[t.x,y,t.z],w=.006+t.h*.009;
        const quad=[[rootPoint[0],rootPoint[1]+w,rootPoint[2]],[tip[0],tip[1]+w*.15,tip[2]],[rootPoint[0],rootPoint[1]-w,rootPoint[2]],[tip[0],tip[1]-w*.15,tip[2]]];
        (j%3===0?dark:mid).push(quad);
        for(let k=1;k<=3;k++){
          const part=k/4,px=t.x+dx*len*part,py=y+(tip[1]-y)*part,pz=t.z+dz*len*part;
          for(const sign of [-1,1]){
            const a=angle+sign*(.38+rng()*.24),twigLen=len*(.29-rng()*.06)*(1-part*.3);
            const end=[px+Math.cos(a)*twigLen,py+twigLen*.19,pz+Math.sin(a)*twigLen];
            const width=twigLen*(.12+rng()*.06);
            (rng()<.32?light:mid).push([[px,py+width,pz],[end[0],end[1],end[2]],[px,py-width,pz],[end[0],end[1]-.002,end[2]]]);
            if(rng()>.78)frost.push([[px,py+width+.002,pz],[end[0],end[1]+.002,end[2]],[px,py+width*.66,pz],[end[0],end[1],end[2]]]);
          }
        }
      }
    }
  }
  const placeholder=[];
  for(const [quads,color] of [[dark,0x455e4e],[mid,0x617d68],[light,0x8a9c85],[frost,0xe8ede2]]){
    const mesh=bladeMesh(quads,color);if(!mesh)continue;root.add(mesh);materials.push([mesh.material,1]);owned.push(mesh.geometry);
    mesh.visible=false;placeholder.push(mesh);
  }
  return {root,materials,owned,placeholder,ground};
}

function imageTexture(url,srgb=false,flipY=true){
  const image=new Image();image.src=url;
  return image.decode().then(()=>{const t=new T.CanvasTexture(image);t.flipY=flipY;if(srgb)t.colorSpace=T.SRGBColorSpace;return t;});
}

// Poly Haven's snow_02 is CC0. This mask attenuates the actual textured 3D
// geometry at its irregular edges and keeps it inside the composition.
function makeSnowMask(){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,512,256);
  // All gradients end strictly inside the image boundary, so the transparent
  // material cannot leave the straight-edged carpet seen in the prior study.
  for(const [x,y,rx,ry,strength] of [[126,125,106,79,.70],[255,128,150,96,.85],[386,122,106,77,.69]]){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,.08,0,0,1);
    g.addColorStop(0,`rgba(255,255,255,${strength})`);g.addColorStop(.58,`rgba(255,255,255,${strength*.72})`);g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  return new T.CanvasTexture(canvas);
}

export function createWinterLandscape(scene,options={}){
  const setting=createGroundSetting(options.mobile);scene.add(setting.root);setting.root.updateMatrixWorld(true);
  const plants=makeWinterPlants(options.mobile);setting.root.add(plants.root);
  setting.materials.push(...plants.materials);setting.owned.push(...plants.owned);
  const contactSnow=makeContactSnow(options.mobile);setting.root.add(contactSnow.root);
  setting.materials.push([contactSnow.material,1]);setting.owned.push(contactSnow.texture,contactSnow.geometry);
  const snowfall=createSnowfall(options.mobile);setting.root.add(snowfall.mesh);
  const lights=makeWinterLights(options.mobile);setting.root.add(lights.mesh);
  let disposed=false,credit=null,treeMaterial=null,treesLoadedAt=0,treeTexture=null,treeGeometry=null,snowRidgeMaterial=null;
  let shown=false;
  const loadNaturalScenery=async()=>{
    const base='./scene-grey/winter-assets/';
    const [gltf,dry,alpha,rough,normal]=await Promise.all([
      new T.GLTFLoader().loadAsync(`${base}grass-medium-02/grass_medium_02_1k.gltf`),
      imageTexture(`${base}grass-medium-02/textures/dry.jpg`,true,false),
      imageTexture(`${base}grass-medium-02/textures/alpha.png`,false,false),
      imageTexture(`${base}snow-02/rough-512.webp`),
      imageTexture(`${base}snow-02/normal-512.webp`)
    ]);
    if(disposed){for(const t of [dry,alpha,rough,normal])t.dispose();return;}
    setting.owned.push(dry,alpha,rough,normal);
    // A textured, irregularly masked geometry beneath the cabinet provides
    // genuine PBR snow rather than the rejected solid foreground sticker.
    const mask=makeSnowMask();setting.owned.push(mask);
    const old=setting.ground.material;
    setting.materials=setting.materials.filter(([material])=>material!==old);old.dispose();
    const snow=new T.MeshStandardMaterial({color:0xfdfdf9,roughnessMap:rough,normalMap:normal,alphaMap:mask,
      transparent:true,depthWrite:false,side:T.DoubleSide,roughness:1});
    setting.ground.material=snow;setting.materials.push([snow,.82]);setting.ground.visible=true;
    // The original grass diffuse and its separately supplied alpha are
    // installed on independent copied scenery materials, never product data.
    const grassMaterials=[];
    gltf.scene.traverse(part=>{
      if(!part.isMesh)return;
      const original=Array.isArray(part.material)?part.material[0]:part.material;
      const material=original.clone();material.map=dry;material.alphaMap=alpha;
      material.color.set(0xf4efe5);material.transparent=true;material.alphaTest=.06;
      material.depthWrite=false;material.side=T.DoubleSide;material.needsUpdate=true;
      part.material=material;part.castShadow=false;part.receiveShadow=false;
      grassMaterials.push(material);setting.materials.push([material,1]);
    });
    const placements=options.mobile?
      [['grass_medium_02_e',-.73,.34,.53,0],['grass_medium_02_d',1.30,.32,.46,.6]]:
      [['grass_medium_02_e',-.76,.36,.58,0],['grass_medium_02_c',-1.35,.22,.43,.4],
       ['grass_medium_02_d',1.30,.35,.53,.6],['grass_medium_02_b',1.74,.22,.36,-.5]];
    gltf.scene.updateMatrixWorld(true);
    for(const [name,x,z,height,rotation] of placements){
      const source=gltf.scene.getObjectByName(name);if(!source)continue;
      const copy=source.clone(true);copy.position.set(0,0,0);copy.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(copy),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      if(size.y<=0)continue;
      copy.position.set(-center.x,-bounds.min.y,-center.z);
      const group=new T.Group(),scale=height/size.y;group.add(copy);group.scale.setScalar(scale);
      group.rotation.y=rotation;group.position.set(x,-.055,z);setting.root.add(group);
    }
    setting.root.updateMatrixWorld(true);options.onChange?.();
  };
  return {
    update(state,time,motionAllowed){
      // Interpolate against the camera's own station blend in both directions.
      // This avoids a visible opacity jump at the board/interior boundary.
      const from=board.has(state.from)?1:0,to=board.has(state.to)?1:0;
      const boardAlpha=from+(to-from)*state.blend;
      const closedAlpha=1-smooth((state.openness-.03)/.55);
      const alpha=Math.max(closedAlpha,boardAlpha);
      setting.root.visible=provisionalVisualsEnabled&&alpha>.005;
      if(credit)credit.hidden=!setting.root.visible;
      for(const [material,base] of setting.materials)material.opacity=alpha*base;
      if(treeMaterial)treeMaterial.opacity=alpha*(motionAllowed?smooth((time-treesLoadedAt)/1100):1);
      snowfall.material.uniforms.strength.value=alpha;
      lights.material.uniforms.strength.value=alpha;
      if(snowRidgeMaterial)snowRidgeMaterial.uniforms.strength.value=alpha;
      if(motionAllowed){snowfall.material.uniforms.clock.value=time/1000;lights.material.uniforms.clock.value=time/1000;}
      const changed=shown!==setting.root.visible;shown=setting.root.visible;
      return {visible:setting.root.visible,changed};
    },
    async loadWinterTrees(){
      if(!provisionalVisualsEnabled)return false;
      try{
        // Two separately positioned transparent botanical cutouts create
        // depth/parallax in the existing perspective camera. They are AI-made
        // scenery, not WUNDERWERKstatt product imagery or model geometry.
        const source=new Image();source.src='./scene-grey/winter-assets/fir-snow-cutout-v1.webp';
        // Dispatch both compact scenery resources together. Loading the snow
        // only after the tree decoded unnecessarily delayed the complete view.
        const snowPromise=imageTexture('./scene-grey/winter-assets/snowdrift-reference-v3.webp',true)
          .catch(error=>{console.warn('Schneeboden konnte nicht geladen werden:',error.message);return null;});
        await source.decode();
        if(disposed)return false;
        treeTexture=new T.CanvasTexture(source);treeTexture.colorSpace=T.SRGBColorSpace;
        treeGeometry=new T.PlaneGeometry(1,1);
        treeMaterial=new T.MeshBasicMaterial({map:treeTexture,transparent:true,depthWrite:false,side:T.DoubleSide});
        const sites=options.mobile?[[-.81,.03,.99],[1.37,-.09,.76]]:
          [[-1.02,.04,1.18],[1.66,-.12,.88]];
        for(let i=0;i<sites.length;i++){
          const [x,z,height]=sites[i],tree=new T.Mesh(treeGeometry,treeMaterial);
          const width=height*source.width/source.height;
          tree.scale.set((i?-1:1)*width,height,1);tree.position.set(x,height*.5-.065,z);
          tree.rotation.y=i?-.055:.045;tree.frustumCulled=false;setting.root.add(tree);
        }
        treesLoadedAt=performance.now();
        setting.root.updateMatrixWorld(true);options.onChange?.();
        // A separately generated, transparent snowbank is a bounded scenery
        // object, not a page background or a replacement for the shop models.
        // It is placed behind the existing cabinet and the separate tree
        // elements, while the existing camera creates the depth movement.
        // The generated alpha is additionally feathered on all four edges.
        snowPromise
          .then(snowTexture=>{
            if(!snowTexture)return;
            if(disposed){snowTexture.dispose();return;}
            const snowGeometry=new T.PlaneGeometry(3.65,.76);
            const snowMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
              uniforms:{map:{value:snowTexture},strength:{value:0}},
              vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
              fragmentShader:`uniform sampler2D map;uniform float strength;varying vec2 vUv;
                void main(){vec4 s=texture2D(map,vUv);float x=smoothstep(.01,.12,vUv.x)*smoothstep(.01,.12,1.0-vUv.x);
                float y=smoothstep(.01,.14,vUv.y)*smoothstep(.01,.14,1.0-vUv.y);
                vec3 tint=mix(s.rgb,vec3(1.0,.985,.96),.20);gl_FragColor=vec4(tint,s.a*x*y*strength);
                #include <colorspace_fragment>
              }`});
            const snowbank=new T.Mesh(snowGeometry,snowMaterial);snowbank.position.set(.30,-.20,-.35);
            snowbank.frustumCulled=false;snowbank.renderOrder=-1;setting.root.add(snowbank);
            snowRidgeMaterial=snowMaterial;
            setting.owned.push(snowGeometry,snowTexture);setting.materials.push([snowMaterial,1]);
            setting.root.updateMatrixWorld(true);options.onChange?.();
          }).catch(error=>console.warn('Schneeboden konnte nicht geladen werden:',error.message));
        // Background scenery is optional and comes after the cabinet and
        // transparent trees, so no additional asset blocks initial display.
        const idle=window.requestIdleCallback || (fn=>setTimeout(fn,100));
        idle(()=>loadNaturalScenery().catch(error=>console.warn('Winterkulisse:',error.message)),{timeout:2500});
        return true;
      }catch(error){console.warn('Winterbaum konnte nicht geladen werden:',error.message);return false;}
    },
    useConifers(model){
      if(!provisionalVisualsEnabled||!new URLSearchParams(location.search).has('winter-conifer-study'))return false;
      const source=model.getObjectByName('Content_Item_unten-rechts-01');if(!source)return false;
      model.updateMatrixWorld(true);
      const prototype=new T.Group(),copies=[];
      source.traverse(part=>{
        if(!part.isMesh)return;
        const material=Array.isArray(part.material)?part.material[0]:part.material;
        const name=material?.name||'';
        if(!name.includes('Nadeln mit lokaler Tonlage')&&!name.includes('Zweigrinde'))return;
        const copy=part.clone();copy.material=material.clone();copy.material.transparent=true;copy.material.depthWrite=false;
        part.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale);
        copy.visible=true;copy.castShadow=false;copy.receiveShadow=false;prototype.add(copy);
        setting.materials.push([copy.material,1]);copies.push(copy);
      });
      if(!copies.length)return false;
      prototype.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(prototype),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
      if(!size.y)return false;
      // Geometries are shared; only placement and opacity materials are copied.
      const positions=options.mobile?[[-.70,-.36,.69],[1.38,-.38,.58]]:
        [[-.70,-.36,.69],[-1.00,-.64,.43],[1.38,-.38,.58]];
      for(const [x,z,height] of positions){
        const instance=prototype.clone(true),scale=height/size.y;
        instance.scale.setScalar(scale);instance.position.set(x-center.x*scale,-bounds.min.y*scale,z-center.z*scale);
        setting.root.add(instance);
      }
      for(const mesh of setting.placeholder)setting.root.remove(mesh);
      setting.root.updateMatrixWorld(true);return true;
    },
    follow(model){setting.root.position.copy(model.position);setting.root.scale.copy(model.scale);setting.root.updateMatrixWorld(true);},
    dispose(){disposed=true;credit?.remove();scene.remove(setting.root);snowfall.geometry.dispose();snowfall.material.dispose();lights.geometry.dispose();lights.material.dispose();treeTexture?.dispose();treeGeometry?.dispose();treeMaterial?.dispose();for(const item of setting.owned)item.dispose();for(const [material] of setting.materials)material.dispose();}
  };
}
