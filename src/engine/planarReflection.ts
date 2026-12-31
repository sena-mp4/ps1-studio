import * as THREE from 'three';

export interface PlanarReflectionOptions {
  /** World Y height of the horizontal mirror plane */
  planeY?: number;
  width?: number;
  height?: number;
  /** Low-res render target dimensions matching PS1 internal budget */
  rtWidth?: number;
  rtHeight?: number;
  tintColor?: THREE.ColorRepresentation;
  /** Subtle wave UV distortion amplitude */
  waveStrength?: number;
  /** Base reflectivity mixed with Fresnel edge boost */
  reflectivity?: number;
  opacity?: number;
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
  /** Hide specific meshes during reflection pass (e.g. mirror itself) */
  ignore?: THREE.Object3D[];
}

export interface PlanarReflectionSurface {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly renderTarget: THREE.WebGLRenderTarget;
  /** Call once before the main render pass so reflections mirror exact scene state */
  updateReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    timeSec: number,
  ): void;
  setPlaneY(y: number): void;
  dispose(): void;
}

const REFL_VERT = /* glsl */ `
uniform mat4 uTextureMatrix;
uniform float uTimeSec;
uniform float uWaveAmp;

varying vec4 vProjUv;
varying vec3 vWorldPos;
varying float vFogDepth;

void main() {
  vec3 pos = position;
  // Subtle physical wave ripples across floating water mirror surface
  float w = sin(pos.x * 5.2 + uTimeSec * 2.8) * cos(pos.y * 4.7 - uTimeSec * 2.2) * uWaveAmp;
  pos.z += w;

  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vProjUv = uTextureMatrix * wp;
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const REFL_FRAG = /* glsl */ `
uniform sampler2D tReflection;
uniform vec3 uTint;
uniform float uWaveStrength;
uniform float uReflectivity;
uniform float uOpacity;
uniform float uTimeSec;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec4 vProjUv;
varying vec3 vWorldPos;
varying float vFogDepth;

void main() {
  vec2 uv = vProjUv.xy / max(0.0001, vProjUv.w);

  // Dual-phase animated flow ripple distortion
  float r1 = sin(vWorldPos.x * 9.5 + uTimeSec * 3.1 + vWorldPos.z * 4.2);
  float r2 = cos(vWorldPos.z * 11.2 - uTimeSec * 2.6 - vWorldPos.x * 3.4);
  vec2 distort = vec2(r1, r2) * uWaveStrength;
  uv = clamp(uv + distort, 0.002, 0.998);

  vec3 refl = texture2D(tReflection, uv).rgb;
  vec3 vDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(abs(vDir.y), 0.0, 1.0), 2.4);

  // Shimmering specular water glints near crests
  float glint = pow(max(0.0, r1 * r2), 6.0) * 0.24;
  vec3 col = mix(uTint * 0.65, refl * 1.18, clamp(uReflectivity + fresnel * 0.45, 0.15, 0.96));
  col += vec3(0.62, 0.84, 0.96) * (fresnel * 0.26 + glint);

  // Subtle exponential fog match
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(col, uOpacity);
}
`;

/**
 * Real deterministic planar reflection surface (low-res PS1 render target)
 * powering the floating water mirror in Beat 8 and muddy reflective storm puddles.
 */
export function createPlanarReflectionSurface(
  options: PlanarReflectionOptions = {},
): PlanarReflectionSurface {
  const {
    planeY = 0,
    width = 1.4,
    height = 1.4,
    rtWidth = 180,
    rtHeight = 320,
    tintColor = 0x1a3f5c,
    waveStrength = 0.014,
    reflectivity = 0.68,
    opacity = 0.92,
    fogColor = 0x161f2b,
    fogDensity = 0.055,
    ignore = [],
  } = options;

  const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });

  const texMatrix = new THREE.Matrix4();
  const geo = new THREE.PlaneGeometry(width, height, 18, 18);
  const material = new THREE.ShaderMaterial({
    vertexShader: REFL_VERT,
    fragmentShader: REFL_FRAG,
    transparent: opacity < 0.99,
    depthWrite: true,
    uniforms: {
      tReflection: { value: renderTarget.texture },
      uTextureMatrix: { value: texMatrix },
      uTint: { value: new THREE.Color(tintColor) },
      uWaveStrength: { value: waveStrength },
      uWaveAmp: { value: 0.014 },
      uReflectivity: { value: reflectivity },
      uOpacity: { value: opacity },
      uTimeSec: { value: 0 },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogDensity: { value: fogDensity },
    },
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = planeY;
  mesh.name = 'planar_reflection_surface';

  const virtualCam = new THREE.PerspectiveCamera();
  const targetVec = new THREE.Vector3();
  const camWorldPos = new THREE.Vector3();
  const camLookDir = new THREE.Vector3();
  const mirrorPos = new THREE.Vector3();
  const mirrorTarget = new THREE.Vector3();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
  const savedClip = new THREE.Plane();

  const updateReflection = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    timeSec: number,
  ): void => {
    material.uniforms.uTimeSec!.value = timeSec;
    if (!mesh.visible) return;

    camera.updateMatrixWorld(true);
    mesh.updateMatrixWorld(true);

    const surfaceY = mesh.getWorldPosition(mirrorPos).y;
    camera.getWorldPosition(camWorldPos);
    camera.getWorldDirection(camLookDir);

    // Skip reflection pass if camera is beneath the plane
    if (camWorldPos.y <= surfaceY + 0.01) return;

    // Mirror camera position & look target across horizontal plane y = surfaceY
    virtualCam.copy(camera);
    virtualCam.position.set(camWorldPos.x, 2 * surfaceY - camWorldPos.y, camWorldPos.z);

    targetVec.copy(camWorldPos).add(camLookDir);
    mirrorTarget.set(targetVec.x, 2 * surfaceY - targetVec.y, targetVec.z);

    // Flip up vector horizontally mirrored for crisp reflection projection
    virtualCam.up.set(0, 1, 0);
    virtualCam.lookAt(mirrorTarget);
    virtualCam.updateMatrixWorld(true);
    virtualCam.updateProjectionMatrix();

    // Build projective UV matrix mapping world positions into mirrored camera space
    texMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    texMatrix.multiply(virtualCam.projectionMatrix);
    texMatrix.multiply(virtualCam.matrixWorldInverse);

    // Temporarily hide self + ignored objects during mirrored capture
    const prevVis = mesh.visible;
    mesh.visible = false;
    const prevIgnoreVis = ignore.map((o) => o.visible);
    for (const o of ignore) o.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadow = renderer.shadowMap.autoUpdate;
    const prevClipping = renderer.localClippingEnabled;
    const prevPlanes = renderer.clippingPlanes;

    // Clip geometry strictly below the water plane so ground doesn't block reflection
    clipPlane.set(new THREE.Vector3(0, 1, 0), -surfaceY + 0.02);
    savedClip.copy(clipPlane);

    renderer.shadowMap.autoUpdate = false;
    renderer.localClippingEnabled = false;
    renderer.clippingPlanes = [savedClip];
    renderer.autoClear = true;
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(scene, virtualCam);

    // Restore renderer state cleanly
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevPlanes;
    renderer.localClippingEnabled = prevClipping;
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.autoUpdate = prevShadow;

    mesh.visible = prevVis;
    for (let i = 0; i < ignore.length; i++) {
      ignore[i]!.visible = prevIgnoreVis[i]!;
    }
  };

  const setPlaneY = (y: number): void => {
    mesh.position.y = y;
  };

  const dispose = (): void => {
    geo.dispose();
    material.dispose();
    renderTarget.dispose();
  };

  return { mesh, material, renderTarget, updateReflection, setPlaneY, dispose };
}
