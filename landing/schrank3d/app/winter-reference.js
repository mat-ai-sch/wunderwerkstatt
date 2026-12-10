import * as T from '../vendor/scene-engine.js?v=kranzwechsel-20261122';
import { boardStops } from './journey.js?v=smartphone-scroll-20261122';

const landscapeUrl = './scene-grey/winter-assets/reference-nature.webp';
const reference = {
  width: 1451, height: 1084, footX: 718, footY: 929,
  pixelsPerMetre: 413, lensDistance: 4.06, eyeHeight: .86,
  frontFootZ: .315, rearSceneryZ: -.72, snowHeight: .0025
};

// The photograph determines the composition. Unproject each image row onto
// a vertical planting plane or the horizontal snow surface, whichever is hit
// first. The camera can now travel across the stage without detaching the
// image of the snow from the real feet. Coordinates are local to the cabinet.
function referencePosition(px, py) {
  const r = reference;
  const focal = r.pixelsPerMetre * r.lensDistance;
  const eyeZ = r.frontFootZ + r.lensDistance;
  const horizon = r.footY - (r.eyeHeight - r.snowHeight) * r.pixelsPerMetre;
  const downward = (py - horizon) / focal;
  const plantingDepth = eyeZ - r.rearSceneryZ;
  const depth = downward > 0
    ? Math.min(plantingDepth, (r.eyeHeight - r.snowHeight) / downward)
    : plantingDepth;
  return [(px - r.footX) * depth / focal, r.eyeHeight - downward * depth, eyeZ - depth];
}

function landscapeGeometry() {
  // Include the horizon-to-ground crease as an explicit row. Interpolation
  // inside either planar section then preserves the reference all the way
  // through the fold, even on a coarse mesh.
  const r = reference;
  const focal = r.pixelsPerMetre * r.lensDistance;
  const plantingDepth = r.frontFootZ + r.lensDistance - r.rearSceneryZ;
  const horizon = r.footY - (r.eyeHeight - r.snowHeight) * r.pixelsPerMetre;
  const foldY = horizon + focal * (r.eyeHeight - r.snowHeight) / plantingDepth;
  const rows = [0, foldY];
  for (let step = 1; step <= 20; step++) rows.push(foldY + (r.height - foldY) * step / 20);
  const geometry = new T.PlaneGeometry(1, 1, 1, rows.length - 1);
  rows.forEach((py, row) => {
    [0, r.width].forEach((px, side) => {
      const vertex = row * 2 + side;
      geometry.attributes.position.setXYZ(vertex, ...referencePosition(px, py));
      geometry.attributes.uv.setXY(vertex, side, 1 - py / r.height);
    });
  });
  geometry.computeBoundingSphere();
  return geometry;
}

function sceneryMaterial(texture) {
  return new T.ShaderMaterial({
    uniforms: {art: {value: texture}, strength: {value: 1}, clock: {value: 0}},
    side: T.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 local;
      void main() {
        local = position;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D art;
      uniform float strength;
      uniform float clock;
      varying vec2 vUv;
      varying vec3 local;
      // Signed-distance profile of a rounded footprint with a soft penumbra.
      float shade(vec2 p, vec2 centre, vec2 extent, float blur) {
        vec2 q = max(abs(p - centre) - extent, vec2(0.));
        return exp(-dot(q, q) / (blur * blur));
      }
      float warmLight(vec2 pixel, vec2 source, float phase) {
        vec2 offset = pixel - source;
        float profile = max(0., 1. - dot(offset,offset) / 196.);
        return profile * profile * (.48 + .48 * sin(clock * .94 + phase));
      }
      void main() {
        vec4 sampleColor = texture2D(art, vUv);
        if (sampleColor.a * strength < .002) discard;
        vec2 p = local.xz;
        // The bottom rail also shelters the snow between the discrete feet.
        // Carry that occlusion up to the front edge and feather it out into
        // the snow in front, where it is visible from the level shop camera.
        float soft = .57 * shade(p, vec2(.018,.015), vec2(.373,.258), .121);
        float rail = .71 * shade(p, vec2(.005,.244), vec2(.366,.085), .041);
        // Minima for the four black foot caps were read directly from the
        // cabinet GLB. The seasonal plinth is .387 x .048 m centred at x=1.003.
        vec2 nearestFoot = vec2(.399 * sign(p.x), p.y > 0. ? .280 : -.255);
        float feet = .77 * shade(p, nearestFoot, vec2(.021, .037), .030);
        float plinth = .70 * shade(p, vec2(1.003,.2928), vec2(.1935,.024), .033);
        float boardShadow = .30 * shade(p, vec2(1.052,.239), vec2(.169,.046), .087);
        float onGround = 1. - smoothstep(.004, .025, local.y);
        float shadow = 1. - (1.-soft)*(1.-rail)*(1.-feet)*(1.-plinth)*(1.-boardShadow);
        sampleColor.rgb *= mix(vec3(1.), vec3(.20,.19,.18), onGround * shadow);
        // Register the glimmer to existing highlights in the image, so the
        // lights follow the bushes as the perspective changes.
        if (vUv.y > .32 && vUv.y < .45) {
          vec2 pixel = vec2(vUv.x, 1.-vUv.y) * vec2(1451.,1084.);
          float glow = warmLight(pixel,vec2(204.,655.),.8)
                     + warmLight(pixel,vec2(526.,637.),3.1)
                     + warmLight(pixel,vec2(992.,708.),4.7);
          sampleColor.rgb += glow * vec3(.19,.105,.035);
        }
        gl_FragColor = vec4(sampleColor.rgb, sampleColor.a * strength);
        #include <colorspace_fragment>
      }`
  });
}

// A single draw call supplies the moving flakes. Each is bounded to the
// planted area; camera projection produces different speeds at each depth.
function flakes(mobile) {
  const count = mobile ? 19 : 30;
  let seed = 37591;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const geometry = new T.PlaneGeometry(1, 1, 2 * count - 1, 1), indices = [];
  const {position, normal, uv} = geometry.attributes;
  for (let i = 0; i < count; i++) {
    const x = i % 2 ? 1.16 + random() * .46 : -.53 - random() * .69;
    const y = random() * 1.31, z = -.50 + random() * .64;
    const radius = .0035 + random() * .0048;
    const phase = random() * 6.283, speed = .027 + random() * .051;
    const a = 2 * i, b = a + 1, c = 2 * count + a, d = c + 1;
    for (const [idx, u, v] of [[a,0,1],[b,1,1],[c,0,0],[d,1,0]]) {
      position.setXYZ(idx,x + (2*u-1)*radius,y + (2*v-1)*radius,z);
      uv.setXY(idx,u,v);
      normal.setXYZ(idx,phase,y,speed);
    }
    indices.push(a,c,b,b,c,d);
  }
  geometry.setIndex(indices);
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    uniforms:{clock:{value:0},strength:{value:0}},
    vertexShader:`
      uniform float clock;
      varying vec2 vUv; varying float fade;
      void main() {
        vUv = uv;
        float height = mod(normal.y-clock*normal.z,1.31);
        vec3 p = position + vec3(.025*sin(clock*.52+normal.x),height-normal.y,0.);
        fade = smoothstep(.02,.12,height)*(1.-smoothstep(1.18,1.31,height));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float strength;
      varying vec2 vUv; varying float fade;
      void main() {
        float alpha = 1.-smoothstep(.025,.5,length(vUv-.5));
        gl_FragColor=vec4(vec3(.96,.97,1.),.78*alpha*fade*strength);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createWinterLandscape(scene, {mobile, renderer, onChange}) {
  if (!new URLSearchParams(location.search).has('winter-study')) return null;
  const root = new T.Group();
  root.name = 'Wintergarten · Natur und Schneeboden';
  const snow = flakes(mobile);
  root.add(snow);
  scene.add(root);
  let disposed = false, terrain = null, loadTask = null, alpha = 1;

  function load() {
    if (loadTask) return loadTask;
    loadTask = (async () => {
      const image = document.querySelector('#startup-winter-art .reference-nature') || new Image();
      if (!image.getAttribute('src')) image.src = landscapeUrl;
      await image.decode();
      if (disposed) return false;
      const texture = new T.CanvasTexture(image);
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      terrain = new T.Mesh(landscapeGeometry(), sceneryMaterial(texture));
      terrain.material.uniforms.strength.value = alpha;
      terrain.renderOrder = -12;
      terrain.name = 'Referenzkulisse · verschneiter Boden in 3D';
      root.add(terrain);
      root.updateMatrixWorld(true);
      onChange();
      return true;
    })().catch(error => { console.warn('Winterkulisse konnte nicht geladen werden.', error.message); return false; });
    return loadTask;
  }
  return {
    load,
    framePortraitExterior(pose, {aspect, halfFov, strength, anchor, pixelsPerViewportHeight}) {
      // Keep the photograph's eye height and lens-to-subject distance.
      // Moving a level camera backwards until the trees fit would flatten
      // the foreground snow into a line. Frame by changing the sensor crop
      // and its vertical offset instead, as in an architectural shift lens.
      const r = reference, scale = root.scale.x;
      const centreX = root.position.x, centreY = root.position.y + r.eyeHeight * scale;
      const distance = root.position.z + (r.frontFootZ + r.lensDistance) * scale;
      const zoom = 2 * halfFov * r.lensDistance * r.pixelsPerMetre * pixelsPerViewportHeight;
      const horizon = r.footY - (r.eyeHeight - r.snowHeight) * r.pixelsPerMetre;
      pose.zoom = 1 + (zoom-1)*strength;
      pose.shiftY = ((.5-anchor) + (548-horizon)*pixelsPerViewportHeight)*strength;
      pose.shiftX = ((726-r.footX)*pixelsPerViewportHeight/aspect)*strength;
      pose.camera.x += (centreX-pose.camera.x)*strength;
      pose.camera.y += (centreY-pose.camera.y)*strength;
      pose.camera.z += (distance-pose.camera.z)*strength;
      pose.target.x += (centreX-pose.target.x)*strength;
      pose.target.y += (centreY-pose.target.y)*strength;
      pose.lensShift *= 1-strength;
    },
    update(state, time, motion) {
      const from = Number(boardStops.includes(state.from)), to = Number(boardStops.includes(state.to));
      const opening = Math.max(0, Math.min(1, (state.openness-.03)/.55));
      alpha = Math.max(1 - opening*opening*(3-2*opening), from + (to-from)*state.blend);
      const visible = alpha > .003, changed = visible !== root.visible;
      root.visible = visible;
      if (terrain) {
        terrain.material.uniforms.strength.value = alpha;
        if (motion) terrain.material.uniforms.clock.value = time/1000;
      }
      snow.material.uniforms.strength.value = motion ? alpha : 0;
      if (motion) snow.material.uniforms.clock.value = time/1000;
      return {visible, changed};
    },
    follow(model) {
      root.position.copy(model.position);
      root.quaternion.copy(model.quaternion);
      root.scale.copy(model.scale);
      root.updateMatrixWorld(true);
    },
    dispose() {
      disposed = true;
      scene.remove(root);
      snow.geometry.dispose();
      snow.material.dispose();
      if (!terrain) return;
      terrain.material.uniforms.art.value.dispose();
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
