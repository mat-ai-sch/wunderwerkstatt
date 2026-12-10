self.onmessage = async ({ data: url }) => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Studio texture unavailable');
    let planes = new Uint8Array(await response.arrayBuffer());
    if (planes[0] === 0x1f && planes[1] === 0x8b) {
      const decoded = new Blob([planes]).stream().pipeThrough(new DecompressionStream('gzip'));
      planes = new Uint8Array(await new Response(decoded).arrayBuffer());
    }
    const texels = 768 * 1024;
    if (planes.length !== texels * 8) throw new Error('Incomplete studio texture');
    const rgba = new Uint8Array(planes.length);
    for (let lane = 0; lane < 8; lane++) {
      let previous = 0;
      const offset = lane * texels;
      for (let i = 0; i < texels; i++) {
        previous = (previous + planes[offset + i]) & 255;
        rgba[i * 8 + lane] = previous;
      }
    }
    self.postMessage(rgba.buffer, [rgba.buffer]);
  } catch (error) {
    self.postMessage(error.message);
  }
};
