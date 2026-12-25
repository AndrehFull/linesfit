'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import { BufferGeometry, Color, Float32BufferAttribute, type Group, type Mesh, type PerspectiveCamera, Vector3 } from 'three';
import type { MetricLine, MuscleGroup, MuscleState, Sex } from '@linesfit/contracts';
import { MUSCLE_GROUPS } from '@linesfit/contracts';
import type { BodyProportions } from '@/lib/body-proportions';
import { COLORS } from '@/lib/muscles';
import { bodyLayout, bodyShellGeometry, helixData, muscleGeometries } from './geometry';
import { ALERT_COLOR, SKIN_COLOR, helixLook, muscleLook } from './looks';
import {
  basicAdditive, createBeamMaterial, createDepthMaterial, createHaloMaterial, createMuscleMaterial,
  createParticles, createPlatformMaterial, createShellMaterial, type MuscleMaterial,
} from './material';

export interface HologramCanvasProps {
  proportions: BodyProportions;
  sex: Sex;
  muscles: MuscleState[];
  lines: MetricLine[];
  selected: MuscleGroup | null;
  onSelect: (m: MuscleGroup | null) => void;
  reducedMotion: boolean;
  active: boolean;
}

const noRaycast = () => null;

function useDisposable<T extends { dispose: () => void }>(factory: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** Tempo da cena: congelado com prefers-reduced-motion. */
function sceneTime(t: number, reduced: boolean) {
  return reduced ? 0 : t;
}

/* ---------------------------- Corpo ---------------------------- */

function Body({ p, sex, muscles, selected, onSelect, reducedMotion }: { p: BodyProportions; sex: Sex; muscles: MuscleState[]; selected: MuscleGroup | null; onSelect: (m: MuscleGroup | null) => void; reducedMotion: boolean }) {
  const layout = useMemo(() => bodyLayout(p, sex), [p, sex]);
  const shellGeo = useDisposable(() => bodyShellGeometry(p, layout), [p, layout]);
  const muscleGeos = useMemo(() => muscleGeometries(p, layout), [p, layout]);
  useEffect(() => () => muscleGeos.forEach((g) => g.dispose()), [muscleGeos]);

  const invalidate = useThree((s) => s.invalidate);
  const depth = useDisposable(() => createDepthMaterial(), []);
  const shell = useDisposable(() => createShellMaterial(SKIN_COLOR), []);
  const muscleMats = useMemo(() => Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, createMuscleMaterial(m === 'core' ? 1 : 0)])) as Record<MuscleGroup, MuscleMaterial>, []);
  useEffect(() => () => Object.values(muscleMats).forEach((m) => m.dispose()), [muscleMats]);

  useEffect(() => {
    for (const m of MUSCLE_GROUPS) {
      const look = muscleLook(muscles.find((x) => x.muscle === m)?.state, selected === m, selected !== null);
      const u = muscleMats[m].uniforms;
      u.uColor.value.set(look.color);
      u.uIntensity.value = look.intensity;
      u.uPulse.value = look.pulse;
      u.uSelected.value = look.selected;
      u.uDim.value = look.dim;
    }
    shell.uniforms.uDim.value = selected ? 0.6 : 1;
    invalidate();
  }, [muscles, selected, muscleMats, shell, invalidate]);

  useEffect(() => {
    const scan = reducedMotion ? 0.25 : 1;
    const glitch = reducedMotion ? 0 : 1;
    shell.uniforms.uScan.value = scan;
    shell.uniforms.uGlitch.value = glitch;
    depth.uniforms.uGlitch.value = glitch;
    Object.values(muscleMats).forEach((m) => { m.uniforms.uScan.value = scan; m.uniforms.uGlitch.value = glitch; });
  }, [reducedMotion, shell, depth, muscleMats]);

  useFrame((state) => {
    const t = sceneTime(state.clock.elapsedTime, reducedMotion);
    shell.uniforms.uTime.value = t;
    depth.uniforms.uTime.value = t;
    for (const m of MUSCLE_GROUPS) muscleMats[m].uniforms.uTime.value = t;
  });

  const handleClick = (m: MuscleGroup) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 8) return; // foi arraste, não toque
    onSelect(selected === m ? null : m);
  };
  const setCursor = (v: string) => () => { document.body.style.cursor = v; };

  return (
    <group>
      {/* pré-passe de profundidade: o corpo também bloqueia toques que atravessariam para músculos das costas */}
      <mesh geometry={shellGeo} material={depth} renderOrder={0} onClick={(e) => { e.stopPropagation(); if (e.delta <= 8 && selected) onSelect(null); }} />
      <mesh geometry={shellGeo} material={shell} renderOrder={1} raycast={noRaycast} />
      {MUSCLE_GROUPS.map((m) => {
        const g = muscleGeos.get(m);
        if (!g) return null;
        return (
          <mesh
            key={m}
            geometry={g}
            material={muscleMats[m]}
            renderOrder={selected === m ? 3 : 2}
            onClick={handleClick(m)}
            onPointerOver={setCursor('pointer')}
            onPointerOut={setCursor('')}
          />
        );
      })}
    </group>
  );
}

/* ---------------------------- Hélices ---------------------------- */

function Helices({ lines, reducedMotion }: { lines: MetricLine[]; reducedMotion: boolean }) {
  const data = useMemo(() => helixData(lines), [lines]);
  const group = useRef<Group>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const halo = useDisposable(() => createHaloMaterial(), []);

  // todas as esferas (registros reais) num único Points com halo
  const points = useDisposable(() => {
    const pos: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const pulse: number[] = [];
    const c = new Color();
    for (const d of data) {
      const line = lines.find((l) => l.id === d.id);
      if (!line) continue;
      const look = helixLook(line);
      d.points.forEach((pt, i) => {
        const last = i === d.points.length - 1;
        const age = d.points.length > 1 ? i / (d.points.length - 1) : 1;
        c.set(look.color).multiplyScalar((0.45 + 0.55 * age) * (0.55 + 0.45 * pt.level) * look.opacity);
        pos.push(...pt.position);
        col.push(c.r, c.g, c.b);
        size.push(pt.size * (last ? 30 : 17));
        pulse.push(last ? 1 : 0);
        if (last && look.alert) {
          // alerta de tendência desfavorável: halo vermelho em volta do ponto atual
          c.set(ALERT_COLOR).multiplyScalar(0.6);
          pos.push(...pt.position);
          col.push(c.r, c.g, c.b);
          size.push(pt.size * 52);
          pulse.push(1);
        }
      });
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aColor', new Float32BufferAttribute(col, 3));
    g.setAttribute('aSize', new Float32BufferAttribute(size, 1));
    g.setAttribute('aPulse', new Float32BufferAttribute(pulse, 1));
    return g;
  }, [data, lines]);

  useEffect(() => { halo.uniforms.uPixel.value = dpr; }, [dpr, halo]);

  useFrame((state, dt) => {
    halo.uniforms.uTime.value = sceneTime(state.clock.elapsedTime, reducedMotion);
    if (!reducedMotion && group.current) group.current.rotation.y -= dt * 0.06;
  });

  return (
    <group ref={group}>
      {data.map((d) => {
        const line = lines.find((l) => l.id === d.id);
        if (!line || d.path.length < 2) return null;
        const look = helixLook(line);
        const base = new Color(look.color);
        // mais antigo = mais apagado; o "agora" brilha
        const colors = d.pathAge.map((a) => base.clone().multiplyScalar(0.18 + 0.82 * a ** 1.4));
        return (
          <group key={d.id}>
            {/* halo largo sem teste de profundidade: o trecho atrás do corpo continua visível, fraco, através do holograma */}
            <Line points={d.path} vertexColors={colors} lineWidth={5} transparent opacity={0.11 * look.opacity} toneMapped={false} depthWrite={false} depthTest={false} raycast={noRaycast} />
            <Line points={d.path} vertexColors={colors} lineWidth={1.8} transparent opacity={look.opacity} toneMapped={false} depthWrite={false} raycast={noRaycast} />
          </group>
        );
      })}
      <points geometry={points} material={halo} raycast={noRaycast} renderOrder={4} />
    </group>
  );
}

/* ---------------------------- Ambiente ---------------------------- */

function Particles({ reducedMotion, count }: { reducedMotion: boolean; count: number }) {
  const { geometry, material } = useMemo(() => createParticles(count), [count]);
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useEffect(() => { material.uniforms.uPixel.value = dpr; }, [dpr, material]);
  useFrame((state) => { material.uniforms.uTime.value = sceneTime(state.clock.elapsedTime, reducedMotion) + 10; });
  return <points geometry={geometry} material={material} raycast={noRaycast} />;
}

function Platform({ reducedMotion }: { reducedMotion: boolean }) {
  const ring = useRef<Mesh>(null);
  const disc = useDisposable(() => createPlatformMaterial(COLORS.cyan), []);
  const beam = useDisposable(() => createBeamMaterial(COLORS.cyan), []);
  const ticks = useDisposable(() => basicAdditive(COLORS.violet, 0.5), []);
  useFrame((state, dt) => {
    disc.uniforms.uTime.value = sceneTime(state.clock.elapsedTime, reducedMotion);
    if (!reducedMotion && ring.current) ring.current.rotation.z += dt * 0.25;
  });
  return (
    <group>
      <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <mesh material={disc} raycast={noRaycast}>
          <circleGeometry args={[0.95, 96]} />
        </mesh>
        <mesh ref={ring} material={ticks} raycast={noRaycast}>
          <ringGeometry args={[0.8, 0.815, 72, 1, 0, Math.PI * 1.3]} />
        </mesh>
      </group>
      <mesh material={beam} position={[0, 0.3, 0]} raycast={noRaycast}>
        <cylinderGeometry args={[0.36, 0.43, 0.6, 48, 1, true]} />
      </mesh>
    </group>
  );
}

/** Enquadra corpo + hélices conforme a proporção do palco (retrato no celular, paisagem no desktop). */
function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const tan = Math.tan(((camera.fov * Math.PI) / 180) / 2);
    const needH = 2.12; // altura útil (base → topo das hélices)
    const needW = 1.42; // diâmetro das hélices + folga
    const dist = Math.max(needH / (2 * tan), needW / (2 * tan * aspect));
    const target = new Vector3(0, 0.96, 0);
    const dir = camera.position.clone().sub(target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.02, 1);
    dir.normalize().multiplyScalar(dist);
    camera.position.copy(target).add(dir);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

/** Permite rolar a página na vertical sobre o canvas; arraste horizontal gira. */
function TouchPolicy() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    const id = window.setTimeout(() => { el.style.touchAction = 'pan-y'; }, 0);
    return () => window.clearTimeout(id);
  }, [gl]);
  return null;
}

export default function HologramCanvas(props: HologramCanvasProps) {
  const { proportions, sex, muscles, lines, selected, onSelect, reducedMotion, active } = props;
  const small = typeof window !== 'undefined' && window.innerWidth < 640;
  return (
    <Canvas
      dpr={[1, small ? 1.75 : 2]}
      frameloop={active ? (reducedMotion ? 'demand' : 'always') : 'never'}
      camera={{ position: [0, 1.02, 3.8], fov: 34, near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      onPointerMissed={() => onSelect(null)}
      style={{ background: 'transparent' }}
    >
      <TouchPolicy />
      <CameraRig />
      <group position={[0, 0.02, 0]}>
        <Body p={proportions} sex={sex} muscles={muscles} selected={selected} onSelect={onSelect} reducedMotion={reducedMotion} />
        <Helices lines={lines} reducedMotion={reducedMotion} />
        <Particles reducedMotion={reducedMotion} count={small ? 140 : 220} />
        <Platform reducedMotion={reducedMotion} />
      </group>
      <OrbitControls
        target={[0, 0.96, 0]}
        enablePan={false}
        enableZoom={false}
        autoRotate={!reducedMotion}
        autoRotateSpeed={0.6}
        enableDamping
        dampingFactor={0.08}
        minPolarAngle={Math.PI / 2 - 0.35}
        maxPolarAngle={Math.PI / 2 + 0.12}
        rotateSpeed={0.7}
      />
    </Canvas>
  );
}
