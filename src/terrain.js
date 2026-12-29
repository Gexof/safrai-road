import * as THREE from "three";

// خامات أرض متكررة من غير فواصل، متسقّطة بإحداثيات العالم (مفيش مطّ على المنحدرات)
function ground(base, dots, size = [1, 4]) {
  const n = 512, c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * n, y = Math.random() * n,
      r = size[0] + Math.random() ** 3 * size[1];
    g.fillStyle = dots[(Math.random() * dots.length) | 0];
    g.globalAlpha = 0.25 + Math.random() * 0.5;
    for (const ox of [-n, 0, n])
      for (const oy of [-n, 0, n]) {
        if (x + ox < -r || x + ox > n + r || y + oy < -r || y + oy > n + r) continue;
        g.beginPath();
        g.ellipse(x + ox, y + oy, r, r * 0.6, i, 0, 6.3);
        g.fill();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// بيقسّم الأرض مربعات عشان اللي مش باين ما يترسمش
function tiles(mesh, tracks, material) {
  const src = mesh.geometry.attributes, seg = mesh.geometry.parameters.widthSegments,
    w = seg + 1, step = 50, list = [];
  const near = (x, z) => {
    let d = 1e9;
    for (const line of tracks)
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z));
      }
    return Math.max(0, Math.min(1, (6 - d) / 3));
  };
  for (let y0 = 0; y0 < seg; y0 += step)
    for (let x0 = 0; x0 < seg; x0 += step) {
      const nx = Math.min(step, seg - x0), ny = Math.min(step, seg - y0),
        pos = [], nor = [], trk = [], ix = [];
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const k = (y0 + j) * w + x0 + i;
          const x = src.position.getX(k), z = src.position.getZ(k);
          pos.push(x, src.position.getY(k), z);
          nor.push(src.normal.getX(k), src.normal.getY(k), src.normal.getZ(k));
          trk.push(near(x, z));
        }
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i, b = a + nx + 1;
          ix.push(a, b, a + 1, b, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("track", new THREE.Float32BufferAttribute(trk, 1));
      g.setIndex(ix);
      g.computeBoundingSphere();
      const tile = new THREE.Mesh(g, material);
      tile.receiveShadow = true;
      mesh.parent.add(tile);
      list.push(tile);
    }
  mesh.visible = false; // يفضل للفيزياء بس
  return {
    update(camera) {
      for (const t of list) {
        const c = t.geometry.boundingSphere;
        t.visible = Math.hypot(c.center.x - camera.position.x, c.center.z - camera.position.z) - c.radius < 750;
      }
    },
  };
}

export function applyTerrain(mesh, tracks) {
  const tex = {
    tGrass: ground("#5b7033", ["#6f8a3a", "#465a26", "#8b9148", "#3c4d22"]),
    tDirt: ground("#7a6344", ["#94795a", "#5c4a33", "#a08c68", "#6d6a3a"]),
    tRock: ground("#7d766b", ["#8a8378", "#6a645b", "#958e83", "#5e594f"], [1, 5]),
    tSand: ground("#cdb27e", ["#ddc596", "#b89c6a", "#e6d3a8"]),
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    for (const k in tex) s.uniforms[k] = { value: tex[k] };
    s.vertexShader = "attribute float track; varying float vTrack; varying vec3 vPos; varying vec3 vNor;\n" + s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvPos = position; vNor = normal; vTrack = track;",
    );
    s.fragmentShader =
      `uniform sampler2D tGrass, tDirt, tRock, tSand; varying vec3 vPos; varying vec3 vNor; varying float vTrack;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + 1.0), f.x), f.y); }
      // عينتين بمقاسين مختلفين عشان التكرار ما يبانش
      vec3 two(sampler2D t, vec2 p){ return mix(texture2D(t, p / 5.0).rgb, texture2D(t, p / 37.0).rgb, 0.4); }
      ` +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `vec3 n = normalize(vNor);
        float patchy = noise(vPos.xz * 0.035) * 0.7 + noise(vPos.xz * 0.17) * 0.3;
        vec3 col = two(tGrass, vPos.xz);
        col = mix(col, two(tDirt, vPos.xz), smoothstep(0.55, 0.75, patchy));
        vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
        vec3 rock = two(tRock, vPos.zy) * w.x + two(tRock, vPos.xz) * w.y + two(tRock, vPos.xy) * w.z;
        float slope = 1.0 - n.y;
        col = mix(col, rock, max(smoothstep(0.1, 0.26, slope + (patchy - 0.5) * 0.12 + smoothstep(20.0, 60.0, vPos.y) * 0.06), smoothstep(48.0, 62.0, vPos.y + patchy * 8.0)));
        vec3 snow = vec3(0.74, 0.77, 0.82) * (0.72 + 0.4 * two(tRock, vPos.xz * 1.7).g + 0.18 * noise(vPos.xz * 0.6));
        float drift = noise(vPos.xz * 0.09) * 0.65 + noise(vPos.xz * 0.31) * 0.35; // صخر باين من تحت التلج
        col = mix(col, snow, smoothstep(64.0, 72.0, vPos.y + patchy * 8.0) * (1.0 - smoothstep(0.2, 0.4, slope)) * smoothstep(0.24, 0.5, drift));
        col = mix(two(tSand, vPos.xz), col, smoothstep(0.9, 2.4 + 1.0 * smoothstep(-70.0, -130.0, vPos.x), vPos.y + (patchy - 0.5)));
        col *= 0.85 + 0.3 * noise(vPos.xz * 0.008);
        col = mix(col, two(tDirt, vPos.xz) * 1.15, vTrack * smoothstep(0.2, 0.7, vTrack + patchy - 0.4));
        // تنويع على كذا مقاس، وبقع تراب ناشف بين العشب
        float big = noise(vPos.xz * 0.021 + 11.0), mid = noise(vPos.xz * 0.11 + 3.0), fine = noise(vPos.xz * 1.6);
        float grassy = (1.0 - smoothstep(0.1, 0.25, slope)) * smoothstep(1.8, 3.0, vPos.y) * (1.0 - smoothstep(45.0, 60.0, vPos.y));
        col = mix(col, col * vec3(1.28, 1.08, 0.66), smoothstep(0.45, 0.75, big) * grassy);
        col = mix(col, two(tDirt, vPos.xz * 2.3) * vec3(1.15, 1.02, 0.85), smoothstep(0.62, 0.8, mid * 0.7 + fine * 0.3) * grassy * 0.85);
        col *= 0.84 + 0.2 * mid + 0.14 * fine;
        // الصحرا: رمل وحصى، وصخر غامق على التلال، وطبقات في الهضاب
        float desert = 1.0 - smoothstep(330.0, 470.0, distance(vPos.xz, vec2(700.0, 830.0)));
        float range = smoothstep(900.0, 1000.0, vPos.x) * smoothstep(300.0, 450.0, vPos.z);
        desert = max(desert, range);
        if (desert > 0.0) {
          float g = dot(two(tSand, vPos.xz * 1.6), vec3(0.333));
          float blot = noise(vPos.xz * 0.045) * 0.65 + noise(vPos.xz * 0.21) * 0.35;
          vec3 sand = vec3(0.40, 0.24, 0.12) * (0.55 + g);
          sand = mix(sand, vec3(0.17, 0.11, 0.07) * (0.6 + g), smoothstep(0.52, 0.68, blot));
          sand = mix(sand, vec3(0.55, 0.40, 0.24), smoothstep(0.6, 0.8, noise(vPos.xz * 0.012 + 4.0)));
          float gravel = noise(vPos.xz * 2.7);
          sand *= 0.78 + 0.44 * gravel;
          float strata = noise(vec2(vPos.y * 0.33, vPos.x * 0.004));
          vec3 stone = mix(vec3(0.12, 0.085, 0.065), vec3(0.34, 0.17, 0.09), strata) * (0.6 + rock.g * 1.6);
          sand = mix(sand, stone, smoothstep(0.035, 0.16, slope + (blot - 0.5) * 0.05));
          col = mix(col, sand * 0.66, desert);
        }
        diffuseColor.rgb *= col;`,
      );
  };
  return tiles(mesh, tracks, mat);
}
