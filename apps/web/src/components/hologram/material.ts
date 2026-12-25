import { AdditiveBlending, Color, FrontSide, ShaderMaterial } from 'three';

const vertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vV = normalize(-mv.xyz);
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulse;
  uniform float uSelected;
  uniform float uOpacity;
  uniform float uScan;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float lines = pow(0.5 + 0.5 * sin(vW.y * 140.0 - uTime * 2.4), 10.0) * uScan;
    float sweepY = mod(uTime * 0.32, 2.6) - 0.4;
    float beam = exp(-pow((vW.y - sweepY) * 9.0, 2.0)) * uScan;
    float pulse = uPulse * (0.5 + 0.5 * sin(uTime * 4.2));
    float k = uIntensity * (1.0 + 0.7 * pulse) + uSelected * 0.9;
    vec3 col = uColor * (0.16 + fres * 1.5 + lines * 0.22 + beam * 0.8) * k;
    float a = clamp((0.06 + fres * 0.8 + lines * 0.1 + beam * 0.45) * k * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col, a);
  }
`;

export interface HoloUniforms {
  uColor: { value: Color };
  uTime: { value: number };
  uIntensity: { value: number };
  uPulse: { value: number };
  uSelected: { value: number };
  uOpacity: { value: number };
  uScan: { value: number };
}

/** Material translúcido com fresnel + scanlines animadas (aditivo, sem escrita de profundidade). */
export function createHoloMaterial(color: string, opts: { intensity?: number; opacity?: number } = {}): ShaderMaterial & { uniforms: HoloUniforms } {
  const uniforms: HoloUniforms = {
    uColor: { value: new Color(color) },
    uTime: { value: 0 },
    uIntensity: { value: opts.intensity ?? 1 },
    uPulse: { value: 0 },
    uSelected: { value: 0 },
    uOpacity: { value: opts.opacity ?? 1 },
    uScan: { value: 1 },
  };
  const m = new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'],
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: FrontSide,
    toneMapped: false,
  });
  return m as ShaderMaterial & { uniforms: HoloUniforms };
}
