/** Foto-basierte Farbkalibrierung der bestehenden Kranzgeometrie.
 * Quellen: PP1_022, PP1_027, PP1_023, PP1_033 (W:/Produktfotografie/Onlinematerial).
 * Grüntöne sind jeweils die 10/30/50/70/90-Prozent-Quantile von Pixeln mit
 * dominierendem Grün; keine Aussage über die verdeckte Oberfläche. Keine Geometrieänderung.
 */
const palettes = {
  waldgefluester: [0x263a0b, 0x435b19, 0x627b37, 0x7d965d, 0x96b17d],
  adventsliebe:   [0x2b3e0e, 0x465f19, 0x5c7729, 0x738e43, 0x96ae5f],
  waldruhe:       [0x324017, 0x506225, 0x72824d, 0x8e9f77, 0x9fb18c],
  winterzauber:   [0x293c13, 0x40591f, 0x55702b, 0x6c873f, 0x91a871],
};

/** Use the existing grey support finish for the upper pair as well. */
export function alignWreathSupports(scene) {
  const board = scene.getObjectByName('Content_Seasonal_Board');
  if (!board) throw new Error('Präsentationsbrett nicht gefunden');
  const mats = new Map();
  board.traverse(object => {
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material?.name) mats.set(material.name, material);
    }
  });
  const replacements = new Map([
    ['Saisonbrett · obere dunkelgraue Holzdübel', 'Saisonbrett · helle Holzdübel'],
    ['Saisonbrett · naturhelle Stirnholzfläche', 'Saisonbrett · helles Stirnholz']
  ]);
  if ([...replacements].some(([from,to]) => !mats.has(from) || !mats.has(to))) {
    throw new Error('Material der Kranzhalterung fehlt');
  }
  let changed = 0;
  board.traverse(object => {
    const replace = material => {
      const target = replacements.get(material?.name);
      if (!target) return material;
      changed++;
      return mats.get(target);
    };
    if (Array.isArray(object.material)) object.material = object.material.map(replace);
    else if (object.material) object.material = replace(object.material);
  });
  return changed;
}

export function calibrateWreathColors(scene) {
  let groups = 0, meshes = 0, changed = 0;
  const colors = new Map();
  scene.traverse(group => {
    const id = group.userData?.productId;
    const palette = palettes[id];
    if (!palette) return;
    groups++;
    group.traverse(object => {
      if (!object.isMesh || !object.material) return;
      const alter = material => {
        if (!material?.name || !material.color) return material;
        const n = material.name;
        const needle = n.match(/Nadel mit Tonlagen ([1-5])$/);
        const pine = n.match(/Lange Kiefernnadel im Wandkranz · ([1-4])$/);
        let value;
        if (needle) value = palette[Number(needle[1])-1];
        else if (pine && id === 'winterzauber') value = palette[Number(pine[1])];
        else if ((id === 'waldgefluester' || id === 'waldruhe') && /Saisonbrett · kleine trockenweiße Blüten$/.test(n)) value = 0xe4e2c9;
        else if (id === 'winterzauber' && /Warme kleine Blütenrispen im Wandkranz$/.test(n)) value = 0xe4e2c9;
        else return material;
        const key = id + '|' + n;
        if (!colors.has(key)) {
          const copy = material.clone();
          copy.color.setHex(value);
          copy.name = n + ' | Fotoabgleich ' + id;
          copy.needsUpdate = true;
          colors.set(key, copy); changed++;
        }
        return colors.get(key);
      };
      object.material = Array.isArray(object.material) ? object.material.map(alter) : alter(object.material);
      meshes++;
    });
  });
  return {groups, meshes, changed, palettes};
}
