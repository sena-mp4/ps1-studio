import * as THREE from 'three';

function makePixelCanvas(size = 64): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to acquire 2D canvas context');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function finalizePs1Texture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic pseudo-random helper for consistent pixel textures. */
function hash2d(x: number, y: number, seed: number): number {
  let n = x * 374761393 + y * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export function createCheckerFloorTexture(
  colorA = '#2f324a',
  colorB = '#23263a',
  tiles = 4,
): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  const step = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  // Subtle PS1 pixel grain
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (hash2d(x, y, 7) > 0.84) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, y, 1, 1);
      } else if (hash2d(x, y, 19) > 0.88) {
        ctx.fillStyle = 'rgba(0,0,0,0.09)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return finalizePs1Texture(canvas, 3, 3);
}

export function createSkyBackdropTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  const bands = ['#16182c', '#1e2240', '#2b2d56', '#3d3363', '#5c3c6b', '#874a6a'];
  const bandH = Math.ceil(size / bands.length);
  for (let i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i]!;
    ctx.fillRect(0, i * bandH, size, bandH);
  }
  // Crisp pixel stars
  for (let i = 0; i < 24; i++) {
    const sx = Math.floor(hash2d(i, 3, 91) * size);
    const sy = Math.floor(hash2d(i, 9, 44) * (size * 0.55));
    ctx.fillStyle = i % 3 === 0 ? '#fff3c4' : '#c7d2fe';
    ctx.fillRect(sx, sy, 1, 1);
  }
  const tex = finalizePs1Texture(canvas, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createNoiseSurfaceTexture(
  baseHex: string,
  accentHex: string,
  seed = 1,
): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, seed);
      if (r > 0.65) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.14) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return finalizePs1Texture(canvas, 1, 1);
}

export function createFabricTexture(baseHex = '#3a6ea5', stripeHex = '#2c5582'): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = stripeHex;
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, 0, 1, size);
  }
  return finalizePs1Texture(canvas, 1, 1);
}

export function createPixelFaceTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  // Warm low-poly skin base
  ctx.fillStyle = '#e7b992';
  ctx.fillRect(0, 0, size, size);

  // Subtle pixel cheek blush
  ctx.fillStyle = '#d98a7c';
  ctx.fillRect(10, 34, 8, 4);
  ctx.fillRect(46, 34, 8, 4);

  // Expressive retro eyes
  ctx.fillStyle = '#181825';
  ctx.fillRect(18, 22, 8, 10);
  ctx.fillRect(38, 22, 8, 10);
  // Eye highlights
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(20, 23, 3, 3);
  ctx.fillRect(40, 23, 3, 3);

  // Eyebrows
  ctx.fillStyle = '#2d1e18';
  ctx.fillRect(16, 16, 11, 3);
  ctx.fillRect(37, 16, 11, 3);

  // Tiny nose block
  ctx.fillStyle = '#d19d74';
  ctx.fillRect(30, 30, 4, 6);

  const tex = finalizePs1Texture(canvas, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createEarthCrustTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  // Retro pixel ocean base
  ctx.fillStyle = '#2b67b3';
  ctx.fillRect(0, 0, size, size);
  // Ocean highlights
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      if (hash2d(x, y, 5) > 0.72) {
        ctx.fillStyle = '#3b82d6';
        ctx.fillRect(x, y, 4, 2);
      }
    }
  }
  // Low-poly blocky continents
  ctx.fillStyle = '#4f9e52';
  ctx.fillRect(6, 10, 18, 16);
  ctx.fillRect(12, 26, 12, 18);
  ctx.fillRect(34, 14, 22, 14);
  ctx.fillRect(40, 28, 16, 16);
  ctx.fillStyle = '#73be5f';
  ctx.fillRect(10, 14, 8, 8);
  ctx.fillRect(38, 18, 10, 6);
  // Polar ice caps
  ctx.fillStyle = '#e6eef7';
  ctx.fillRect(0, 0, size, 6);
  ctx.fillRect(0, size - 6, size, 6);
  return finalizePs1Texture(canvas, 1, 1);
}

/** Gritty distressed dark Y2K leather/canvas jacket texture (64x64 pixel art). */
export function createJacketFabricTexture(baseHex = '#28272e', seamHex = '#3c3a44'): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  // Subtle leather grain & distressed vertical creases
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = hash2d(x, y, 23);
      if (r > 0.88) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, y, 1, 2);
      } else if (r < 0.14) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.fillStyle = seamHex;
  ctx.fillRect(4, 0, 1, size);
  ctx.fillRect(size - 5, 0, 1, size);
  ctx.fillRect(0, 18, size, 1);
  ctx.fillRect(0, 44, size, 1);
  return finalizePs1Texture(canvas, 1, 1);
}

/** Gritty PS1 pixel skin texture with optional ancient blue woad stripes. */
export function createSkinTexture(baseHex = '#d4b49c', woadStripes = false): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, 31);
      if (r > 0.82) {
        ctx.fillStyle = 'rgba(255,240,225,0.08)';
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.16) {
        ctx.fillStyle = 'rgba(70,40,35,0.10)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  if (woadStripes) {
    ctx.fillStyle = '#2d578a';
    ctx.fillRect(8, 12, 48, 4);
    ctx.fillRect(14, 24, 36, 3);
    ctx.fillRect(6, 40, 22, 4);
    ctx.fillRect(36, 42, 22, 4);
    ctx.fillStyle = '#4070a8';
    ctx.fillRect(12, 13, 28, 2);
  }
  return finalizePs1Texture(canvas, 1, 1);
}

/** Layered dark hair strand texture (64x64). */
export function createHairStrandTexture(baseHex = '#19161c', highlightHex = '#383242'): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 2) {
    const r = hash2d(x, 1, 61);
    ctx.fillStyle = r > 0.68 ? highlightHex : r < 0.3 ? '#0e0c10' : baseHex;
    ctx.fillRect(x, 0, 2, size);
    if (r > 0.78) {
      ctx.fillStyle = 'rgba(180,175,205,0.18)';
      ctx.fillRect(x, 10 + Math.floor(r * 16), 1, 14);
    }
  }
  return finalizePs1Texture(canvas, 1, 1);
}

/** Weathered mossy sandstone monolith texture (128x128). */
export function createSandstoneMossTexture(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = '#6f6c58';
  ctx.fillRect(0, 0, size, size);
  // Horizontal sedimentary rock strata
  for (let y = 0; y < size; y += 3) {
    const v = hash2d(1, y, 71);
    ctx.fillStyle = v > 0.6 ? '#7e7962' : v < 0.3 ? '#5a5847' : '#6f6c58';
    ctx.fillRect(0, y, size, 3);
  }
  // Pitted lichen & noise
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, 73);
      if (r > 0.88) {
        ctx.fillStyle = '#505b3c'; // damp moss
        ctx.fillRect(x, y, 3, 2);
      } else if (r < 0.09) {
        ctx.fillStyle = '#3b3930'; // dark crevice pit
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  // Vertical fissure cracks
  ctx.fillStyle = '#2d2c24';
  for (let i = 0; i < 4; i++) {
    let cx = Math.floor(hash2d(i, 2, 79) * size);
    for (let y = 0; y < size; y += 4) {
      ctx.fillRect(cx, y, 1, 4);
      cx = (cx + (hash2d(cx, y, 83) > 0.5 ? 1 : -1) + size) % size;
    }
  }
  return finalizePs1Texture(canvas, 1, 2);
}

/** Gnarled dark oak bark texture (64x64). */
export function createOakBarkTexture(baseHex = '#3c2a1c'): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 2) {
    const r = hash2d(x, 3, 101);
    ctx.fillStyle = r > 0.65 ? '#523a26' : r < 0.35 ? '#261a11' : baseHex;
    ctx.fillRect(x, 0, 2, size);
  }
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 6) {
      if (hash2d(x, y, 103) > 0.7) {
        ctx.fillStyle = '#1b120b';
        ctx.fillRect(x, y, 2, 6);
      }
    }
  }
  return finalizePs1Texture(canvas, 2, 2);
}

/** RE4 wet mud & puddle ground texture (128x128). */
export function createWetMudTexture(tint: 'sepia' | 'storm' = 'sepia', repeat = 6): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = tint === 'sepia' ? '#3d392b' : '#262b30';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, tint === 'sepia' ? 127 : 131);
      if (r > 0.76) {
        ctx.fillStyle = tint === 'sepia' ? '#4d4834' : '#323940';
        ctx.fillRect(x, y, 3, 2);
      } else if (r < 0.22) {
        ctx.fillStyle = tint === 'sepia' ? '#2c291f' : '#1b1f24';
        ctx.fillRect(x, y, 3, 2);
      } else if (r > 0.45 && r < 0.5) {
        // damp specular mud puddle patch
        ctx.fillStyle = tint === 'sepia' ? '#585848' : '#3b4a59';
        ctx.fillRect(x, y, 4, 2);
      }
    }
  }
  return finalizePs1Texture(canvas, repeat, repeat);
}

/** Rusted iron / weathered trailer sheet metal texture (64x64). */
export function createRustedMetalTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = '#5a6066';
  ctx.fillRect(0, 0, size, size);
  // Corrugated ribs
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = '#484d52';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = '#6d747b';
    ctx.fillRect(x + 2, 0, 1, size);
  }
  // Rust streaks
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, 149);
      if (r > 0.84) {
        ctx.fillStyle = '#6e4228';
        ctx.fillRect(x, y, 2, 4);
      } else if (r < 0.12) {
        ctx.fillStyle = '#33363a';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return finalizePs1Texture(canvas, 2, 1);
}

/** Grainy wood planks texture for barrels, crates, stakes, and trailer trim (64x64). */
export function createWoodPlankTexture(baseHex = '#59422b'): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = '#2b1e12';
    ctx.fillRect(0, y, size, 1);
    for (let x = 0; x < size; x += 2) {
      const r = hash2d(x, y, 163);
      if (r > 0.6) {
        ctx.fillStyle = 'rgba(255,220,180,0.08)';
        ctx.fillRect(x, y + 2, 4, 1);
      } else if (r < 0.25) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x, y + 7, 5, 1);
      }
    }
  }
  return finalizePs1Texture(canvas, 1, 1);
}
