// This CubeUV map was baked with the original r180 renderer, studio.hdr,
// 1.2 × 2.2 softbox, 0.04 blur and 256-pixel cube faces. The packed file
// preserves the complete RGBA16F render target, including all roughness levels.
export async function loadStudioEnvironment(T, renderer) {
  try {
    const data = await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./studio-environment-worker.js', import.meta.url));
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (data instanceof ArrayBuffer) resolve(data);
        else reject(new Error(data));
      };
      worker.onerror = event => {
        worker.terminate();
        reject(new Error(event.message));
      };
      worker.postMessage(new URL('../scene-measured/studio-pmrem-256.bin.gz', import.meta.url).href);
    });
    const texture = new T.DataTexture(new Uint16Array(data), 768, 1024, T.RGBAFormat, T.HalfFloatType);
    texture.mapping = T.CubeUVReflectionMapping;
    texture.magFilter = texture.minFilter = T.LinearFilter;
    texture.colorSpace = T.LinearSRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  } catch {
    // Older browsers without worker gzip support use the original lighting setup.
    const source = await new T.HDRLoader().loadAsync('./scene-measured/studio.hdr');
    source.mapping = T.EquirectangularReflectionMapping;
    const generator = new T.PMREMGenerator(renderer);
    const studio = new T.Scene();
    studio.background = source;
    const panel = new T.Mesh(new T.PlaneGeometry(1.2, 2.2),
      new T.MeshBasicMaterial({ color: new T.Color(2, 2, 2), side: T.DoubleSide }));
    panel.position.set(-.1, .65, 3);
    studio.add(panel);
    try {
      return generator.fromScene(studio, .04, .1, 20).texture;
    } finally {
      panel.geometry.dispose();
      panel.material.dispose();
      source.dispose();
      generator.dispose();
    }
  }
}
