'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, InstancedMesh, Matrix4, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { MetricLine, MuscleGroup, MuscleState, Sex } from '@linesfit/contracts';
import { MUSCLE_GROUPS } from '@linesfit/contracts';
import type { BodyProportions } from '@/lib/body-proportions';
import { COLORS, lineVisual, muscleVisual } from '@/lib/muscles';
import { bodyLayout, helixData, muscleBlobs, ringStackGeometry, type HelixData, type MuscleBlob, type Segment } from './geometry';
import { createHoloMaterial } from './material';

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
const sphere = new SphereGeometry(1, 28, 18);
const smallSphere = new SphereGeometry(1, 10, 8);

/* ---------------------------- Corpo ---------------------------- */

function useDisposable<T extends { dispose: () => void }>(factory: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

function Body({ p, muscles, selected, onSelect, reducedMotion }: { p: BodyProportions; muscles: MuscleState[]; selected: MuscleGroup | null; onSelect: (m: MuscleGroup | null) => void; reducedMotion: boolean }) {
  const layout = useMemo(() => bodyLayout(p), [p]);
  const torso = useDisposable(() => ringStackGeometry(layout.torso, 32, 5), [layout]);
  const neck = useDisposable(() => ringStackGeometry(layout.neck, 20, 3), [layout]);
  const upperArm = useDisposable(() => ringStackGeometry(layout.upperArm, 20, 4), [layout]);
  const forearm = useDisposable(() => ringStackGeometry(layout.forearm, 18, 4), [layout]);
  const thigh = useDisposable(() => ringStackGeometry(layout.thigh, 24, 4), [layout]);
  const calf = useDisposable(() => ringStackGeometry(layout.calf, 20, 4), [layout]);

  const shell = useDisposable(() => createHoloMaterial(COLORS.cyan, { intensity: 0.75, opacity: 0.9 }), []);
  const muscleMats = useMemo(() => Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, createHoloMaterial(COLORS.idle)])) as Record<MuscleGroup, ReturnType<typeof createHoloMaterial>>, []);
  useEffect(() => () => Object.values(muscleMats).forEach((m) => m.dispose()), [muscleMats]);

  // estado → uniforms
  useEffect(() => {
    for (const m of MUSCLE_GROUPS) {
      const st = muscles.find((x) => x.muscle === m)?.state;
      const v = muscleVisual(st);
      const mat = muscleMats[m];
      mat.uniforms.uColor.value.set(v.color);
      mat.uniforms.uIntensity.value = v.intensity;
      mat.uniforms.uPulse.value = v.pulse ? 1 : 0;
      mat.uniforms.uSelected.value = selected === m ? 1 : 0;
    }
  }, [muscles, selected, muscleMats]);

  useEffect(() => {
    const scan = reducedMotion ? 0.35 : 1;
    shell.uniforms.uScan.value = scan;
    Object.values(muscleMats).forEach((m) => { m.uniforms.uScan.value = scan; });
  }, [reducedMotion, shell, muscleMats]);

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    shell.uniforms.uTime.value = t;
    for (const m of MUSCLE_GROUPS) muscleMats[m].uniforms.uTime.value = t;
  });

  const blobs = useMemo(() => muscleBlobs(p, layout), [p, layout]);
  const bySegment = (seg: Segment, side: -1 | 0 | 1) => blobs.filter((b) => b.segment === seg && (seg === 'torso' || b.side === side));

  const handleClick = (m: MuscleGroup) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 8) return; // foi arraste, não toque
    onSelect(selected === m ? null : m);
  };
  const setCursor = (v: string) => () => { document.body.style.cursor = v; };

  const blob = (b: MuscleBlob, i: number) => (
    <mesh
      key={`${b.muscle}-${b.side}-${i}`}
      geometry={sphere}
      material={muscleMats[b.muscle]}
      position={b.position}
      scale={b.scale}
      onClick={handleClick(b.muscle)}
      onPointerOver={setCursor('pointer')}
      onPointerOut={setCursor('')}
      renderOrder={2}
    />
  );

  const [ax, ay, az] = layout.armJoint;
  const [lx, ly, lz] = layout.legJoint;

  const limb = (side: -1 | 1) => (
    <group key={side}>
      {/* braço */}
      <group position={[ax * side, ay, az]} rotation={[0, 0, layout.armAngle * side]}>
        <mesh geometry={upperArm} material={shell} raycast={noRaycast} />
        {bySegment('upperArm', side).map(blob)}
        <group position={[0, -p.upperArmLen, 0]} rotation={[-0.12, 0, -0.06 * side]}>
          <mesh geometry={forearm} material={shell} raycast={noRaycast} />
          {bySegment('forearm', side).map(blob)}
          <mesh geometry={sphere} material={shell} raycast={noRaycast} position={[0, -p.forearmLen - layout.hand.scale[1] * 0.9, 0.005]} scale={layout.hand.scale} />
        </group>
      </group>
      {/* perna */}
      <group position={[lx * side, ly, lz]} rotation={[0, 0, 0.035 * side]}>
        <mesh geometry={thigh} material={shell} raycast={noRaycast} />
        {bySegment('thigh', side).map(blob)}
        <group position={[0, -layout.thighLen, 0]} rotation={[0, 0, -0.03 * side]}>
          <mesh geometry={calf} material={shell} raycast={noRaycast} />
          {bySegment('calf', side).map(blob)}
          <mesh geometry={sphere} material={shell} raycast={noRaycast} position={[0, -layout.calfLen - 0.012, 0.055]} scale={layout.foot.scale} />
        </group>
      </group>
    </group>
  );

  return (
    <group>
      <mesh geometry={torso} material={shell} raycast={noRaycast} />
      <mesh geometry={torso} raycast={noRaycast}>
        <meshBasicMaterial color={COLORS.cyan} wireframe transparent opacity={0.05} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh geometry={neck} material={shell} raycast={noRaycast} />
      <mesh geometry={sphere} material={shell} raycast={noRaycast} position={[0, layout.head.y, 0]} scale={layout.head.scale} />
      {bySegment('torso', 0).map(blob)}
      {limb(-1)}
      {limb(1)}
    </group>
  );
}

/* ---------------------------- Hélices ---------------------------- */

function HelixPoints({ data, color, opacity }: { data: HelixData; color: string; opacity: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    data.points.forEach((pt, i) => {
      const last = i === data.points.length - 1;
      const s = last ? pt.size * 1.8 : pt.size;
      m.makeScale(s, s, s).setPosition(new Vector3(...pt.position));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [data]);
  if (!data.points.length) return null;
  return (
    <instancedMesh key={data.points.length} ref={ref} args={[smallSphere, undefined, data.points.length]} raycast={noRaycast}>
      <meshBasicMaterial color={new Color(color)} transparent opacity={opacity} toneMapped={false} blending={AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

function Helices({ lines, reducedMotion }: { lines: MetricLine[]; reducedMotion: boolean }) {
  const data = useMemo(() => helixData(lines), [lines]);
  const group = useRef<import('three').Group>(null);
  useFrame((_, dt) => {
    if (!reducedMotion && group.current) group.current.rotation.y -= dt * 0.05;
  });
  return (
    <group ref={group}>
      {data.map((d) => {
        const line = lines.find((l) => l.id === d.id);
        if (!line) return null;
        const v = lineVisual(line);
        return (
          <group key={d.id}>
            {d.path.length >= 2 ? <Line points={d.path} color={v.color} lineWidth={1.6} transparent opacity={v.opacity * 0.75} toneMapped={false} depthWrite={false} raycast={noRaycast} /> : null}
            <HelixPoints data={d} color={v.color} opacity={Math.min(1, v.opacity + 0.15)} />
          </group>
        );
      })}
    </group>
  );
}

/* ---------------------------- Base ---------------------------- */

function Platform({ reducedMotion }: { reducedMotion: boolean }) {
  const ring = useRef<import('three').Mesh>(null);
  useFrame((_, dt) => {
    if (!reducedMotion && ring.current) ring.current.rotation.z += dt * 0.25;
  });
  return (
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
      <mesh raycast={noRaycast}>
        <ringGeometry args={[0.42, 0.43, 96]} />
        <meshBasicMaterial color={COLORS.cyan} transparent opacity={0.55} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={ring} raycast={noRaycast}>
        <ringGeometry args={[0.6, 0.615, 64, 1, 0, Math.PI * 1.4]} />
        <meshBasicMaterial color={COLORS.violet} transparent opacity={0.45} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh raycast={noRaycast}>
        <circleGeometry args={[0.95, 64]} />
        <meshBasicMaterial color={COLORS.cyan} transparent opacity={0.035} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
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
  const { proportions, muscles, lines, selected, onSelect, reducedMotion, active } = props;
  return (
    <Canvas
      dpr={[1, 1.75]}
      frameloop={active ? (reducedMotion ? 'demand' : 'always') : 'never'}
      camera={{ position: [0, 1.0, 3.7], fov: 34, near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      onPointerMissed={() => onSelect(null)}
      style={{ background: 'transparent' }}
    >
      <TouchPolicy />
      <group position={[0, 0.02, 0]}>
        <Body p={proportions} muscles={muscles} selected={selected} onSelect={onSelect} reducedMotion={reducedMotion} />
        <Helices lines={lines} reducedMotion={reducedMotion} />
        <Platform reducedMotion={reducedMotion} />
      </group>
      <OrbitControls
        target={[0, 0.95, 0]}
        enablePan={false}
        enableZoom={false}
        autoRotate={!reducedMotion}
        autoRotateSpeed={0.7}
        enableDamping
        dampingFactor={0.08}
        minPolarAngle={Math.PI / 2 - 0.35}
        maxPolarAngle={Math.PI / 2 + 0.12}
        rotateSpeed={0.7}
      />
    </Canvas>
  );
}

export type { BufferGeometry };
