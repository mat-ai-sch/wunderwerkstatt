import * as T from '../vendor/scene-engine.js?v=kranzwechsel-20261122';

export class WreathBlend {
  constructor(renderer) {
    this.renderer = renderer;
    this.frames = [];
    this.scene = new T.Scene();
    this.screen = new T.PlaneGeometry(2, 2);
    this.material = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: {first: {value: null}, second: {value: null}, progress: {value: 0}},
      vertexShader: `
        varying vec2 texCoord;
        void main() {
          texCoord = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D first;
        uniform sampler2D second;
        uniform float progress;
        varying vec2 texCoord;
        void main() {
          vec4 rgba = mix(texture2D(first, texCoord), texture2D(second, texCoord), progress);
          gl_FragColor = vec4(rgba.rgb / max(rgba.a, 0.0001), rgba.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <premultiplied_alpha_fragment>
        }
      `,
    });
    const quad = new T.Mesh(this.screen, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  ensureFrameSize() {
    const {width, height} = this.renderer.domElement;
    if (this.frames[0]?.width === width && this.frames[0]?.height === height) return;
    for (const frame of this.frames) frame.dispose();
    this.invalidate();
    const gl = this.renderer.getContext();
    const hdr = this.renderer.extensions.has('EXT_color_buffer_float');
    const format = hdr ? gl.RGBA16F : gl.RGBA8;
    const sampleCounts = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
    const samples = width * height < 1_250_000
      ? Math.max(0, ...Array.from(sampleCounts ?? []).filter(count => count <= 4)) : 0;
    const options = hdr ? {type: T.HalfFloatType, samples} : {samples};
    this.frames = [new T.WebGLRenderTarget(width, height, options), new T.WebGLRenderTarget(width, height, options)];
    this.material.uniforms.first.value = this.frames[0].texture;
    this.material.uniforms.second.value = this.frames[1].texture;
  }

  invalidate() {
    this.cachedPose = null;
  }

  render(scene, camera, variants, progress, cameraPose) {
    // Blend two opaque, lit views. Neither wreath becomes a ghost in the other,
    // and the corresponding shadows crossfade along with the leaves and ring.
    this.ensureFrameSize();
    if (this.cachedPose !== cameraPose) {
      try {
        this.frames.forEach((frame, index) => {
          variants[0].visible = index === 0;
          variants[1].visible = index === 1;
          this.renderer.shadowMap.needsUpdate = true;
          this.renderer.setRenderTarget(frame);
          this.renderer.render(scene, camera);
        });
        this.cachedPose = cameraPose;
      } finally {
        this.renderer.setRenderTarget(null);
      }
    }
    variants[0].visible = progress < .5;
    variants[1].visible = progress >= .5;
    this.material.uniforms.progress.value = progress;
    this.renderer.render(this.scene, camera);
  }

  dispose() {
    for (const frame of this.frames) frame.dispose();
    this.material.dispose();
    this.screen.dispose();
  }
}
