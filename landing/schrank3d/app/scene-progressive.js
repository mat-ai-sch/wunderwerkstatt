import * as T from '../vendor/scene-engine.js?v=kranzwechsel-20261122';
import { boardStops, mix, route } from './journey.js?v=smartphone-scroll-20261122';
import { prepareSceneAssets } from './scene-warmup.js';
import { loadStudioEnvironment } from './studio-environment.js';
import { sampledPose } from './cabinet-motion.js';
import { catalog, sheets, routeItems } from './catalog.js?v=praesentationsbrett-20261122';
import { WreathBlend } from './wreath-blend.js?v=smartphone-scroll-20261122';
import { loadCompressedGltf } from './compressed-gltf.js?v=sonntag-20261126';
import { scheduleArrangementUpgrades } from './arrangement-details.js?v=farbkorrektur-20261123';
import { calibrateWreathColors, alignWreathSupports } from './wreath-color-calibration.js?v=20261123-halter';
import { applyRefinedContents } from './component-overrides-late.js?v=20261123';
import { removeUnwantedBuds } from './remove-unwanted-buds.js?v=20261123';
import { applyRearZincPots } from './rear-pots.js?v=20261123';
import { projectLandlichtPhoto } from './landlicht-photo-projection.js?v=20261123';
import { createWreathBoardController } from './wreath-board-controller.js?v=20261123';
import { createWinterLandscape } from './winter-reference.js?v=20261127-ground';

const $ = s => document.querySelector(s);
const radians = degrees => degrees * Math.PI / 180;
const closedCameraOffset = Math.tan(radians(4));
const overviewCameraOffset = Math.tan(radians(9));
const detailShots = {
  'tree-small': {placements: ['oben-links-01', 'oben-links-02', 'oben-links-03'], side: .12, rise: .10, minView: .43, framing: 1.64},
  'tree-large': {placements: ['oben-links-04', 'oben-links-05'], side: -.50, rise: .22, minView: .47},
  'tischglanz-klein': {placements: ['oben-links-07'], side: .12, rise: .10, minView: .46},
  'tischglanz-gross': {placements: ['oben-links-08'], side: .29, rise: .24, minView: .44},
  winterzauber: {side: -.68, rise: .22, minView: .5865, framing: 1.30, centerShift: -.08, includeDepth: true},
  ballerina: {side: -.10, rise: .10, minView: .665},
  candle: {placements: ['unten-links-01', 'unten-links-02'], side: .12, rise: .10, minView: .486, framing: 1.30},
  'landlicht-gross': {placements: ['unten-links-03', 'unten-links-04'], side: -.33, rise: .52, minView: .563, framing: 1.32},
  advent: {placements: ['unten-links-08', 'unten-links-07'], side: -.17, rise: .47, minView: .474, framing: 1.43},
  vase: {placements: ['unten-links-05', 'unten-links-06'], side: .14, rise: .29, minView: .504, framing: 1.52},
  'oh-tannenbaum': {placements: ['unten-links-10', 'unten-links-09'], side: -.20, rise: .55, minView: .403},
  houses: {placements: ['unten-rechts-03', 'unten-rechts-04'], side: -.06, rise: .54, minView: .640, framing: 1.21},
  heart: {side: .03, rise: .015, minView: .36, framing: 1.13},
  keychain: {side: .03, rise: .015, minView: .36, framing: 1.13},
  sign: {side: -.03, rise: .015, minView: .36, framing: 1.13},
  waldgefluester: {side: .26, rise: .08, minView: .47, framing: 1.46, includeDepth: true},
  adventsliebe: {side: .21, rise: .05, minView: .46, framing: 1.44, includeDepth: true},
  waldruhe: {side: .17, rise: .12, minView: .46, framing: 1.44, includeDepth: true}
};
const frontAdventShot = {
  placements: ['unten-rechts-01', 'unten-rechts-02'], side: .02, rise: .31, minView: .604, framing: 1.21
};
const wreathStations = new Set(['wreath', 'hello-landglueck']);
const sharedWreathShot = {side: .06, rise: .07, minView: .64};
const wreathFallbackImages = [
  './scene-grey/wreath-bluetenkreis.png?v=blueten-landglueck-20261122',
  './scene-grey/wreath-landglueck.png?v=blueten-landglueck-20261122'
];
const sheetIds = {'infoblatt-links':'info-kontakt', 'infoblatt-rechts':'info-willkommen'};
const stillSheetAnchors = {'info-kontakt': [.249, .377], 'info-willkommen': [.691, .377]};

function boxCorners(box) {
  return [box.min.x,box.max.x].flatMap(x => [box.min.y,box.max.y].flatMap(y =>
    [box.min.z,box.max.z].map(z => new T.Vector3(x,y,z))));
}

export class CabinetScene {
  constructor(products, choose, requestFrame) {
    this.products = products; this.choose = choose;
    this.requestFrame = requestFrame;
    this.host = $('#canvas'); this.width = 1; this.height = 1;
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(33, 1, .025, 40);
    this.model = null; this.fallback = false; this.stops = new Map(); this.detailStops = new Map(); this.buttons = new Map();
    this.catalogById = new Map([...catalog, ...sheets].map(product => [product.id, product]));
    this.contentTargets = [];
    this.contentPlacements = new Map();
    this.activeDetail = null; this.fullReady = false; this.environmentSettled = false; this.interior = [];
    this.stageOffset = new T.Vector3();
    this.stageScale = 1;
    this.ray = new T.Raycaster(); this.mouse = new T.Vector2(); this.renderKey = '';
    for (const id of route) {
      const targetId = routeItems[id] || id;
      const product = this.catalogById.get(targetId) || products.find(entry => entry.id === targetId);
      const name = product?.name || (id === 'feedback' ? 'Feedback geben' : 'Artikel ansehen');
      const button = document.createElement('button'); button.className = 'target target--focus'; button.hidden = true;
      button.dataset.product = id; button.setAttribute('aria-label', `${name} ansehen`);
      const dot = document.createElement('b'); dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = name; button.append(dot, label);
      button.addEventListener('click', () => choose(targetId)); $('#targets').append(button); this.buttons.set(id, button);
    }
    for (const product of this.catalogById.values()) {
      for (const placement of [product, ...(product.additionalPlacements || [])]) {
        this.contentTargets.push({product, placement, anchor:null});
      }
    }
    new ResizeObserver(() => this.resize()).observe(this.host);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.renderer) this.invalidate(); });
  }
  async load() {
    try {
      if (new URLSearchParams(location.search).has('fallback')) throw new Error('Bildansicht gewählt');
      const coarsePointer = matchMedia('(pointer: coarse)').matches;
      this.renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      this.renderer.outputColorSpace = T.SRGBColorSpace; this.renderer.toneMapping = T.LinearToneMapping;
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.host.append(this.renderer.domElement); this.renderer.domElement.setAttribute('aria-hidden','true');
      this.renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.useFallback(); });
      this.scene.add(new T.HemisphereLight(0xffffff, 0x8a8d88, .6));
      const key = new T.DirectionalLight(0xffffff, 1.15); key.position.set(-3,5,4); key.target.position.set(0,1,0);
      key.castShadow = true;
      const shadowSize = coarsePointer ? 1024 : 2048;
      key.shadow.mapSize.set(shadowSize, shadowSize);
      Object.assign(key.shadow.camera, {left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:.1,far:15});
      key.shadow.bias = -.00003; key.shadow.normalBias = .003;
      this.scene.add(key, key.target);
      const fill = new T.DirectionalLight(0xffffff,.35); fill.position.set(3,2,5); this.scene.add(fill);
      // Keep the original cabinet scene on a quiet, non-seasonal stage.
      this.winter = null;
      this.winterAssetsSettled = true;
      // Give the much smaller original exterior the network first. On slow
      // connections the 16 MB interior otherwise competes with the cabinet,
      // board and first-view assets before any interactive frame is visible.
      this.startEnvironment();
      const [gltf, motion, initialBoard] = await Promise.all([
        loadCompressedGltf(new T.GLTFLoader(), './scene-grey/cabinet.glb', 6771056),
        fetch('./scene-grey/motion.json').then(r => { if(!r.ok) throw new Error('Animation konnte nicht geladen werden'); return r.json(); }),
        loadCompressedGltf(new T.GLTFLoader(), './scene-grey/board-start-exact.glb?v=20261127-b', 3792608)
      ]);
      this.motion = motion;
      this.model = gltf.scene; this.scene.add(this.model);
      this.doors = ['Door_L','Door_R'].map(name => this.model.getObjectByName(name));
      this.model.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.castShadow = true; mesh.receiveShadow = true;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (material.map) material.map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        }
      });
      this.motionParts = Object.keys(motion.axes).map(name => ({
        name, axis: motion.axes[name], part: this.model.getObjectByName(name),
      })).filter(entry => entry.part);
      this.addFeedbackCard();
      this.doors[0].rotation.y = -radians(155); this.doors[1].rotation.y = radians(155);
      this.model.updateMatrixWorld(true);
      for (const id of route) {
        const object = this.model.getObjectByName('Product_' + id);
        if (!object) continue;
        const box = new T.Box3().setFromObject(object);
        this.stops.set(id, { center: box.getCenter(new T.Vector3()), size: box.getSize(new T.Vector3()), object });
      }
      this.doors.forEach(door => { door.rotation.y = 0; });
      this.model.updateMatrixWorld(true);
      for (const {object} of this.stops.values()) {
        object.traverse(part => { if (part.isMesh) part.visible = false; });
      }
      // The start board is an independently byte-verified extraction of the
      // exact original. Mount it separately, then remove it before full swap.
      calibrateWreathColors(initialBoard.scene);
      alignWreathSupports(initialBoard.scene);
      this.initialBoard = initialBoard.scene;
      this.model.add(this.initialBoard);
      this.initialBoard.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.castShadow = true; mesh.receiveShadow = true;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (material.map) material.map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        }
      });
      this.measureOverview();
      this.scene.updateMatrixWorld(true);
      this.scene.matrixWorldAutoUpdate = false;
      this.host.dataset.loadStatus = 'exterior';
      // The original cabinet materials need their studio environment before
      // swapping away from the poster. Start it with the exterior rather than
      // waiting for the complete interior to be mounted.
      await this.environmentTask;
      // Let the early frame reach the display before processing the full scene.
      this.contentsTask = new Promise(resolve => {
        let done = false;
        const resume = () => { if (!done) { done = true; resolve(); } };
        requestAnimationFrame(() => requestAnimationFrame(resume));
        setTimeout(resume, 1000);
      }).then(async () => {
        // Begin the untouched interior transfer immediately after the first
        // exterior frame has been offered to the browser.
        if (!this.renderer || this.fallback) return;
        const contents = await loadCompressedGltf(new T.GLTFLoader(), './scene-grey/contents.glb?v=20261126', 28680220);
        if (!this.renderer || this.fallback) return;
        await this.finishContents(contents);
      }).catch(error => {
        console.warn('Schrankinhalt konnte nicht geladen werden:', error.message);
        this.fullReady = true;
        this.host.dataset.loadStatus = 'fallback';
        this.useFallback();
        const notice = document.querySelector('#toast');
        if (notice) {
          notice.textContent = 'Die 3D-Ansicht konnte nicht vollständig geladen werden. Bildansicht aktiv. Bitte erneut laden.';
          notice.setAttribute('role', 'status'); notice.classList.add('visible');
          setTimeout(() => notice.classList.remove('visible'), 10000);
        }
      });
      let down = null;
      this.host.addEventListener('pointerdown', event => {
        if (this.activeDetail) down = {x:event.clientX, y:event.clientY};
      });
      this.host.addEventListener('pointerup', event => {
        const start = down;
        down = null;
        if (!this.activeDetail || !start || Math.hypot(event.clientX-start.x,event.clientY-start.y)>8) return;
        const hit = this.pick(event);
        if (hit) this.choose(hit.id, hit.placement);
      });
    } catch (error) { console.info('Schrank als Bildansicht:', error.message); this.fullReady = true; this.useFallback(); }
    this.resize();
  }
  async finishContents(contents) {
      await prepareSceneAssets(T, this.renderer, this.camera, this.scene, contents.scene);
      if (!this.renderer || this.fallback) return;
      if (this.initialBoard) { this.model.remove(this.initialBoard); this.initialBoard = null; }
      calibrateWreathColors(contents.scene);
      alignWreathSupports(contents.scene);
      removeUnwantedBuds(contents.scene);
      this.addContents(contents.scene);
      this.wreathBoard = createWreathBoardController({
        T, model: this.model, renderer: this.renderer,
        load: (url, bytes) => loadCompressedGltf(new T.GLTFLoader(), url, bytes),
        prepare: calibrateWreathColors,
        onChange: () => this.invalidate()
      });
      // Load detailed arrangements after the initial scene has become usable.
      // Each original placement and its navigation anchor remain intact.
      const detailSizes = {
        'tischglanz-klein-farbkorrektur.glb': 5023208, 'tischglanz-gross-farbkorrektur.glb': 4925516,
        'landlicht-klein-farbkorrektur.glb': 2088576, 'landlicht-gross-farbkorrektur.glb': 1750236
      };
      const startArrangements = () => scheduleArrangementUpgrades({
        T, model: this.model, renderer: this.renderer,
        load: async (url, loader, group) => {
          const gltf = await loadCompressedGltf(loader, url, detailSizes[group.file]);
          if (group.productId === 'landlicht-klein' || group.productId === 'landlicht-gross') {
            try {
              let texture = null;
              if (group.productId === 'landlicht-klein') {
                const image = new Image();
                image.src = './scene-grey/produktdetails/landlicht-kapseln-original.png?v=20261123';
                await image.decode();
                texture = new T.CanvasTexture(image);
                texture.colorSpace = T.SRGBColorSpace;
                texture.generateMipmaps = false;
                texture.minFilter = texture.magFilter;
              }
              projectLandlichtPhoto(gltf.scene, group.productId, texture, T);
            } catch (error) {
              console.warn('Landlicht-Fotoabgleich:', error.message);
            }
          }
          if (this.renderer) await prepareSceneAssets(T, this.renderer, this.camera, this.scene, gltf.scene);
          return gltf;
        },
        // Batch shadow-map regeneration after the small details have loaded;
        // rebuilding it for every individual mesh stalls weaker devices.
        onChange: () => this.invalidate(),
        onResult: result => { if (!result.success) console.warn('Produktdetail:', result.productId, result.reason); }
      });
      // Give the corrected pots and bags priority after the first scene frame;
      // keep their original selection roots and load arrangements afterwards.
      this.refinementTask = (async () => {
        await new Promise(resolve => setTimeout(resolve, 250));
        if (!this.renderer || this.fallback) return;
        await new Promise(resolve => (window.requestIdleCallback || (fn => setTimeout(fn, 100)))(resolve, {timeout: 3000}));
        if (!this.renderer || this.fallback) return;
        try {
          const details = await loadCompressedGltf(new T.GLTFLoader(), './scene-grey/produktdetails/bags-pots-crop-20261123.glb', 3658928);
          if (!this.renderer || this.fallback) return;
          await prepareSceneAssets(T, this.renderer, this.camera, this.scene, details.scene);
          if (!this.renderer || this.fallback) return;
          applyRefinedContents(this.model, details.scene, this.renderer.capabilities.getMaxAnisotropy());
          applyRearZincPots(T, this.model);
          this.renderer.shadowMap.needsUpdate = true;
          this.invalidate();
        } catch (error) {
          console.warn('Tüten- und Gefäßdetails:', error.message);
        }
        if (!this.renderer || this.fallback) return;
        this.arrangementUpgrades = startArrangements();
        await this.arrangementUpgrades.done;
        if (!this.renderer || this.fallback) return;
        this.renderer.shadowMap.needsUpdate = true;
        this.invalidate();
      })().catch(error => console.warn('Produktdetails:', error.message));
      this.scene.updateMatrixWorld(true);
      this.scene.matrixWorldAutoUpdate = false;
      this.fullReady = true;
      this.host.dataset.loadStatus = 'complete';
      // Force the full scene to pick up the exact latest requested pose and
      // original camera stops, even if the user already started scrolling.
      this.modelPose = ''; this.interiorVisible = undefined;
      this.renderer.shadowMap.needsUpdate = true;
      this.invalidate();
  }
  startEnvironment() {
      // Environment loading is optional: the scene remains usable if it fails.
      // It must not wait on the interior, otherwise it defeats early display.
      if (this.environmentStarted) return;
      this.environmentStarted = true;
      const finishEnvironment = () => {
        if (this.environmentSettled) return;
        this.environmentSettled = true; this.invalidate();
      };
      this.environmentTask = loadStudioEnvironment(T, this.renderer).then(texture => {
        if (!this.renderer) { texture.dispose(); return; }
        this.scene.environment = texture;
        this.scene.environmentIntensity = .7;
        this.invalidate();
      }).catch(() => {}).finally(finishEnvironment);
      setTimeout(finishEnvironment, 4000);
  }
  addFeedbackCard() {
    const group = new T.Group(); group.name = 'Product_feedback'; group.userData.productId = 'feedback';
    group.position.set(.21,.24,-.102); group.rotation.y = Math.PI;
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 400;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fffdf6';ctx.fillRect(0,0,640,400);
    ctx.strokeStyle = '#a0ae92';ctx.lineWidth = 2;ctx.strokeRect(18,18,604,364);
    ctx.textAlign = 'center';ctx.fillStyle = '#65775c';ctx.font = '19px sans-serif';ctx.fillText('WUNDERWERKstatt',320,85);
    ctx.font = '38px sans-serif';ctx.fillText('Feedback geben',320,190);
    ctx.font = '20px sans-serif';ctx.fillText('Deine Nachricht an uns',320,246);
    const texture = new T.CanvasTexture(canvas);texture.colorSpace = T.SRGBColorSpace;
    const card = new T.Mesh(new T.PlaneGeometry(.25,.156),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
    group.add(card);
    const holder = new T.Mesh(new T.PlaneGeometry(.28,.034),new T.MeshStandardMaterial({color:0xc7b792,roughness:.85,side:T.DoubleSide}));
    holder.position.set(0,-.072,.005);group.add(holder);
    const anchor = new T.Object3D();anchor.name = 'Anchor_feedback';anchor.position.z=.01;group.add(anchor);
    this.doors[0].add(group);
  }
  addContents(contents) {
    const mountedDoors = ['Content_Door_L', 'Content_Door_R'].map(name => contents.getObjectByName(name));
    if (mountedDoors.some(part => !part)) throw new Error('Ausstattung der Innentüren fehlt');
    this.model.add(contents);
    this.model.updateMatrixWorld(true);
    mountedDoors.forEach((part, index) => this.doors[index].attach(part));
    this.model.updateMatrixWorld(true);
    const instances = new Map();
    const wreaths = [];
    const check = object => {
      if (object.userData.wreathSlot === 'hello-right') {
        wreaths[object.userData.variantDefault ? 0 : 1] = object;
      }
      const originalId = object.userData.productId || object.userData.infoSheetId;
      const alias = sheetIds[originalId];
      const productId = this.catalogById.has(alias) ? alias : originalId;
      if (productId && this.catalogById.has(productId)) {
        object.userData.productId = productId;
        const group = instances.get(productId) || [];
        group.push(object);
        instances.set(productId, group);
      }
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material.map) material.map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      }
    };
    contents.traverse(check);
    mountedDoors.forEach(part => part.traverse(check));
    if (wreaths[0] && wreaths[1]) {
      this.wreathVariants = wreaths;
      wreaths[1].visible = false;
    }

    const used = new Set();
    for (const target of this.contentTargets) {
      const id = target.product.id;
      const candidates = (instances.get(id) || []).filter(part => !used.has(part));
      const zone = target.placement.zone;
      const inZone = candidates.filter(part => part.userData.placementZone === zone || part.userData.zone === zone);
      const selected = inZone.find(part => part.userData.marker === true) || inZone[0] ||
        candidates.find(part => part.userData.marker === true) ||
        (target.placement === target.product ? candidates[0] : candidates.at(-1));
      if (!selected) continue;
      used.add(selected);
      this.contentPlacements.set(selected, target.placement);
      target.anchor = selected.children.find(part => part.userData.overviewAnchor === true);
      if (!target.anchor) {
        const box = new T.Box3().setFromObject(selected);
        if (box.isEmpty()) continue;
        const anchor = new T.Object3D();
        anchor.position.copy(selected.worldToLocal(box.getCenter(new T.Vector3())));
        selected.add(anchor);
        target.anchor = anchor;
      }
    }
    // Camera stops and anchors were captured before replacing the visible old products.
    for (const {object} of this.stops.values()) {
      object.traverse(part => { if (part.isMesh) part.visible = false; });
    }
    this.measureDetailStops();
    this.measureOverview();
    const staticContents = contents.getObjectByName('Content_Static');
    const feedback = this.doors[0].getObjectByName('Product_feedback');
    this.interior = [feedback, ...mountedDoors,
      ...(staticContents?.children.filter(part => part.name !== 'Content_Seasonal_Board') || [])].filter(Boolean);
  }
  measureDetailStops() {
    const angles = this.doors.map(door => door.rotation.y);
    this.doors[0].rotation.y = -radians(155);
    this.doors[1].rotation.y = radians(155);
    this.model.updateMatrixWorld(true);
    for (const id of route) {
      const productId = id === 'feedback' ? 'info-kontakt' : routeItems[id] || id;
      const entry = this.contentTargets.find(item => item.product.id === productId && item.anchor);
      if (!entry) continue;
      const shot = detailShots[id];
      const instances = wreathStations.has(id) && this.wreathVariants ? this.wreathVariants :
        this.shotInstances(shot);
      const stop = this.measureStop(entry.anchor, shot, instances);
      if (stop) this.detailStops.set(id, stop);
      if (id === 'houses') {
        this.adventFrontStop = this.measureStop(entry.anchor, frontAdventShot, this.shotInstances(frontAdventShot));
      }
    }
    this.doors.forEach((door, index) => { door.rotation.y = angles[index]; });
    this.model.updateMatrixWorld(true);
  }
  shotInstances(shot) {
    return shot?.placements?.map(id => this.model.getObjectByName(`Content_Item_${id}`)).filter(Boolean) || [];
  }
  measureStop(defaultAnchor, shot, instances) {
    const box = new T.Box3();
    for (const object of instances.length ? instances : [defaultAnchor.parent]) box.expandByObject(object);
    if (box.isEmpty()) return null;
    const center = box.getCenter(new T.Vector3());
    const size = box.getSize(new T.Vector3());
    center.y += size.y * (shot?.centerShift ?? 0);
    let anchor = defaultAnchor;
    const subject = defaultAnchor.parent;
    if (subject.userData.infoSheetId) {
      // Mount to the top crosspiece so the sheet and its QR codes remain readable.
      const top = subject.worldToLocal(center.clone().setY(box.max.y)).y;
      anchor = new T.Object3D();
      anchor.position.set(0, top - .006, -.008);
      subject.add(anchor);
    } else if (instances.length) {
      const first = instances[0];
      const mark = shot?.placements ? new T.Box3().setFromObject(first).getCenter(new T.Vector3()) : center.clone();
      anchor = new T.Object3D();
      anchor.position.copy(first.worldToLocal(mark));
      first.add(anchor);
    }
    return {center, size, anchor};
  }
  measureOverview() {
    const meshBounds = new T.Box3();
    const measure = () => {
      this.model.updateMatrixWorld(true);
      const bounds = new T.Box3();
      this.model.traverseVisible(object => {
        if (!object.isMesh) return;
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        bounds.union(meshBounds.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld));
      });
      return {center: bounds.getCenter(new T.Vector3()), corners: boxCorners(bounds)};
    };
    this.closedOverview = measure();
    const angles = this.doors.map(door => door.rotation.y);
    this.doors[0].rotation.y = -radians(155);
    this.doors[1].rotation.y = radians(155);
    this.openOverview = measure();
    this.doors.forEach((door, index) => { door.rotation.y = angles[index]; });
    this.model.updateMatrixWorld(true);
  }
  useFallback() {
    if (this.fallback) return;
    this.wreathBoard?.dispose();
    this.arrangementUpgrades?.cancel();
    this.wreathBlend?.dispose();
    this.wreathBlend = null;
    clearTimeout(this.winterTimer); this.winterTimer = null;
    this.winter?.dispose(); this.winter = null;
    this.fallback = true; this.renderer?.domElement.remove(); this.renderer?.dispose(); this.renderer = null;
    $('#fallback-image').addEventListener('load', () => this.invalidate());
    $('#fallback').hidden = false; $('#scene').classList.add('is-fallback'); this.invalidate();
  }
  resize() {
    const rect = this.host.getBoundingClientRect(); this.width = Math.max(rect.width,1);this.height = Math.max(rect.height,1);
    this.camera.aspect = this.width/this.height;this.camera.updateProjectionMatrix();
    if (this.renderer) {
      const mobile = matchMedia('(pointer: coarse)').matches;
      const budget = mobile ? 520000 : 1300000;
      const ratio = Math.min(devicePixelRatio || 1, mobile ? 1.35 : 1.75,
        Math.sqrt(budget / (this.width * this.height)));
      if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
      const size = this.renderer.getSize(new T.Vector2());
      if (size.x !== this.width || size.y !== this.height) this.renderer.setSize(this.width, this.height);
    }
    this.modelPose = '';
    this.invalidate();
  }
  invalidate() {
    this.renderKey = '';
    this.cameraPose = '';
    this.wreathBlend?.invalidate();
    this.requestFrame?.();
  }
  pick(event) {
    if (!this.model) return null;
    const rect = this.host.getBoundingClientRect();this.mouse.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
    this.ray.setFromCamera(this.mouse,this.camera);
    const activeProductOnly = this.activeDetail === 'houses' || boardStops.includes(this.activeDetail);
    const activeProductId = routeItems[this.activeDetail] || this.activeDetail;
    for (const {object: hit} of this.ray.intersectObject(this.model,true)) {
      let object = hit, id, placementZone, placement, visible = true;
      while (object) {
        if (!object.visible) { visible = false; break; }
        if (!id && this.catalogById.has(object.userData.productId)) {
          id = object.userData.productId;
          placementZone = object.userData.placementZone || object.userData.zone;
        }
        placement ||= this.contentPlacements.get(object);
        object = object.parent;
      }
      if (!visible) continue;
      if (!id || (activeProductOnly && id !== activeProductId)) break;
      const product = this.catalogById.get(id);
      return {id, placement: placement || product.additionalPlacements?.find(entry => entry.zone === placementZone) || product};
    }
    return null;
  }
  pose(id, openness = 1, adventSweep = 0) {
    const aspect = this.width/this.height;
    const halfFov = Math.tan(radians(this.camera.fov) / 2);
    const stop = this.detailStops.get(id) || this.stops.get(id);
    if (!stop) {
      if (aspect < 1.30 && this.openOverview) {
        // Frame both objects together and preserve their original dimensions and floor positions.
        const closed = this.closedOverview;
        const open = this.openOverview;
        const center = closed.center.clone().lerp(open.center, openness);
        const distance = Math.max(...[closed, open].flatMap(({corners}) => corners.map(point => point.z +
          Math.max(Math.abs(point.x - center.x) / (halfFov * aspect * .91),
            Math.abs(point.y - center.y) / (halfFov * .89)))));
        return {target: new T.Vector3(center.x, center.y, 0), camera: new T.Vector3(center.x, center.y, distance), lensShift: 0};
      }
      // A short, level dolly reveals shelf depth while the doors open.
      const distance = Math.max(2.24, 2.06 / aspect) * mix(1.035, 1, openness) / (2 * halfFov);
      const offset = mix(closedCameraOffset, overviewCameraOffset, openness);
      const x = distance * offset;
      return {target:new T.Vector3(x,.965,0), camera:new T.Vector3(x,.965,distance), lensShift:-offset};
    }
    const shot = wreathStations.has(id) ? sharedWreathShot : detailShots[id];
    const rear = this.detailPose(id, stop, shot, aspect, halfFov);
    if (id === 'houses' && this.adventFrontStop) {
      const front = this.detailPose(id, this.adventFrontStop, frontAdventShot, aspect, halfFov);
      rear.target.lerp(front.target, adventSweep);
      rear.camera.lerp(front.camera, adventSweep);
      const portraitMargin = .09 * Math.max(0, Math.min(1, (1 - aspect) / .25));
      rear.camera.z += portraitMargin * Math.sin(Math.PI * adventSweep) ** 2;
    }
    return rear;
  }
  detailPose(id, stop, shot, aspect, halfFov) {
    const target = stop.center.clone();
    const doorSide = ['heart','keychain','feedback'].includes(id) ? 1 : ['sign','card'].includes(id) ? -1 : 0;
    const swing = id === 'feedback' ? .14 : id === 'keychain' ? .26 : .34;
    const interiorSide = target.x < 0 ? .12 : -.10;
    const side = shot?.side ?? (doorSide ? doorSide * swing : interiorSide);
    const rise = shot?.rise ?? (doorSide ? .045 : .10);
    const framing = shot?.framing ?? 1.82;
    const projectedWidth = shot?.includeDepth
      ? (stop.size.x + Math.abs(side) * stop.size.z) / Math.hypot(1, side) : stop.size.x;
    const view = Math.max(shot?.minView ?? .49, stop.size.y * framing, projectedWidth / aspect * framing) * (id === 'feedback' ? 1.23 : 1);
    const distance = view / (2 * halfFov);
    const direction = new T.Vector3(side, rise, 1).normalize();
    return {target, camera:target.clone().addScaledVector(direction, distance), lensShift:0};
  }
  renderCabinet(wreathProgress, cameraPose) {
    if (this.wreathVariants) {
      if (wreathProgress > 0 && wreathProgress < 1) {
        this.wreathBlend ??= new WreathBlend(this.renderer);
        this.wreathBlend.render(this.scene, this.camera, this.wreathVariants, wreathProgress, cameraPose);
        this.litWreath = null;
        return;
      }
      const wreath = wreathProgress === 0 ? 0 : 1;
      if (wreath !== this.litWreath) {
        this.wreathVariants[0].visible = wreath === 0;
        this.wreathVariants[1].visible = wreath === 1;
        this.renderer.shadowMap.needsUpdate = true;
        this.litWreath = wreath;
      }
    }
    this.renderer?.render(this.scene, this.camera);
  }
  positionMarker(button, x, y) {
    button.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
  }
  frame(state) {
    // The landing-page embed uses only the original door motion; all camera and product stations stay fixed.
    if (document.documentElement.classList.contains("ww-embedded")) state = {...state, slide: 0, from: null, to: null, blend: 0, focused: null, phase: "opening"};
    this.state = state;
    const winterStep = Boolean(this.winterStep); this.winterStep = false;
    const key = [state.p.toFixed(4),this.width,this.height,this.fallback].join('|');
    if(this.renderKey===key && !winterStep) return; this.renderKey=key;
    const portrait = innerWidth<=900 && innerHeight>innerWidth;
    const compactPortrait = portrait && innerHeight<=500;
    const nearSquarePortrait = portrait && innerHeight/innerWidth<1.15;
    const portraitScale = compactPortrait ? .50 : nearSquarePortrait ? .40 : innerWidth<=360 ? .38 : .34;
    this.activeDetail = state.phase === 'products' && state.openness > .98 ? state.focused : null;
    if(this.model && !this.fallback){
      const motionAllowed = document.documentElement.dataset.reduced !== 'true' && !document.hidden;
      const winter = this.winter?.update(state, performance.now(), motionAllowed);
      if (winter?.visible && motionAllowed && !this.winterTimer) {
        this.winterTimer = setTimeout(() => {
          this.winterTimer = null;
          if (!this.renderer || document.hidden || document.documentElement.dataset.reduced === 'true') return;
          this.winterStep = true; this.requestFrame?.();
        }, 67);
      } else if ((!winter?.visible || !motionAllowed) && this.winterTimer) {
        clearTimeout(this.winterTimer); this.winterTimer = null;
      }
      this.wreathBoard?.update(state);
      const modelPose = [state.slide, state.openness, portrait].join('|');
      if (modelPose !== this.modelPose) {
        const fullHeight = Math.max(2.24, 2.06 / this.camera.aspect);
        this.stageOffset.set(portrait ? 0 : -state.slide * fullHeight * this.camera.aspect * .235,
          portrait ? state.slide * (compactPortrait ? .9 : .8) : 0, 0);
        this.stageScale = portrait ? 1 - state.slide * portraitScale : 1;
        if (this.doorProgress !== state.openness || this.interiorVisible === undefined) {
          const angles = sampledPose(this.motion, state.openness);
          for (const {part, name, axis} of this.motionParts) {
            part.rotation[axis] = angles[name];
            part.updateMatrixWorld(true);
          }
          const doorsOpen = state.openness > 0;
          if (doorsOpen !== this.interiorVisible) {
            for (const part of this.interior) part.visible = doorsOpen;
            this.interiorVisible = doorsOpen;
          }
          this.doorProgress = state.openness;
          this.renderer.shadowMap.needsUpdate = true;
        }
        this.modelPose = modelPose;
      }
      const fromId = wreathStations.has(state.from) ? 'wreath' : state.from;
      const toId = wreathStations.has(state.to) ? 'wreath' : state.to;
      const movement = fromId === toId ? 0 : state.blend;
      const sweep = fromId === 'houses' || toId === 'houses' ? state.adventSweep : 0;
      const cameraPose = [fromId, toId, movement, sweep, modelPose].join('|');
      const moved = cameraPose !== this.cameraPose;
      if (moved) {
        // In the landing-page embed keep one fixed overview camera while
        // the original doors move. The standalone experience keeps its path.
        const lockedOverview = document.documentElement.classList.contains('ww-embedded') && !fromId && !toId;
        const frameOpenness = lockedOverview ? 1 : state.openness;
        const from = this.pose(fromId, frameOpenness, sweep);
        const to = this.pose(toId, frameOpenness, sweep);
        // Translate/scale the camera into stage space. This is the same
        // framing as moving every object, with stable world-space shadows.
        if (state.slide) {
          for (const pose of [from, to]) {
            pose.camera.sub(this.stageOffset).divideScalar(this.stageScale);
            pose.target.sub(this.stageOffset).divideScalar(this.stageScale);
          }
        }
        // In the narrow mobile exterior only, make a little room for the
        // winter setting while preserving the cabinet/board proportions.
        // The original camera path is restored continuously while doors open.
        if (portrait && !fromId && !toId && this.winter && window.winterPortraitFrame) {
          const t = Math.max(0, Math.min(1, state.openness/.55));
          const strength = 1 - t*t*(3-2*t);
          const halfFov = Math.tan(radians(this.camera.fov)/2);
          const frame = window.winterPortraitFrame($('#stage'), state.slide);
          for (const pose of [from,to]) {
            this.winter.framePortraitExterior(pose, {
              aspect: this.camera.aspect, halfFov, strength, anchor: frame.anchor,
              pixelsPerViewportHeight: frame.scale/this.height
            });
          }
        }
        // Give the bounded snowy stage visible space below the cabinet during
        // the exterior only. Original opening and product cameras remain intact.
        if (!portrait && !fromId && !toId && new URLSearchParams(location.search).has('winter-study')) {
          const t=Math.max(0,Math.min(1,state.openness/.55));
          const strength=1-t*t*(3-2*t), factor=1+.08*strength;
          for (const pose of [from,to]) {
            pose.camera.z=pose.target.z+(pose.camera.z-pose.target.z)*factor;
            pose.camera.y-=.12*strength; pose.target.y-=.12*strength;
          }
        }
        const spacing = from.target.distanceTo(to.target);
        this.camera.position.copy(from.camera.lerp(to.camera, movement));
        // The pullback clears the open doors on longer moves.
        this.camera.position.z += Math.min(.24, spacing * .21) * Math.sin(Math.PI * movement) ** 2;
        this.camera.lookAt(from.target.lerp(to.target, movement));
        const zoom = mix(from.zoom ?? 1, to.zoom ?? 1, movement);
        const shiftX = mix(from.shiftX ?? 0, to.shiftX ?? 0, movement);
        const shiftY = mix(from.shiftY ?? 0, to.shiftY ?? 0, movement);
        const filmOffset = mix(from.lensShift, to.lensShift, movement) * this.camera.getFilmWidth();
        const projectionChanged = this.camera.zoom !== zoom || this.camera.filmOffset !== filmOffset;
        this.camera.zoom = zoom;
        this.camera.filmOffset = filmOffset;
        if (shiftX || shiftY) {
          this.camera.setViewOffset(this.width,this.height,shiftX*this.width,shiftY*this.height,this.width,this.height);
        } else if (this.camera.view?.enabled) {
          this.camera.clearViewOffset();
        } else if (projectionChanged) {
          this.camera.updateProjectionMatrix();
        }
        this.camera.updateMatrixWorld();
        this.cameraPose = cameraPose;
      }
      if (moved || winterStep || winter?.changed || this.shownWreathProgress !== state.wreathBlend) {
        this.renderCabinet(state.wreathBlend, cameraPose);
        this.shownWreathProgress = state.wreathBlend;
      }
      for(const [id,button] of this.buttons){
        if(id!==this.activeDetail){button.hidden=true;continue;}
        const object=this.detailStops.get(id)?.anchor || this.model.getObjectByName('Anchor_'+id);
        if(!object){button.hidden=true;continue;}
        const point=object.getWorldPosition(new T.Vector3());
        if (id === 'houses' && this.adventFrontStop) {
          point.lerp(this.adventFrontStop.anchor.getWorldPosition(new T.Vector3()), state.adventSweep);
        }
        const v=point.project(this.camera);
        const x=(v.x+1)*this.width/2,y=(1-v.y)*this.height/2;
        button.hidden=v.z < -1 || v.z > 1 || x < 0 || x > this.width || y < 0 || y > this.height;
        if (!button.hidden) this.positionMarker(button, x, y);
      }
    } else {
      const image=$('#fallback-image');const imagePath=state.openness>.5?'./scene-grey/cabinet-open.png?v=blueten-landglueck-20261122':'./scene-grey/cabinet-closed.png';if(image.getAttribute('src')!==imagePath)image.src=imagePath;
      image.style.transform=portrait?`translateY(${-state.slide*22}%) scale(${1-state.slide*portraitScale})`:`translateX(${-state.slide*24}%)`;
      const winterStill = $('#fallback-winter');
      if (winterStill) {
        if (portrait && state.openness<=.5 && document.documentElement.dataset.winterStudy==='true') {
          image.style.transform = window.winterPosterTransform?.($('#stage'),state.slide,'square') || image.style.transform;
        }
        winterStill.style.transform = image.style.transform;
        winterStill.style.opacity = String(Math.max(0, 1-state.openness*1.65));
      }
      const targetId = routeItems[state.focused] || state.focused;
      const item = this.catalogById.get(targetId) || this.products.find(entry => entry.id === targetId);
      const product=$('#fallback-product');product.hidden=!this.activeDetail||Boolean(item?.pdf);
      const isWreath = wreathStations.has(state.focused);
      const fallbackId = isWreath ? 'wreath-blend' : state.focused;
      if(!product.hidden&&product.dataset.id!==fallbackId){
        product.dataset.id=fallbackId;product.replaceChildren();
        if (isWreath) {
          const view = document.createElement('div');
          view.className = 'fallback-wreath-view';
          view.setAttribute('aria-hidden', 'true');
          for (const src of wreathFallbackImages) {
            const img = document.createElement('img'); img.src = src; img.alt = ''; view.append(img);
          }
          product.append(view);
        } else if (targetId === 'feedback') {
          const card = document.createElement('div'); card.className = 'feedback-fallback';
          card.textContent = 'Feedback geben'; product.append(card);
        } else if (item?.image) {
          const img = document.createElement('img'); img.src = item.image; img.alt = item.name; product.append(img);
          if (item.imageNotice) {
            const notice = document.createElement('span');
            notice.className = 'media-note media-note--notice';
            notice.textContent = item.imageNotice;
            product.append(notice);
          }
        }
      }
      if (isWreath && !product.hidden) product.style.setProperty('--wreath-blend', state.wreathBlend);
      const sheetAnchor = stillSheetAnchors[targetId];
      let x = this.width / 2, y = this.height / 2;
      if (sheetAnchor && image.naturalWidth && image.naturalHeight) {
        const contain = Math.min(this.width / image.naturalWidth, this.height / image.naturalHeight);
        x += (sheetAnchor[0] - .5) * image.naturalWidth * contain;
        y += (sheetAnchor[1] - .5) * image.naturalHeight * contain;
      }
      for(const [id,button] of this.buttons){
        button.hidden=id!==this.activeDetail;
        if (!button.hidden) this.positionMarker(button, x, y);
      }
    }
  }
}
