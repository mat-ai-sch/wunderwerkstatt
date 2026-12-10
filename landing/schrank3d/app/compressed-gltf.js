import { transport } from './scene-transport.js';

let decoderReady;
function geometryDecoder() {
  decoderReady ??= import('../vendor/meshopt-decoder.js').then(async ({ MeshoptDecoder }) => {
    if (!MeshoptDecoder.supported) throw new Error('Mesh decoder unavailable');
    await MeshoptDecoder.ready;
    if (typeof Worker === 'function') MeshoptDecoder.useWorkers(navigator.hardwareConcurrency > 2 ? 2 : 1);
    return MeshoptDecoder;
  });
  return decoderReady;
}

// Inflate from the response stream. Some hosts apply HTTP Content-Encoding
// to the stored gzip file and fetch then returns an already expanded GLB.
async function fetchGlb(address, expected) {
  const response = await fetch(address);
  if (!response.ok || !response.body) throw new Error('Model unavailable');
  const [signature, body] = response.body.tee();
  const reader = signature.getReader();
  const magic = [];
  while (magic.length < 2) {
    const {value, done} = await reader.read();
    if (done) break;
    magic.push(...value.subarray(0, 2 - magic.length));
  }
  void reader.cancel();
  let stream = body;
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    stream = body.pipeThrough(new DecompressionStream('gzip'));
  } else if (magic[0] !== 0x67 || magic[1] !== 0x6c) {
    void body.cancel();
    throw new Error('Invalid model signature');
  }
  const bytes = await new Response(stream).arrayBuffer();
  if (bytes.byteLength !== expected) throw new Error('Incomplete model');
  return bytes;
}

async function loadOriginal(loader, url, expectedBytes) {
  const address = new URL(url, document.baseURI);
  if (!address.pathname.endsWith('/scene-grey/contents.glb')) return loader.loadAsync(url);
  const responses = await Promise.all([1, 2].map(part => fetch(address.pathname + '.part' + part)));
  if (responses.some(response => !response.ok)) throw new Error('Model parts unavailable');
  const chunks = await Promise.all(responses.map(response => response.arrayBuffer()));
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(new Uint8Array(chunk), offset); offset += chunk.byteLength; }
  if (bytes.byteLength !== expectedBytes) throw new Error('Incomplete model');
  return loader.parseAsync(bytes.buffer, new URL('.', address).href);
}

export async function loadCompressedGltf(loader, url, expectedBytes) {
  if (typeof DecompressionStream === 'undefined') return loadOriginal(loader, url, expectedBytes);
  const address = new URL(url, document.baseURI);
  const base = new URL('.', address).href;
  const sceneRoot = new URL('../scene-grey/', import.meta.url);
  const variant = transport[address.href.slice(sceneRoot.href.length).split('?')[0]];
  if (address.href.startsWith(sceneRoot.href) && variant?.original === expectedBytes) {
    try {
      const [bytes, decoder] = await Promise.all([
        fetchGlb(new URL('transport/' + variant.file, sceneRoot), variant.packed),
        geometryDecoder(),
      ]);
      loader.setMeshoptDecoder(decoder);
      return await loader.parseAsync(bytes, base);
    } catch { /* Older browsers or unavailable delivery copy: use the original export. */ }
  }
  try {
    address.pathname += '.gz';
    return await loader.parseAsync(await fetchGlb(address, expectedBytes), base);
  } catch {
    return loadOriginal(loader, url, expectedBytes);
  }
}
