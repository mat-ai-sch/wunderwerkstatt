// Upload original geometry and compile the final lit programs *before* a
// camera stop exposes them. Each slice gives input/paint a turn.
const yieldToPage = () => window.scheduler?.yield ? window.scheduler.yield() :
  new Promise(resolve => setTimeout(resolve, 0));

export async function prepareSceneAssets(T, renderer, camera, scene, root) {
  const geometries = new Set(), textures = new Set(), materials = new Set(), representatives = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture) textures.add(value);
      }
      const proxy = new T.Mesh(mesh.geometry, material);
      proxy.receiveShadow = true;
      representatives.push(proxy);
    }
  });

  if (scene.environment) textures.add(scene.environment);
  for (const texture of textures) {
    renderer.initTexture(texture);
    await yieldToPage();
  }
  const compilation = [];
  const group = new T.Group();
  for (let i = 0; i < representatives.length; i += 12) {
    group.clear();
    group.add(...representatives.slice(i, i + 12));
    compilation.push(renderer.compileAsync(group, camera, scene));
    await yieldToPage();
  }

  // Drawing one triangle per original geometry allocates its vertex/index
  // buffers without rasterising the full product offscreen or changing its
  // placement. Restore draw ranges and render target synchronously.
  const scratch = new T.Scene();
  scratch.matrixWorldAutoUpdate = false;
  const proxyMaterial = new T.MeshBasicMaterial();
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const geometryList = [...geometries];
  try {
    for (let i = 0; i < geometryList.length; i += 10) {
      const ranges = [];
      const previous = renderer.getRenderTarget();
      const dirtyShadow = renderer.shadowMap.needsUpdate;
      try {
        for (const geometry of geometryList.slice(i, i + 10)) {
          ranges.push([geometry, geometry.drawRange.start, geometry.drawRange.count]);
          geometry.setDrawRange(0, 3);
          const mesh = new T.Mesh(geometry, proxyMaterial);
          mesh.frustumCulled = false;
          scratch.add(mesh);
        }
        renderer.setRenderTarget(target);
        renderer.render(scratch, camera);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.needsUpdate = dirtyShadow;
        scratch.clear();
        for (const [geometry, start, count] of ranges) geometry.setDrawRange(start, count);
      }
      await yieldToPage();
    }
    await Promise.all(compilation);
  } finally {
    target.dispose();
    proxyMaterial.dispose();
  }
}
