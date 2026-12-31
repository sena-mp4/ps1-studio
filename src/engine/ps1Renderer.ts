import * as THREE from 'three';

export type ColorGradePreset = 'neutral' | 're4-sepia' | 'starry-diorama' | 're4-storm';

export interface CrtShaderOptions {
  enabled?: boolean;
  curvature?: number;
  scanlineStrength?: number;
  vignetteStrength?: number;
  bezelSize?: number;
}

export interface Ps1RendererOptions {
  canvas: HTMLCanvasElement;
  internalWidth?: number;
  internalHeight?: number;
  ditherStrength?: number;
  colorLevels?: number;
  bloomThreshold?: number;
  bloomIntensity?: number;
  crt?: CrtShaderOptions;
}

const PASS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Pre-CRT selective bright-extract pass (campfire embers, lightning, amber lamp, red console switch, obsidian glint)
const BLOOM_EXTRACT_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uThreshold;
varying vec2 vUv;

void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float knee = 0.14;
  float soft = clamp((luma - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
  soft = soft * soft * (3.0 - 2.0 * soft);
  float contrib = max(soft, step(uThreshold + knee, luma));
  gl_FragColor = vec4(c * contrib, 1.0);
}
`;

// Lightweight separable 5-tap Gaussian blur for silky retro CRT halation/bloom
const BLOOM_BLUR_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexelStep;
varying vec2 vUv;

void main() {
  vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
  sum += texture2D(tInput, vUv + uTexelStep * 1.384615).rgb * 0.316216;
  sum += texture2D(tInput, vUv - uTexelStep * 1.384615).rgb * 0.316216;
  sum += texture2D(tInput, vUv + uTexelStep * 3.230769).rgb * 0.070270;
  sum += texture2D(tInput, vUv - uTexelStep * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const DITHER_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform vec2 uResolution;
uniform float uDitherStrength;
uniform float uColorLevels;
uniform float uBloomIntensity;
uniform float uCrtEnabled;
uniform float uCrtCurvature;
uniform float uScanlineStrength;
uniform float uVignetteStrength;
uniform float uBezelSize;
uniform vec3 uGradeTint;
uniform vec3 uGradeLift;
uniform float uGradeContrast;
uniform float uGlitchAmount;
uniform float uTimeSec;
varying vec2 vUv;

float bayer4x4(vec2 pos) {
  int x = int(mod(pos.x, 4.0));
  int y = int(mod(pos.y, 4.0));
  int idx = x + y * 4;
  float m[16];
  m[0] = 0.0;  m[1] = 8.0;  m[2] = 2.0;  m[3] = 10.0;
  m[4] = 12.0; m[5] = 4.0;  m[6] = 14.0; m[7] = 6.0;
  m[8] = 3.0;  m[9] = 11.0; m[10] = 1.0; m[11] = 9.0;
  m[12] = 15.0; m[13] = 7.0; m[14] = 13.0; m[15] = 5.0;
  for (int i = 0; i < 16; i++) {
    if (i == idx) return (m[i] / 16.0) - 0.5;
  }
  return 0.0;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 applyCrtCurve(vec2 uv, float curvature) {
  vec2 centered = uv * 2.0 - 1.0;
  vec2 offset = centered.yx * centered.yx * curvature;
  centered += centered * offset;
  return centered * 0.5 + 0.5;
}

float roundedBoxMask(vec2 uv, float bezel, float cornerRadius) {
  vec2 q = abs(uv - 0.5) - (0.5 - bezel - cornerRadius);
  float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cornerRadius;
  return 1.0 - smoothstep(-0.004, 0.006, dist);
}

void main() {
  vec2 sampleUv = vUv;
  float crtMask = 1.0;

  if (uCrtEnabled > 0.5) {
    vec2 scaled = (vUv - 0.5) * (1.0 + uBezelSize * 2.0) + 0.5;
    sampleUv = applyCrtCurve(scaled, uCrtCurvature);
    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      gl_FragColor = vec4(0.015, 0.015, 0.02, 1.0);
      return;
    }
    crtMask = roundedBoxMask(sampleUv, 0.004, 0.042);
  }

  if (uGlitchAmount > 0.01) {
    float band = floor(sampleUv.y * 32.0);
    float jitter = (hash12(vec2(band, floor(uTimeSec * 24.0))) - 0.5) * 0.09 * uGlitchAmount;
    sampleUv.x = clamp(sampleUv.x + jitter, 0.0, 1.0);
  }

  // Combine crisp scene sample with soft pre-CRT bloom halation
  vec3 baseLin = clamp(texture2D(tDiffuse, sampleUv).rgb, 0.0, 1.0);
  vec3 bloomLin = texture2D(tBloom, sampleUv).rgb * uBloomIntensity;
  vec3 linear = clamp(baseLin + bloomLin, 0.0, 1.0);

  vec3 srgb = mix(
    linear * 12.92,
    1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), linear)
  );

  // Per-stage subtle color grading
  srgb = (srgb - 0.5) * uGradeContrast + 0.5;
  srgb = clamp(srgb * uGradeTint + uGradeLift, 0.0, 1.0);

  if (uGlitchAmount > 0.01) {
    float snow = hash12(floor(sampleUv * uResolution) + vec2(uTimeSec * 71.0, uTimeSec * 19.0));
    srgb = mix(srgb, vec3(snow * 0.92), uGlitchAmount * 0.52);
  }

  // Crisp PS1 Bayer 4x4 ordered dithering & color quantization
  vec2 px = floor(sampleUv * uResolution);
  float threshold = bayer4x4(px) * uDitherStrength;
  vec3 color = srgb + threshold / uColorLevels;
  color = floor(clamp(color, 0.0, 1.0) * uColorLevels + 0.5) / uColorLevels;

  if (uCrtEnabled > 0.5) {
    float scan = sin(sampleUv.y * uResolution.y * 3.14159265);
    float scanMod = 1.0 - uScanlineStrength * (0.5 + 0.5 * scan);
    color *= scanMod;

    vec2 vigUv = sampleUv * 2.0 - 1.0;
    float vig = 1.0 - dot(vigUv * vec2(0.88, 0.72), vigUv * vec2(0.88, 0.72)) * uVignetteStrength;
    color *= clamp(vig, 0.54, 1.0);

    vec3 bezelColor = vec3(0.015, 0.015, 0.02);
    color = mix(bezelColor, color, crtMask);
  }

  gl_FragColor = vec4(color, 1.0);
}
`;

const GRADE_PRESETS: Record<
  ColorGradePreset,
  { tint: [number, number, number]; lift: [number, number, number]; contrast: number }
> = {
  neutral: { tint: [1.0, 1.0, 1.0], lift: [0.0, 0.0, 0.0], contrast: 1.0 },
  're4-sepia': { tint: [1.02, 1.0, 0.89], lift: [0.018, 0.018, 0.008], contrast: 1.06 },
  'starry-diorama': { tint: [0.95, 0.99, 1.08], lift: [0.0, 0.006, 0.024], contrast: 1.09 },
  're4-storm': { tint: [0.9, 0.96, 1.09], lift: [0.0, 0.012, 0.028], contrast: 1.12 },
};

export class Ps1Renderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly width: number;
  public readonly height: number;

  private readonly bloomRtA: THREE.WebGLRenderTarget;
  private readonly bloomRtB: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly quad: THREE.Mesh;
  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly extractMat: THREE.ShaderMaterial;
  private readonly blurHMat: THREE.ShaderMaterial;
  private readonly blurVMat: THREE.ShaderMaterial;
  private readonly postMaterial: THREE.ShaderMaterial;

  constructor(options: Ps1RendererOptions) {
    this.width = options.internalWidth ?? 270;
    this.height = options.internalHeight ?? 480;
    const crt = options.crt ?? {};

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: false,
      powerPreference: 'default',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;

    this.renderTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });

    // Half-resolution bloom buffers for creamy glowing lamps, lightning & embers
    const bw = Math.max(64, Math.floor(this.width * 0.5));
    const bh = Math.max(64, Math.floor(this.height * 0.5));
    const bloomParams: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    };
    this.bloomRtA = new THREE.WebGLRenderTarget(bw, bh, bloomParams);
    this.bloomRtB = new THREE.WebGLRenderTarget(bw, bh, bloomParams);

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.extractMat = new THREE.ShaderMaterial({
      vertexShader: PASS_VERT,
      fragmentShader: BLOOM_EXTRACT_FRAG,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uThreshold: { value: options.bloomThreshold ?? 0.66 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blurHMat = new THREE.ShaderMaterial({
      vertexShader: PASS_VERT,
      fragmentShader: BLOOM_BLUR_FRAG,
      uniforms: {
        tInput: { value: this.bloomRtA.texture },
        uTexelStep: { value: new THREE.Vector2(1.5 / bw, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blurVMat = new THREE.ShaderMaterial({
      vertexShader: PASS_VERT,
      fragmentShader: BLOOM_BLUR_FRAG,
      uniforms: {
        tInput: { value: this.bloomRtB.texture },
        uTexelStep: { value: new THREE.Vector2(0, 1.5 / bh) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: PASS_VERT,
      fragmentShader: DITHER_FRAG,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        tBloom: { value: this.bloomRtA.texture },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uDitherStrength: { value: options.ditherStrength ?? 0.5 },
        uColorLevels: { value: options.colorLevels ?? 31.0 },
        uBloomIntensity: { value: options.bloomIntensity ?? 0.36 },
        uCrtEnabled: { value: crt.enabled ? 1.0 : 0.0 },
        uCrtCurvature: { value: crt.curvature ?? 0.022 },
        uScanlineStrength: { value: crt.scanlineStrength ?? 0.11 },
        uVignetteStrength: { value: crt.vignetteStrength ?? 0.28 },
        uBezelSize: { value: crt.bezelSize ?? 0.015 },
        uGradeTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
        uGradeLift: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
        uGradeContrast: { value: 1.0 },
        uGlitchAmount: { value: 0.0 },
        uTimeSec: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new THREE.Mesh(this.quadGeo, this.postMaterial);
    this.postScene.add(this.quad);
  }

  public setCrt(options: CrtShaderOptions): void {
    if (options.enabled !== undefined) {
      this.postMaterial.uniforms.uCrtEnabled!.value = options.enabled ? 1.0 : 0.0;
    }
    if (options.curvature !== undefined) {
      this.postMaterial.uniforms.uCrtCurvature!.value = options.curvature;
    }
    if (options.scanlineStrength !== undefined) {
      this.postMaterial.uniforms.uScanlineStrength!.value = options.scanlineStrength;
    }
    if (options.vignetteStrength !== undefined) {
      this.postMaterial.uniforms.uVignetteStrength!.value = options.vignetteStrength;
    }
    if (options.bezelSize !== undefined) {
      this.postMaterial.uniforms.uBezelSize!.value = options.bezelSize;
    }
  }

  public setBloom(intensity: number, threshold = 0.66): void {
    this.postMaterial.uniforms.uBloomIntensity!.value = Math.max(0, Math.min(1.2, intensity));
    this.extractMat.uniforms.uThreshold!.value = Math.max(0.15, Math.min(0.98, threshold));
  }

  public setColorGrade(preset: ColorGradePreset): void {
    const p = GRADE_PRESETS[preset] ?? GRADE_PRESETS.neutral;
    (this.postMaterial.uniforms.uGradeTint!.value as THREE.Vector3).set(p.tint[0], p.tint[1], p.tint[2]);
    (this.postMaterial.uniforms.uGradeLift!.value as THREE.Vector3).set(p.lift[0], p.lift[1], p.lift[2]);
    this.postMaterial.uniforms.uGradeContrast!.value = p.contrast;
  }

  public setGlitch(amount: number, timeSec = 0): void {
    this.postMaterial.uniforms.uGlitchAmount!.value = Math.max(0, Math.min(1, amount));
    this.postMaterial.uniforms.uTimeSec!.value = timeSec;
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    // 1) Main PS1 low-res render
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(scene, camera);

    // 2) Pre-CRT selective Bloom (Extract -> Blur H -> Blur V -> composite)
    if ((this.postMaterial.uniforms.uBloomIntensity!.value as number) > 0.005) {
      this.quad.material = this.extractMat;
      this.renderer.setRenderTarget(this.bloomRtA);
      this.renderer.render(this.postScene, this.postCamera);

      this.quad.material = this.blurHMat;
      this.renderer.setRenderTarget(this.bloomRtB);
      this.renderer.render(this.postScene, this.postCamera);

      this.quad.material = this.blurVMat;
      this.renderer.setRenderTarget(this.bloomRtA);
      this.renderer.render(this.postScene, this.postCamera);
    }

    // 3) Final composite + Bayer 4x4 dithering + Light CRT bezel & scanlines
    this.quad.material = this.postMaterial;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  public setDither(strength: number, colorLevels = 31): void {
    this.postMaterial.uniforms.uDitherStrength!.value = strength;
    this.postMaterial.uniforms.uColorLevels!.value = colorLevels;
  }

  public dispose(): void {
    this.quadGeo.dispose();
    this.extractMat.dispose();
    this.blurHMat.dispose();
    this.blurVMat.dispose();
    this.postMaterial.dispose();
    this.bloomRtA.dispose();
    this.bloomRtB.dispose();
    this.renderTarget.dispose();
    this.renderer.dispose();
  }
}
