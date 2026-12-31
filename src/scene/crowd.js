// One indexed figure per pose. All visitors in a pose share the geometry, even
// across Boiler Room layouts. Only placement, palette and dance phase vary.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const SKINS = [0xffd0ae, 0xf3b48e, 0xd99065, 0xb67854, 0x905738, 0x6a3a2a];
const HAIRS = [0x1a161e, 0x271919, 0x37241f, 0x684338, 0x9a4930, 0xefbd75, 0xd4a17a, 0x342339];
const TOPS = [0x191925, 0x252835, 0x232033, 0x404667, 0x4368a4, 0x256d77, 0xbc365d, 0xed8351, 0x8255aa, 0xddd4d0];
const pick = colors => colors[Math.floor(Math.random() * colors.length)];

// RGB is a linear multiplier, W selects a per-instance colour (0 = fixed).
const cloth = [1, 1, 1, 1], skin = [1, 1, 1, 2], hair = [1, 1, 1, 3];
const denim = [0.018, 0.023, 0.045, 0], dark = [0.009, 0.006, 0.014, 0];
const band = [0.04, 0.83, 1.4, 0], lip = [0.42, 0.09, 0.10, 2];
const vec = (x, y, z) => new THREE.Vector3(x, y, z);

function figure(style, far) {
  const pos = [], shades = [], weights = [], indices = [];
  function vertex(p, colour, reach = 0) {
    pos.push(p.x, p.y, p.z);
    shades.push(...colour);
    weights.push(reach);
    return weights.length - 1;
  }
  // Loft a series of elliptical cross sections. Rows are [height, width
  // radius, depth radius, x, z, optional colour]. A point closes the end.
  function loft(n, colour, rows, shape) {
    let prev;
    rows.forEach(([y, w, d, x = 0, z = 0, tint = colour], j) => {
      const row = [];
      for (let i = 0; i < (w ? n : 1); i++) {
        const a = i * TAU / n;
        const p = vec(Math.sin(a) * w, y, Math.cos(a) * d);
        const reach = shape?.(p, j, a);
        row.push(vertex(p.add(vec(x, 0, z)), tint, reach));
      }
      if (prev) for (let i = 0; i < n; i++) {
        const k = (i + 1) % n;
        if (prev.length > 1) indices.push(prev[i], prev[k], row[i] ?? row[0]);
        if (row.length > 1) indices.push(prev[k] ?? prev[0], row[k], row[i]);
      }
      prev = row;
    });
  }

  const slim = style % 2 === 1, shoulder = slim ? 16 : 19;
  const tank = style === 1 || style === 3;
  if (far) {
    loft(6, cloth, [[0, 15, 11, 0, 0, denim], [89, 17, 11], [137, 23, 12], [149, 7, 7]]);
    loft(6, skin, [[145, 6, 6], [162, 11, 12], [173, 12, 12, 0, 0, hair], [182, 0, 0, 0, 0, hair]]);
  } else {
    for (const side of [-1, 1]) {
      const foot = 13 * side;
      loft(6, denim, [[0, 7, 12, foot, 5], [7, 7, 11, foot, 4], [11, 5, 6, foot],
        [46, 7, 8, 11 * side, 4], [80, 10, 11, 9 * side], [93, 9, 10, 8 * side]]);
    }
    const waist = slim ? 14 : 18, chest = slim ? 18 : 21;
    const trim = style === 2 ? [0.85, 0.79, 0.75, 0] : [0.4, 0.4, 0.45, 1];
    loft(12, cloth, [[82, 19, 13], [88, 20, 13], [105, waist, 10], [126, chest, 14, 0, 1],
      [137, tank ? 15 : shoulder + 4, 11], [143, shoulder, 9], [146, 10, 8, 0, 0, trim], [145, 7, 7]],
      (p, j, a) => { if (j >= 5) p.y -= (tank ? 12 : 4) * Math.max(Math.cos(a), 0) ** 3; });
    loft(8, skin, [[tank ? 134 : 141, 9, 8], [146, 6, 6], [154, 6, 6, 0, 2]]);
    if (style === 0 || style === 4) {
      // A fine chain follows the collar.
      loft(12, [0.83, 0.58, 0.23, 0], [[145, 10.4, 10.5], [145.7, 10.5, 10.5]],
        (p, j, a) => { p.y -= 13 * Math.max(Math.cos(a), 0) ** 3; p.z *= 1 + 0.37 * Math.max(Math.cos(a), 0); });
    }

    // Chin, cheekbones, brow and temples. Tilt the whole head including the
    // facial planes and the hair around the neck, towards the artist.
    const start = pos.length;
    const jaw = slim ? 5.3 : 7.3;
    const chin = style === 4 ? hair : skin;
    loft(16, skin, [[151, 0, 0, 0, 7, chin], [153, jaw, 7, 0, 4, chin], [158, 9, 10, 0, 2],
      [160, 9.6, 10.5, 0, 1.8], [164, 10.5, 11.5, 0, 1], [170, 10.5, 11.5, 0, 1],
      [176, 8, 9], [179, 0, 0]], (p, j, a) => {
        if (a === 0 && j === 3) p.z += 1.65;
      });
    // Faces are part of the indexed figure. A few shaped planes are enough
    // for a smile, closed eyes or sunglasses, even close to the camera.
    function patch(colour, points) {
      const ids = points.map(p => vertex(vec(...p), colour));
      for (let j = 2; j < ids.length; j++) indices.push(ids[0], ids[j-1], ids[j]);
    }
    const glasses = style === 0 || style === 3;
    const smile = style === 2 || style === 5;
    for (const s of [-1, 1]) {
      function sidePatch(tint, points) {
        const face = points.map(([x, y, z]) => [s * x, y, z]);
        patch(tint, s > 0 ? face : face.reverse());
      }
      if (glasses) {
        sidePatch(dark, [[1, 167, 13.6], [1.5, 162.8, 13.6], [4, 161.7, 13], [7, 162, 11.9], [9.5, 167, 9.2]]);
        sidePatch([0.11, 0.26, 0.47, 0], [[1, 167, 13.7], [2, 165.8, 13.6], [9.5, 167, 9.3]]);
        sidePatch(dark, [[8.9, 166.1, 10], [11, 165, 0], [11, 166, 0], [9, 167, 10]]);
      } else {
        const open = style === 1 || style === 4;
        const lid = open ? 163.4 : 164.1;
        sidePatch([0.12, 0.067, 0.06, 0], [[2, 164.1, 12.6], [4.1, lid, 12.0], [6.8, 164.4, 10.2], [4.4, 164.9, 11.9]]);
        sidePatch([0.05, 0.017, 0.012, 0], [[2.3, 166.8, 12.4], [5, 167.2, 11.6], [7.6, 166.6, 9.6],
          [5.4, 168.1, 11.4], [2.4, 167.6, 12.4]]);
        if (open) sidePatch(dark, [[3.5, 164.8, 12.3], [3.7, 163.3, 12.2], [5, 163.4, 11.7], [5, 164.8, 11.7]]);
      }
      sidePatch(lip, [[0, 157.4, 12.45], [0, smile ? 155 : 156.3, 12.1], [2, smile ? 155.3 : 156.6, 11.9],
        [smile ? 4.5 : 3.8, 158, 11.3], [2, 157.3, 12]]);
      if (smile) sidePatch([0.75, 0.63, 0.55, 0], [[0, 157.2, 12.5], [0, 156.3, 12.35], [2.1, 156.6, 12.15], [3.6, 157.7, 11.65]]);
    }
    if (glasses) patch(dark, [[-2, 165, 13.6], [2, 165, 13.6], [2, 167, 13.6], [-2, 167, 13.6]]);
    const long = style === 1 || style === 5, high = style === 2;
    const cut = style === 0 ? cloth : hair;
    loft(16, cut, [[161, 11.2, 12.6], [171, 11.9, 13], [175, 12, 13], [high ? 181 : 178, 9, 10, high ? 3 : 0],
      [high ? 184 : 181, 0, 0, 1, -2]], (p, j, a) => {
      const front = Math.cos(a);
      if (j === 0) {
        p.y += 10 * front + (slim ? 3 : 1) * Math.sin(2 * a);
        if (long && front < 0.7) {
          p.y -= (style === 1 ? 28 : 15) + 2.5 * Math.cos(5 * a);
          p.x *= 1.53; p.z = p.z * 1.4 - 3;
        }
      }
      if (j === 1) p.y += 2.1 * front;
    });
    if (style === 0) loft(12, cloth, [[170, 10.8, 12, 0, 7], [171.4, 11.2, 12, 0, 7], [172, 0, 0, 0, 7]]);
    if (style === 3) loft(8, hair, [[173, 5, 6, 0, -6], [181, 8, 8, 0, -8], [188, 5, 5, 0, -8], [190, 0, 0, 0, -8]]);
    const tilt = new THREE.Euler(style === 2 ? -0.21 : -0.09, (style % 3 - 1) * 0.22, slim ? -0.10 : 0.05, 'YXZ');
    const pivot = vec(0, 154, 0);
    const head = new THREE.Matrix4().makeRotationFromEuler(tilt).setPosition(0, 151.5, 0);
    for (let i = start; i < pos.length; i += 3) {
      new THREE.Vector3().fromArray(pos, i).sub(pivot).applyMatrix4(head).toArray(pos, i);
    }
  }

  // Arms follow a bent centreline through the shoulder, elbow and wrist.
  // Reach blends the wave in gradually, leaving the sleeve attached.
  for (const side of [-1, 1]) {
    const up = style === 0 || style === 5 || (style === 1 && side > 0) || (style === 2 && side < 0);
    const wide = style === 5 || style === 2;
    const sleeve = tank ? skin : cloth;
    const cuff = style === 2 ? [0.85, 0.79, 0.75, 0] : sleeve;
    const strap = side < 0 ? dark : style % 2 ? band : [1.32, 0.06, 0.32, 0];
    const root = vec(side * (tank ? 14 : shoulder), 137, 0);
    const elbow = up ? vec(side * (wide ? 40 : 30), wide ? 155 : 165, 7)
      : vec(side * (style === 3 ? 36 : 24), 113, 12);
    const wrist = up ? vec(side * (wide ? 43 : 25), wide ? 185 : 194, 11)
      : vec(side * (style === 4 ? 9.5 : 27), style === 4 ? 132 : 138, 32);
    const dir = wrist.clone().sub(elbow).normalize();
    const along = (a, b, t) => a.clone().lerp(b, t);
    const tip = len => wrist.clone().addScaledVector(dir, len);
    const rows = far ? [[root, 6, cloth, 0], [elbow, 5, skin, 0.4], [tip(7), 3.8, skin, 1], [tip(12), 0, skin, 1]]
      : [[along(root, elbow, -0.2), 0, sleeve, 0], [root, tank ? 6.4 : 7.4, sleeve, 0],
        [along(root, elbow, 0.33), tank ? 5.6 : 7, sleeve, 0.10], [along(root, elbow, 0.40), tank ? 5.4 : 7, cuff, 0.12], [along(root, elbow, 0.42), 5.3, skin, 0.13],
        [elbow, 4.5, skin, 0.38], [along(elbow, wrist, 0.26), 5, skin, 0.55],
        [tip(-4), 3.4, skin, 0.89], [tip(-3), 3.7, strap, 0.9],
        [tip(-1), 3.5, strap, 0.96], [wrist, 3, skin, 1],
        [tip(5), 4.35, skin, 1], [tip(10), 3.5, skin, 1], [tip(12), 0, skin, 1]];
    // Transport the cross section through the bend without twisting the wrist.
    let prevAxis = vec(0, 1, 0), rotation = new THREE.Quaternion();
    const rotations = rows.map((_, i) => {
      const axis = rows[Math.min(i+1, rows.length-1)][0].clone().sub(rows[Math.max(i-1, 0)][0]).normalize();
      rotation = new THREE.Quaternion().setFromUnitVectors(prevAxis, axis).multiply(rotation);
      prevAxis = axis;
      return rotation;
    });
    const palm = up && (style === 1 || style === 5);
    // Negative weights bring the two hands together on the beat.
    const gesture = style === 4 ? -1 : 1;
    loft(far ? 4 : 6, skin, rows.map(([, r, tint]) => [0, r, r, 0, 0, tint]), (p, i) => {
      if (palm && i >= rows.length - 3) p.z *= 0.47;
      p.applyQuaternion(rotations[i]).add(rows[i][0]);
      return gesture * rows[i][3];
    });
    if (!far) {
      // Thumb, spread fingertips or a single finger pointing up.
      function digit(x, y, dx, dy, r) {
        loft(4, skin, [[y, r, r, x], [y + dy - 1, r * 0.82, r * 0.82, x + dx], [y + dy, 0, 0, x + dx]], p => {
          p.applyQuaternion(rotations.at(-1)).add(wrist);
          return gesture;
        });
      }
      digit(-side * 2.5, 3, -side * (palm ? 4.5 : 1.8), 6, 1.65);
      if (palm) {
        for (const x of [-3, -1, 1, 3]) digit(x, 8, x * 0.85, 10 - Math.abs(x), 1.12);
      } else if (up && style === 2) digit(-side * 2, 8, -side, 10, 1.45);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 4));
  geo.setAttribute('reach', new THREE.Float32BufferAttribute(weights, 1));
  geo.computeVertexNormals();
  return geo;
}

// Lighting and motion are evaluated per vertex. A single set of uniforms drives
// the whole room, with no skeletons, texture loads or per-frame matrix uploads.
function concertMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      rhythm: { value: new THREE.Vector4() }, wash: { value: new THREE.Color(0) },
      hop: { value: 1 }, clap: { value: 0 },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec3 shirt, complexion, hairstyle;
      attribute vec4 shade, dance, beam;      // beam: light of the moving heads on this person
      attribute float reach;
      uniform vec4 rhythm;
      uniform vec3 wash;
      uniform float hop, clap;
      varying vec3 lit;
      void main() {
        vec3 p = position;
        float sway = dot(dance.xy, rhythm.xy);
        float bounce = abs(dot(dance.zw, rhythm.zw));
        float upper = clamp((p.y - 60.) / 80., 0., 1.);
        float gesture = reach < 0. ? sign(p.x) * clap : 10. * sway;
        p.x += 3. * upper * sway + abs(reach) * gesture;
        p.y += abs(reach) * (0.32 * bounce - 2.0);
        vec4 world = instanceMatrix * vec4(p, 1.);
        bool stage = instanceMatrix[3].y > -150.;
        world.y += bounce * (stage ? 0.83 : hop);
        vec4 mvPosition = modelViewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>

        vec3 base = shade.rgb;
        if (shade.w == 1.) base *= shirt;
        if (shade.w == 2.) base *= complexion;
        if (shade.w == 3.) base *= hairstyle;
        vec3 n = normalize(mat3(instanceMatrix) * normal);
        float key = max(dot(n, vec3(-0.49, 0.73, 0.47)), 0.);
        float blue = max(dot(n, vec3(0.82, 0.51, -0.26)), 0.);
        float pink = max(dot(n, vec3(-0.78, 0.60, -0.18)), 0.);
        vec3 edge = vec3(0.045, 0.41, 1.35) * blue * blue + vec3(1., 0.035, 0.61) * pink * pink;
        vec3 light = vec3(0.17, 0.15, 0.22) + vec3(0.62, 0.57, 0.52) * key;
        lit = (base * light + (base + 0.17) * (edge + wash * (0.6 + n.y * 0.4)))
              * (stage ? 0.72 : 0.46) * (0.37 + 0.63 * upper);
        // the beams come from the stage, high in front of the crowd
        lit += (base + 0.05) * beam.rgb * 2. * (0.25 + max(dot(n, vec3(0., 0.55, 0.83)), 0.)) * upper;
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 lit;
      void main() {
        gl_FragColor = vec4(lit, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// Keep an aisle at the barrier. A spatial grid avoids coincident heads and
// shoulders without comparing every new visitor with the whole hall.
function hall(size) {
  const people = [], cells = new Map(), gap = 45;
  for (let tries = 0; people.length < size && tries < size * 10; tries++) {
    const r = Math.pow(Math.random(), 0.8) * 2900, z = -430 - r;
    const x = (Math.random() - 0.5) * (1400 + r * 1.5);
    if (Math.abs(x) < 70 && z > -900) continue;
    const cell = Math.floor(z / gap) * 256 + Math.floor(x / gap);
    if (cells.has(cell)) continue;
    let free = true;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const o = cells.get(cell + 256 * i + j);
      if (o && (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap) free = false;
    }
    if (!free) continue;
    const p = { x, z, yaw: Math.atan2(-x, -z) * 0.8 };
    cells.set(cell, p);
    people.push(p);
  }
  return people.sort((a, b) => b.z - a.z);
}

const tip = new THREE.Vector3();

// rig: the light rig, for the pools of light its beams throw on the hall (optional)
export function buildCrowd(parent, rig = null) {
  const material = concertMaterial(), u = material.uniforms;
  const detailed = [0, 1, 2, 3, 4, 5].map(style => figure(style, false));
  const simple = [0, 1, 4].map(style => figure(style, true));

  function section(people, poses, y) {
    const grp = new THREE.Group();
    parent.add(grp);
    const transform = new THREE.Object3D(), color = new THREE.Color();
    // Interleave poses in distance order so reducing the count keeps the
    // closest people and the same mix of poses in each level of detail.
    const countFor = (total, i) => Math.max(0, Math.ceil((total - i) / poses.length));
    const meshes = poses.map((pose, i) => {
      const geo = new THREE.BufferGeometry(), n = countFor(people.length, i);
      geo.setIndex(pose.index);
      for (const [key, attr] of Object.entries(pose.attributes)) geo.setAttribute(key, attr);
      const mesh = new THREE.InstancedMesh(geo, material, n);
      mesh.frustumCulled = false;
      grp.add(mesh);
      function attribute(name, size) {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
        geo.setAttribute(name, a);
        return a;
      }
      const shirt = attribute('shirt', 3), complexion = attribute('complexion', 3);
      const hairstyle = attribute('hairstyle', 3), dance = attribute('dance', 4);
      for (let k = 0; k < n; k++) {
        const p = people[k * poses.length + i], s = 0.91 + Math.random() * 0.22;
        transform.position.set(p.x, y, p.z);
        transform.rotation.y = p.yaw + (Math.random() - 0.5) * 0.54;
        transform.scale.set(s * (0.9 + Math.random() * 0.2), s, s);
        transform.updateMatrix();
        mesh.setMatrixAt(k, transform.matrix);
        color.set(pick(TOPS)).toArray(shirt.array, k * 3);
        color.set(pick(SKINS)).toArray(complexion.array, k * 3);
        color.set(pick(HAIRS)).toArray(hairstyle.array, k * 3);
        const phase = Math.random() * TAU, offset = Math.random() * 0.65, energy = 0.4 + Math.random() * 0.6;
        dance.setXYZW(k, Math.sin(phase), Math.cos(phase), energy * Math.sin(offset), energy * Math.cos(offset));
      }
      const beam = new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true);
      beam.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('beam', beam); mesh.userData.beam = beam;
      return mesh;
    });
    // a generous box round everybody in this section, raised arms and jumps included
    const box = new THREE.Box3();
    for (const p of people) box.expandByPoint(tip.set(p.x - 70, y - 5, p.z - 70)).expandByPoint(tip.set(p.x + 70, y + 290, p.z + 70));
    return {
      grp, box,
      show(visible) { for (const mesh of meshes) mesh.visible = visible; },
      // Which people stand in a pool of light. A few thousand distances per frame, and one small colour per person to the
      // graphics chip: far less work than letting every corner of every figure look for the lamps.
      shine(pools, light) {
        meshes.forEach((mesh, i) => {
          if (!mesh.visible) return;
          const { beam } = mesh.userData, a = beam.array; let lit = false;
          for (let k = 0; k < mesh.count; k++) {
            const p = people[k * poses.length + i]; let r = 0, g = 0, b = 0;
            for (let q = 0; q < pools.length; q++) { const dx = p.x - pools[q].x, dz = p.z - pools[q].y, f = 1 - (dx * dx + dz * dz) * pools[q].z; if (f > 0) { const h = f * f * 127.5; r += light[q].r * h; g += light[q].g * h; b += light[q].b * h; } }
            a[k * 4] = Math.min(255, r); a[k * 4 + 1] = Math.min(255, g); a[k * 4 + 2] = Math.min(255, b); if (r + g + b > 0) lit = true;
          }
          if (lit || beam.lit) { beam.needsUpdate = true; beam.lit = lit; }
        });
      },
      setCount(n) {
        meshes.forEach((mesh, i) => { mesh.count = countFor(Math.min(n ?? people.length, people.length), i); });
      },
    };
  }

  // lit phones held up in the crowd: more of them, and brighter, in the quiet parts of a track
  function phones(people) {
    const geo = new THREE.InstancedBufferGeometry(), at = new Float32Array(people.length * 4);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    people.forEach((p, i) => at.set([p.x + 16, -230 + 196 + Math.random() * 14, p.z + 8, Math.random()], i * 4));
    geo.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, uniforms: { rhythm: u.rhythm, amount: { value: 0 } },
      vertexShader: `attribute vec4 at; uniform vec4 rhythm; uniform float amount; varying vec2 q; varying float glow;
        void main() {
          vec4 mv = modelViewMatrix * vec4(at.xyz + vec3(7.0 * (rhythm.x * at.w + rhythm.y * (1.0 - at.w)), 0.0, 0.0), 1.0);
          q = position.xy; glow = smoothstep(at.w - 0.15, at.w + 0.05, amount); mv.xy += q * length(modelViewMatrix[0].xyz) * 17.0 * step(0.001, glow); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec2 q; varying float glow;
        void main() {
          float r = dot(q, q); if (r > 1.0) discard;
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * glow * (1.6 * smoothstep(0.05, 0.01, r) + 0.22 * (1.0 - r) * (1.0 - r)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 2; parent.add(mesh);
    return mesh;
  }

  const people = hall(1400);
  const near = section(people.slice(0, 240), detailed, -230), far = section(people.slice(240), simple, -230), sections = [near, far];
  const lights = phones(people.filter((p, i) => i > 30 && i % 17 === 0));
  return {
    near, far,
    // skip every section that is completely outside the picture (no frustum: show everything)
    cull(frustum) {
      for (const s of sections) s.show(!frustum || frustum.intersectsBox(s.box));
      lights.visible = !frustum || frustum.intersectsBox(near.box) || frustum.intersectsBox(far.box);
    },
    vipSet(count, inside, lookAt) {
      const guests = [];
      for (let tries = 0; guests.length < count && tries < 20000; tries++) {
        const p = inside();
        if (!p || guests.some(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 46 * 46)) continue;
        guests.push({ ...p, yaw: Math.atan2(lookAt.x - p.x, lookAt.z - p.z) });
      }
      const group = section(guests, detailed, -100);
      group.grp.visible = false; group.people = guests; sections.push(group);
      return group;
    },
    update(t, beat, env, pulse, hue, on, hop) {
      const angle = beat * Math.PI * 0.5, height = 24 * (0.15 + env);
      u.rhythm.value.set(Math.cos(t * 2.2), Math.sin(t * 2.2), Math.cos(angle) * height, Math.sin(angle) * height);
      u.wash.value.setHSL(hue, 0.9, on ? 0.035 + env * 0.06 + pulse * 0.28 : 0);
      u.clap.value = 11 * Math.abs(Math.sin(beat * Math.PI)) * (0.2 + env);
      u.hop.value = hop;
      if (rig) { near.shine(rig.pools, rig.poolLight); far.shine(rig.pools, rig.poolLight); }
      lights.material.uniforms.amount.value = on ? Math.min(1, 1.25 - env) : 0;
    },
  };
}
