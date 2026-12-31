import * as THREE from 'three';

export interface Ps1RendererOptions {
  canvas: HTMLCanvasElement;
  internalWidth?: number;
  internalHeight?: number;
  ditherStrength?: number;
  colorLevels?: number;
}

const DITHER_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DITHER_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uDitherStrength;
uniform float uColorLevels;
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

void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  // RenderTarget stores linear values; encode to sRGB before PS1 Bayer dither & quantization
  vec3 linear = clamp(texel.rgb, 0.0, 1.0);
  vec3 srgb = mix(linear * 12.92, 1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), linear));
  vec2 px = floor(vUv * uResolution);
  float threshold = bayer4x4(px) * uDitherStrength;
  vec3 color = srgb + threshold / uColorLevels;
  color = floor(clamp(color, 0.0, 1.0) * uColorLevels + 0.5) / uColorLevels;
  gl_FragColor = vec4(color, texel.a);
}
`;

export class Ps1Renderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly width: number;
  public readonly height: number;

  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postMaterial: THREE.ShaderMaterial;
  private readonly quadGeo: THREE.PlaneGeometry;

  constructor(options: Ps1RendererOptions) {
    this.width = options.internalWidth ?? 270;
    this.height = options.internalHeight ?? 480;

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

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: DITHER_VERT,
      fragmentShader: DITHER_FRAG,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uDitherStrength: { value: options.ditherStrength ?? 0.65 },
        uColorLevels: { value: options.colorLevels ?? 31.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(this.quadGeo, this.postMaterial);
    this.postScene.add(quad);
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  public setDither(strength: number, colorLevels = 31): void {
    this.postMaterial.uniforms.uDitherStrength!.value = strength;
    this.postMaterial.uniforms.uColorLevels!.value = colorLevels;
  }

  public dispose(): void {
    this.quadGeo.dispose();
    this.postMaterial.dispose();
    this.renderTarget.dispose();
    this.renderer.dispose();
  }
}
