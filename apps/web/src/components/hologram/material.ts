import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, LessEqualDepth, MeshBasicMaterial, ShaderMaterial } from 'three';

/* Trecho comum: ruído barato + "glitch" ocasional (faixa horizontal deslocada). */
const common = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  float hash11(float n) { return fract(sin(n) * 43758.5453123); }
  float hash21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // 1 durante ~0,16 s, em média a cada ~5 s
  float glitchOn() { float s = floor(uTime * 6.0); return step(0.968, hash11(s)) * uGlitch; }
  vec3 glitchShift(vec3 wp) {
    float s = floor(uTime * 6.0);
    float on = glitchOn();
    float bandY = 0.1 + hash11(s + 7.13) * 1.8;
    float bandH = 0.025 + 0.06 * hash11(s + 3.31);
    float inBand = 1.0 - step(bandH, abs(wp.y - bandY));
    wp.x += on * inBand * (hash11(s + 1.77) - 0.5) * 0.09;
    return wp;
  }
`;

const shellVertex = /* glsl */ `
  ${common}
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = glitchShift(wp.xyz);
    vW = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vV = normalize(-mv.xyz);
    vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const shellFragment = /* glsl */ `
  ${common}
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uScan;
  uniform float uDim;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float fres = pow(1.0 - ndv, 1.7);
    // linhas de contorno horizontais (topografia do scan), finas e estáveis
    float contour = pow(0.5 + 0.5 * cos(vW.y * 260.0), 18.0) * 0.55;
    // linhas de varredura que sobem devagar
    float lines = pow(0.5 + 0.5 * sin(vW.y * 90.0 - uTime * 2.2), 14.0) * uScan;
    // feixe que percorre o corpo
    float sweepY = mod(uTime * 0.28, 2.8) - 0.4;
    float beam = exp(-pow((vW.y - sweepY) * 10.0, 2.0)) * uScan;
    float grain = (hash21(floor(gl_FragCoord.xy) + floor(uTime * 24.0)) - 0.5) * 0.08 * uScan;
    float flicker = 1.0 - glitchOn() * 0.35;
    // leve gradiente vertical: base mais "projetada"
    float grad = 0.85 + 0.25 * smoothstep(1.2, 0.0, vW.y);
    float k = uDim * flicker * grad * uOpacity;
    // saída aditiva com alfa 1: a cor é a luz emitida
    vec3 col = uColor * (0.15 + fres * 1.15 + contour * (0.07 + fres * 0.3) + lines * 0.08 + beam * 0.45 + grain) * k;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export interface ShellUniforms {
  uColor: { value: Color };
  uTime: { value: number };
  uOpacity: { value: number };
  uScan: { value: number };
  uGlitch: { value: number };
  uDim: { value: number };
}
export type ShellMaterial = ShaderMaterial & { uniforms: ShellUniforms };

/** Pele: fresnel + contorno topográfico + varredura; desenhada só na superfície mais à frente (pré-passe de profundidade). */
export function createShellMaterial(color: string): ShellMaterial {
  const uniforms: ShellUniforms = {
    uColor: { value: new Color(color) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uScan: { value: 1 },
    uGlitch: { value: 1 },
    uDim: { value: 1 },
  };
  return new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'],
    vertexShader: shellVertex,
    fragmentShader: shellFragment,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    depthFunc: LessEqualDepth,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  }) as ShellMaterial;
}

const depthVertex = /* glsl */ `
  ${common}
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = glitchShift(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** Pré-passe: só escreve profundidade, para que sobreposições internas (ombro/braço, coxa/quadril) não somem brilho. */
export function createDepthMaterial(): ShaderMaterial & { uniforms: { uTime: { value: number }; uGlitch: { value: number } } } {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlitch: { value: 1 } },
    vertexShader: depthVertex,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
    colorWrite: false,
    depthWrite: true,
    side: DoubleSide,
    // empurra o pré-passe um pouco para trás: shaders diferentes não garantem profundidade idêntica
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  }) as ShaderMaterial & { uniforms: { uTime: { value: number }; uGlitch: { value: number } } };
}

/* ------------------------------ Músculos ------------------------------ */

const muscleVertex = /* glsl */ `
  ${common}
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = glitchShift(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vV = normalize(-mv.xyz);
    vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const muscleFragment = /* glsl */ `
  ${common}
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPulse;
  uniform float uSelected;
  uniform float uDim;
  uniform float uPattern;
  uniform float uScan;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv * 2.0 - 1.0;
    // superelipse: bordas arredondadas, ventre cheio
    float d = pow(pow(abs(c.x), 2.4) + pow(abs(c.y), 2.4), 1.0 / 2.4);
    float mask = 1.0 - smoothstep(0.66, 1.0, d);
    float rim = smoothstep(0.8, 0.9, d) * (1.0 - smoothstep(0.93, 1.0, d));
    // fibras ao longo do músculo; no core, grade do reto abdominal
    float fib = pow(0.5 + 0.5 * cos(vUv.x * 6.2832 * 6.0), 4.0);
    float gx = 1.0 - smoothstep(0.0, 0.035, abs(vUv.x - 0.5));
    float gy = smoothstep(0.44, 0.5, abs(fract(vUv.y * 4.0) - 0.5));
    float grid = max(gx, gy * step(0.12, vUv.y) * step(vUv.y, 0.9));
    float pattern = mix(fib * 0.55, grid, uPattern);
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float fres = pow(1.0 - ndv, 1.8);
    float pulse = uPulse * (0.5 + 0.5 * sin(uTime * 4.4));
    float k = uIntensity * (1.0 + 0.85 * pulse) * uDim;
    float sel = uSelected * (0.75 + 0.25 * sin(uTime * 3.2));
    float flow = pow(0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 3.0), 6.0) * uSelected * uScan;
    float body = mask * (0.3 + fres * 0.6 + pattern * 0.28 + flow * 0.3);
    float edge = rim * (0.12 + sel * 1.1);
    // núcleo levemente mais claro (quase branco) onde as fibras brilham: dá "calor" ao estado ativo
    vec3 hot = mix(uColor, vec3(1.0), 0.28 * pattern * mask * step(0.5, uIntensity));
    vec3 col = hot * body * k + uColor * edge * max(k, uSelected);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface MuscleUniforms {
  uColor: { value: Color };
  uTime: { value: number };
  uIntensity: { value: number };
  uPulse: { value: number };
  uSelected: { value: number };
  uDim: { value: number };
  uPattern: { value: number };
  uScan: { value: number };
  uGlitch: { value: number };
}
export type MuscleMaterial = ShaderMaterial & { uniforms: MuscleUniforms };

/** Camada muscular sobre a pele: máscara suave, fibras, contorno de seleção e pulso do foco. */
export function createMuscleMaterial(pattern: 0 | 1 = 0): MuscleMaterial {
  const uniforms: MuscleUniforms = {
    uColor: { value: new Color('#3DE0FF') },
    uTime: { value: 0 },
    uIntensity: { value: 1 },
    uPulse: { value: 0 },
    uSelected: { value: 0 },
    uDim: { value: 1 },
    uPattern: { value: pattern },
    uScan: { value: 1 },
    uGlitch: { value: 1 },
  };
  return new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'],
    vertexShader: muscleVertex,
    fragmentShader: muscleFragment,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  }) as MuscleMaterial;
}

/* ------------------------------ Partículas ------------------------------ */

/** Poeira de luz subindo num cilindro em volta do corpo — animada só na GPU. */
export function createParticles(count: number, seed = 7): { geometry: BufferGeometry; material: ShaderMaterial & { uniforms: { uTime: { value: number }; uPixel: { value: number } } } } {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const pos: number[] = [];
  const seeds: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.18 + Math.sqrt(rnd()) * 0.62;
    pos.push(Math.sin(a) * r, rnd() * 2.0, Math.cos(a) * r);
    seeds.push(rnd());
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 1));
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixel;
      attribute float aSeed;
      varying float vA;
      varying float vC;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.03 + aSeed * 0.05), 2.0);
        float ang = uTime * 0.05 * (aSeed - 0.5);
        p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.2 + aSeed * 2.2) * uPixel * (3.0 / -mv.z);
        vA = smoothstep(0.0, 0.25, p.y) * (1.0 - smoothstep(1.4, 2.0, p.y)) * (0.35 + 0.65 * fract(aSeed * 13.7 + uTime * 0.2 * aSeed));
        vC = aSeed;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying float vC;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA;
        vec3 col = mix(vec3(0.24, 0.88, 1.0), vec3(0.55, 0.49, 1.0), step(0.82, vC));
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  }) as ShaderMaterial & { uniforms: { uTime: { value: number }; uPixel: { value: number } } };
  return { geometry, material };
}

/* ------------------------------ Halo (pontos) ------------------------------ */

/** Halo de brilho por ponto (substitui bloom): Points com tamanho/cor por vértice. */
export function createHaloMaterial(): ShaderMaterial & { uniforms: { uPixel: { value: number }; uTime: { value: number } } } {
  return new ShaderMaterial({
    uniforms: { uPixel: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uPixel;
      uniform float uTime;
      attribute float aSize;
      attribute float aPulse;
      attribute vec3 aColor;
      varying vec3 vCol;
      void main() {
        vCol = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float pulse = 1.0 + aPulse * 0.35 * sin(uTime * 3.0);
        gl_PointSize = aSize * pulse * uPixel * (300.0 / -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(0.35, 0.0, d);
        float glow = pow(max(0.0, 1.0 - d), 2.5) * 0.55;
        float a = clamp(core + glow, 0.0, 1.0);
        gl_FragColor = vec4(vCol * (core * 1.4 + glow), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  }) as ShaderMaterial & { uniforms: { uPixel: { value: number }; uTime: { value: number } } };
}

/* ------------------------------ Base ------------------------------ */

/** Disco da base: grade polar, anéis concêntricos e varredura de radar. */
export function createPlatformMaterial(color: string): ShaderMaterial & { uniforms: { uTime: { value: number }; uColor: { value: Color } } } {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        float ang = atan(vP.y, vP.x);
        float fade = 1.0 - smoothstep(0.55, 1.0, r);
        float rings = pow(0.5 + 0.5 * cos(r * 6.2832 * 10.0), 40.0);
        float spokes = pow(0.5 + 0.5 * cos(ang * 24.0), 60.0) * smoothstep(0.12, 0.3, r);
        vec2 g = abs(fract(vP * 12.0) - 0.5);
        float grid = (1.0 - smoothstep(0.0, 0.04, min(g.x, g.y))) * 0.35;
        float sweep = pow(fract((ang + uTime * 0.6) / 6.2832), 10.0) * smoothstep(0.08, 0.2, r);
        float core = smoothstep(0.42, 0.0, r) * 0.18;
        float edge = smoothstep(0.012, 0.0, abs(r - 0.43)) * 1.2 + smoothstep(0.008, 0.0, abs(r - 0.74)) * 0.7;
        float v = (rings * 0.35 + spokes * 0.25 + grid * 0.5 + sweep * 0.35 + core + edge) * fade;
        gl_FragColor = vec4(uColor * v, v);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  }) as ShaderMaterial & { uniforms: { uTime: { value: number }; uColor: { value: Color } } };
}

/** Feixe do projetor: cilindro aberto com gradiente que some para cima. */
export function createBeamMaterial(color: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vY = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz);
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float side = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float a = pow(1.0 - vY, 2.2) * (0.05 + side * 0.12);
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    toneMapped: false,
  });
}

/** Material sólido barato para linhas auxiliares. */
export function basicAdditive(color: string, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
}
