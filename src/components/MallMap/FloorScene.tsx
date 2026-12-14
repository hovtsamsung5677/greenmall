import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Store } from 'lucide-react';
import styles from '@styles/StoreLabelLayer.module.css';
import * as THREE from 'three';
import {
  BackSide,
  Box3,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  FrontSide,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TextureLoader,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Group } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  ApiFloorTexture,
  ApiRouteNode,
  ApiRouteToStoreResponse,
} from '@api/types';
import { StoreLabelLayer } from './StoreLabelLayer';
import { InfrastructureLayer } from './InfrastructureLayer';
import type { ApiStore } from '@api/types';
import { getNextRouteFloor, getRouteSegment } from '@utils/routeProgress';
import { advanceRouteDistance, ROUTE_TRAVEL_SPEED } from '@utils/routeAnimation';
import { useRouteCamera, type RouteCameraView } from './useRouteCamera';
import type { RouteAnimationStyle } from '@utils/routeAnimationStyle';

export interface PlanMetrics {
  width: number;
  height: number;
}

// ==================== AnimatedRouteLine ====================

// Основной маршрут в фирменной палитре Green Mall: яркий лаймовый сердечник
// с тёмно-зелёной контрастной обводкой. Обводка не даёт линии сливаться с
// светлыми и оливковыми участками плана; emissive-слой подчёркивает анимацию.
const ROUTE_COLOR = '#C9F46B';
const ROUTE_CASING_COLOR = '#173A2C';
const ROUTE_CASING_RATIO = 1.65;

// Эвакуационный маршрут идёт ДРУГИМ цветом поверх основного — на карте сразу
// видно, куда бежать от магазина при пожаре. Красный + белый кожух резко
// отличается от фирменного лаймового основного маршрута.
export const EVACUATION_ROUTE_COLOR = '#DC2626';
const EVACUATION_ROUTE_CASING_COLOR = '#FFFFFF';
const EVACUATION_STAIRS_COLOR = '#DC2626';

// Задержка между прибытием в магазин и стартом эвакуационной линии: сначала
// посетитель видит, что дошёл до цели, и только потом — путь до лестницы.
export const EVACUATION_ROUTE_DELAY_MS = 3000;

const DASH_LENGTH = 10;
const GAP_LENGTH = 0;

const UP = new Vector3(0, 1, 0);

const START_POINT_COLOR = '#F59E0B';
const END_POINT_COLOR = '#EF4444';

const FESTIVE_ROUTE_PALETTE: Record<
  RouteAnimationStyle,
  { line: string; casing: string; marker: string }
> = {
  lights: { line: '#153d2d', casing: '#071b13', marker: '#fff1b5' },
  snowfall: { line: '#dff7ff', casing: '#315a72', marker: '#ffffff' },
  'sleigh-trail': { line: '#ffc84c', casing: '#78420d', marker: '#fff3b0' },
};

/** Перевод координат плана этажа в мировые координаты сцены. */
export function makePlanToScene(metrics: PlanMetrics | null) {
  return (p: { x: number; y: number; z?: number | null }): [number, number, number] => {
    const w = metrics?.width ?? 1;
    const h = metrics?.height ?? 1;
    return [p.x - w / 2, p.z ?? 0, p.y - h / 2];
  };
}

function getPointOnPolyline(
  points: Vector3[],
  totalLength: number,
  distance: number,
): Vector3 | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0].clone();
  if (distance <= 0) return points[0].clone();
  if (distance >= totalLength) return points[points.length - 1].clone();

  let traveled = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = a.distanceTo(b);
    if (distance <= traveled + segLen) {
      const t = (distance - traveled) / segLen;
      return new Vector3().lerpVectors(a, b, Math.min(t, 1));
    }
    traveled += segLen;
  }
  return points[points.length - 1].clone();
}

function polylineLength(points: Vector3[]): number {
  let len = 0;
  for (let i = 0; i < points.length - 1; i++) {
    len += points[i].distanceTo(points[i + 1]);
  }
  return len;
}

interface DashedBundle {
  casing: InstancedMesh;
  line: InstancedMesh;
  count: number;
}

/**
 * Прерывистая линия по ломаной: два InstancedMesh (основная линия + кожух)
 * с одинаковыми матрицами. Различаются только радиусом. Количество видимых
 * штрихов управляется через `mesh.count` — это и есть «прорисовка» линии.
 */
function buildDashedBundle(
  points: Vector3[],
  radius: number,
  lineColor: string = ROUTE_COLOR,
  casingColor: string = ROUTE_CASING_COLOR,
): DashedBundle | null {
  if (points.length < 2) return null;

  const totalLength = polylineLength(points);
  if (!(totalLength > 0)) return null;

  const step = DASH_LENGTH + GAP_LENGTH;
  const dashCount = Math.max(1, Math.floor(totalLength / step));

  const matrices: Matrix4[] = [];
  for (let i = 0; i < dashCount; i++) {
    const startDist = i * step;
    const endDist = Math.min(startDist + DASH_LENGTH, totalLength);
    const a = getPointOnPolyline(points, totalLength, startDist);
    const b = getPointOnPolyline(points, totalLength, endDist);
    if (!a || !b) continue;

    const length = Math.max(0.01, a.distanceTo(b));
    const dummy = new Object3D();
    dummy.position.addVectors(a, b).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(UP, new Vector3().subVectors(b, a).normalize());
    dummy.scale.set(1, length, 1);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }
  if (matrices.length === 0) return null;

  const buildMesh = (meshRadius: number, color: string, isCasing: boolean) => {
    const geometry = new CylinderGeometry(meshRadius, meshRadius, 1, 12);
    const material = new MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: isCasing ? 0.08 : 0.85,
      roughness: isCasing ? 0.55 : 0.3,
      metalness: isCasing ? 0 : 0.05,
      // Тонкий тёмно-зелёный кожух отделяет лаймовую линию от пола.
      // У сердечника отключаем tone mapping, чтобы он оставался ярким
      // при любом освещении сцены.
      toneMapped: !isCasing,
      side: isCasing ? BackSide : FrontSide,
    });
    const mesh = new InstancedMesh(geometry, material, matrices.length);
    mesh.count = 0;
    mesh.frustumCulled = false;
    for (let i = 0; i < matrices.length; i += 1) {
      mesh.setMatrixAt(i, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  };

  return {
    casing: buildMesh(radius * ROUTE_CASING_RATIO, casingColor, true),
    line: buildMesh(radius, lineColor, false),
    count: matrices.length,
  };
}

function MovingMarker({
  radius,
  color = ROUTE_COLOR,
  casingColor = ROUTE_CASING_COLOR,
}: {
  radius: number;
  color?: string;
  casingColor?: string;
}) {
  return (
    <group>
      <mesh>
        <sphereGeometry args={[radius * ROUTE_CASING_RATIO, 16, 16]} />
        <meshStandardMaterial
          color={casingColor}
          emissive={casingColor}
          emissiveIntensity={0.12}
          side={BackSide}
          roughness={0.35}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.2}
          roughness={0.3}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function RouteMotionAccent({
  curve,
  progressRef,
  radius,
  style,
}: {
  curve: CatmullRomCurve3;
  progressRef: React.MutableRefObject<number>;
  radius: number;
  style: RouteAnimationStyle | 'classic';
}) {
  const groupRef = useRef<Group>(null);
  const itemCount = style === 'lights' ? 46 : style === 'snowfall' ? 26 : 18;
  const positions = useMemo(
    () => Array.from({ length: itemCount }, (_, index) => (index + 1) / itemCount),
    [itemCount],
  );

  const particleTexture = useMemo(() => {
    if (style === 'classic' || style === 'lights') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) return null;

    context.translate(64, 64);
    context.lineCap = 'round';
    context.lineJoin = 'round';

    if (style === 'snowfall') {
      context.strokeStyle = 'rgba(255,255,255,0.98)';
      context.lineWidth = 4;
      context.shadowColor = '#bcecff';
      context.shadowBlur = 13;
      for (let arm = 0; arm < 6; arm += 1) {
        context.save();
        context.rotate((arm * Math.PI) / 3);
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(0, -43);
        context.moveTo(0, -22);
        context.lineTo(-10, -31);
        context.moveTo(0, -22);
        context.lineTo(10, -31);
        context.stroke();
        context.restore();
      }
      context.beginPath();
      context.arc(0, 0, 5, 0, Math.PI * 2);
      context.fillStyle = '#ffffff';
      context.fill();
    } else {
      const glow = context.createRadialGradient(0, 0, 0, 0, 0, 58);
      glow.addColorStop(0, 'rgba(255,255,235,1)');
      glow.addColorStop(0.16, 'rgba(255,214,91,0.95)');
      glow.addColorStop(0.5, 'rgba(255,165,32,0.28)');
      glow.addColorStop(1, 'rgba(255,145,0,0)');
      context.fillStyle = glow;
      context.fillRect(-64, -64, 128, 128);
      context.beginPath();
      context.moveTo(0, -48);
      context.lineTo(8, -9);
      context.lineTo(46, 0);
      context.lineTo(8, 9);
      context.lineTo(0, 48);
      context.lineTo(-8, 9);
      context.lineTo(-46, 0);
      context.lineTo(-8, -9);
      context.closePath();
      context.fillStyle = '#fff6c9';
      context.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }, [style]);

  useEffect(() => () => particleTexture?.dispose(), [particleTexture]);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group || style === 'classic') return;

    const progress = THREE.MathUtils.clamp(progressRef.current, 0, 1);
    group.children.forEach((child, index) => {
      if (style === 'lights') {
        const t = positions[index] ?? 0;
        child.visible = t <= progress + 0.002;
        if (!child.visible) return;
        child.position.copy(curve.getPointAt(t));
        child.position.y += radius * 1.4;
        const glow = 0.82 + 0.18 * Math.sin(state.clock.elapsedTime * 3.8 - index * 0.72);
        child.scale.setScalar(0.94 + glow * 0.1);
        child.traverse((object) => {
          if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
          if (object.name === 'route-light-bulb') object.material.emissiveIntensity = 1.25 + glow * 0.9;
          if (object.name === 'route-light-halo') object.material.opacity = 0.1 + glow * 0.12;
        });
        return;
      }

      if (style === 'snowfall') {
        const t = positions[index] ?? 0;
        child.visible = t <= progress + 0.015;
        if (!child.visible) return;
        const point = curve.getPointAt(t);
        const tangent = curve.getTangentAt(Math.min(0.999, t));
        const normal = new Vector3(-tangent.z, 0, tangent.x).normalize();
        const drift = Math.sin(state.clock.elapsedTime * 0.85 + index * 1.71);
        child.position.copy(point).addScaledVector(normal, drift * radius * 5.5);
        child.position.y += radius * (3.2 + 1.4 * Math.sin(state.clock.elapsedTime * 1.1 + index));
        child.rotation.z = state.clock.elapsedTime * (index % 2 ? 0.2 : -0.16) + index;
        child.scale.setScalar(radius * (8.2 + (index % 4) * 1.15));
        const material = (child as THREE.Sprite).material;
        if (material instanceof THREE.SpriteMaterial) material.opacity = 0.58 + 0.3 * (0.5 + 0.5 * drift);
        return;
      }

      const spacing = 0.009;
      const t = Math.max(0, progress - index * spacing);
      child.visible = progress > index * spacing * 0.35;
      if (!child.visible) return;
      const point = curve.getPointAt(t);
      const tangent = curve.getTangentAt(Math.min(0.999, t));
      const normal = new Vector3(-tangent.z, 0, tangent.x).normalize();
      const flicker = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 7.5 + index * 2.1);
      child.position.copy(point).addScaledVector(normal, Math.sin(index * 2.37) * radius * 3.4);
      child.position.y += radius * (2.1 + Math.sin(state.clock.elapsedTime * 2 + index) * 1.2);
      child.scale.setScalar(radius * Math.max(1.4, 4.8 - index * 0.16) * (0.86 + flicker * 0.18));
      const material = (child as THREE.Sprite).material;
      if (material instanceof THREE.SpriteMaterial) material.opacity = Math.max(0.16, 0.96 - index * 0.045);
    });
  });

  if (style === 'classic') return null;

  return (
    <group ref={groupRef}>
      {positions.map((_, index) => {
        if (style === 'lights') {
          const bulbColors = ['#ff334f', '#ffd45a', '#47e07a', '#58b8ff', '#fff4d6'];
          const bulbColor = bulbColors[index % bulbColors.length];
          return (
            <group key={index} visible={false}>
              <mesh name="route-light-halo">
                <sphereGeometry args={[radius * 3.1, 12, 12]} />
                <meshStandardMaterial
                  color={bulbColor}
                  emissive={bulbColor}
                  emissiveIntensity={0.8}
                  transparent
                  opacity={0.16}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                  toneMapped={false}
                />
              </mesh>
              <mesh name="route-light-bulb">
                <sphereGeometry args={[radius * 1.2, 14, 14]} />
                <meshStandardMaterial
                  color={bulbColor}
                  emissive={bulbColor}
                  emissiveIntensity={1.8}
                  roughness={0.18}
                  toneMapped={false}
                />
              </mesh>
              {index % 7 === 0 ? (
                <pointLight color={bulbColor} intensity={0.75} distance={22} decay={2} />
              ) : null}
            </group>
          );
        }

        return (
          <sprite key={index} visible={false}>
            <spriteMaterial
              map={particleTexture}
              color={style === 'snowfall' ? '#e9f9ff' : '#ffd45a'}
              transparent
              opacity={0.85}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </sprite>
        );
      })}
    </group>
  );
}

function PointMarker({ position, color, radius }: { position: [number, number, number]; color: string; radius: number }) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[radius, 16, 16]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
    </mesh>
  );
}

// ==================== AnimatedRouteLine ====================

interface RouteTube {
  core: Mesh;
  casing: Mesh;
  curve: CatmullRomCurve3;
  totalIndices: number;
}

/**
 * Скругляет углы ломаной фиксированным радиусом (филет).
 * Даёт плавный поворот без "дрифта"/перелёта, который даёт Catmull-Rom
 * на резких (в т.ч. 90°) углах.
 */
function roundPolylineCorners(points: Vector3[], radius: number, arcSteps = 6): Vector3[] {
  if (points.length < 3 || radius <= 0) return points;

  const out: Vector3[] = [points[0].clone()];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];

    const inVec = curr.clone().sub(prev);
    const outVec = next.clone().sub(curr);
    const lenIn = inVec.length();
    const lenOut = outVec.length();

    if (lenIn < 1e-4 || lenOut < 1e-4) {
      out.push(curr.clone());
      continue;
    }

    const inDir = inVec.clone().divideScalar(lenIn);
    const outDir = outVec.clone().divideScalar(lenOut);
    const turnAngle = inDir.angleTo(outDir);

    // Почти прямая или разворот — оставляем точку как есть.
    if (turnAngle < 0.01 || Math.abs(Math.PI - turnAngle) < 0.01) {
      out.push(curr.clone());
      continue;
    }

    const cut = Math.min(radius, lenIn * 0.45, lenOut * 0.45);
    if (cut < 0.5) {
      out.push(curr.clone());
      continue;
    }

    const pA = curr.clone().addScaledVector(inDir, -cut);
    const pB = curr.clone().addScaledVector(outDir, cut);

    out.push(pA);
    // Квадратичная Безье по дуге угла: контрольная точка — сам угол.
    // Не выходит за пределы угла, поэтому "дрифта" нет.
    for (let s = 1; s < arcSteps; s++) {
      const t = s / arcSteps;
      const mt = 1 - t;
      const p = pA
        .clone()
        .multiplyScalar(mt * mt)
        .add(curr.clone().multiplyScalar(2 * mt * t))
        .add(pB.clone().multiplyScalar(t * t));
      out.push(p);
    }
    out.push(pB);
  }

  out.push(points[points.length - 1].clone());
  return out;
}

/**
 * Гладкая «полоса» маршрута: трубка по сглаженной кривой (CatmullRom
 * centripetal) с тёмным кожухом. В отличие от набора цилиндров-штрихов,
 * линия непрерывная и не рвётся на резких поворотах.
 */
function buildRouteTube(
  points: Vector3[],
  radius: number,
  color: string,
  casingColor: string,
): RouteTube | null {
  if (points.length < 2) return null;
  const totalLength = polylineLength(points);
  if (!(totalLength > 0)) return null;

  // Сначала скругляем углы (филет), потом строим кривую без overshoot.
  // Centripetal CatmullRom не даёт "дрифта" на 90° поворотах.
  const rounded = roundPolylineCorners(points, Math.max(12, radius * 8), 8);
  const curve = new CatmullRomCurve3(rounded, false, 'centripetal');

  const tubularSegments = Math.max(24, Math.min(4000, Math.ceil(totalLength / 1.2)));
  const radialSegments = 10;
  const casingRadius = radius * ROUTE_CASING_RATIO;

  const coreGeo = new TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const casingGeo = new TubeGeometry(curve, tubularSegments, casingRadius, radialSegments, false);

  const coreMat = new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.05,
    // Яркий сердечник не должен приглушаться tone mapping.
    toneMapped: false,
  });
  const casingMat = new MeshStandardMaterial({
    color: casingColor,
    emissive: casingColor,
    emissiveIntensity: 0.08,
    roughness: 0.55,
    metalness: 0,
    side: BackSide,
  });

  const core = new Mesh(coreGeo, coreMat);
  const casing = new Mesh(casingGeo, casingMat);
  // Стартуем с полностью скрытой линии — прорисовка идёт через drawRange.
  coreGeo.setDrawRange(0, 0);
  casingGeo.setDrawRange(0, 0);

  return { core, casing, curve, totalIndices: coreGeo.index?.count ?? 0 };
}

export function AnimatedRouteLine({
  points,
  onComplete,
  speed = ROUTE_TRAVEL_SPEED,
  dashSize = 1.4,
  color = ROUTE_COLOR,
  casingColor = ROUTE_CASING_COLOR,
  pausedRef,
  initialCompleted = false,
  animationStyle = 'classic',
  routeCamera,
  playbackRoute,
  returnAfterArrival = false,
}: {
  points: [number, number, number][];
  onComplete?: () => void;
  speed?: number;
  dashSize?: number;
  color?: string;
  casingColor?: string;
  pausedRef?: React.RefObject<boolean>;
  initialCompleted?: boolean;
  animationStyle?: RouteAnimationStyle | 'classic';
  routeCamera?: RouteCameraView;
  playbackRoute?: ApiRouteToStoreResponse;
  returnAfterArrival?: boolean;
}) {
  const { focus, follow, returnToOverview, approach } = useRouteCamera(routeCamera);
  const markerRef = useRef<Group>(null);
  const traveledDistance = useRef(0);
  const completedRef = useRef(false);
  const progressRef = useRef(initialCompleted ? 1 : 0);

  // Ключ по содержимому, а не по ссылке на массив: ререндер родителя не должен
  // перезапускать анимацию маршрута с нуля.
  const pointsKey = useMemo(
    () => points.map((p) => `${p[0]},${p[1]},${p[2]}`).join('|'),
    [points],
  );

  const vectors = useMemo(
    () => points.map((p) => new Vector3(p[0], p[1], p[2])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pointsKey],
  );

  const totalLength = useMemo(() => polylineLength(vectors), [vectors]);

  const festivePalette = animationStyle === 'classic'
    ? null
    : FESTIVE_ROUTE_PALETTE[animationStyle];
  const effectiveColor = festivePalette?.line ?? color;
  const effectiveCasingColor = festivePalette?.casing ?? casingColor;
  const markerColor = festivePalette?.marker ?? color;

  const tube = useMemo(
    () => buildRouteTube(
      vectors,
      Math.max(0.1, dashSize),
      effectiveColor,
      effectiveCasingColor,
    ),
    [vectors, dashSize, effectiveColor, effectiveCasingColor],
  );

  useEffect(() => {
    approach.current = null;
  }, [approach, tube, playbackRoute]);

  useEffect(() => {
    traveledDistance.current = initialCompleted ? totalLength : 0;
    progressRef.current = initialCompleted ? 1 : 0;
    completedRef.current = initialCompleted;

    if (!tube) return;
    const visibleIndices = initialCompleted ? tube.totalIndices : 0;
    tube.core.geometry.setDrawRange(0, visibleIndices);
    tube.casing.geometry.setDrawRange(0, visibleIndices);
    if (tube.core.material instanceof MeshStandardMaterial) {
      tube.core.material.emissiveIntensity = initialCompleted ? 0.72 : 0.85;
    }
    markerRef.current?.position.copy(tube.curve.getPointAt(progressRef.current));
    markerRef.current?.scale.setScalar(1);
  }, [tube, initialCompleted, totalLength, playbackRoute]);

  // Освобождаем геометрию/материалы при пересоздании или размонтировании.
  useEffect(() => {
    if (!tube) return;
    return () => {
      tube.core.geometry.dispose();
      (tube.core.material as THREE.Material).dispose();
      tube.casing.geometry.dispose();
      (tube.casing.material as THREE.Material).dispose();
    };
  }, [tube]);

  useFrame((state, delta) => {
    if (pausedRef?.current) return;
    if (completedRef.current) {
      const destination = vectors.at(-1);
      if (returnAfterArrival && destination) returnToOverview(destination, delta);
      return;
    }

    const start = vectors[0];
    if (start && !focus(start, delta)) {
      markerRef.current?.position.copy(start);
      return;
    }

    // Одноточечные сегменты тоже завершаются после приближения камеры.
    if (!tube) {
      completedRef.current = true;
      onComplete?.();
      return;
    }

    // Линия мягко пульсирует во время построения.
    const lineMaterial = tube.core.material;
    if (lineMaterial instanceof MeshStandardMaterial) {
      lineMaterial.emissiveIntensity =
        0.72 + 0.24 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5.5));
    }

    traveledDistance.current = advanceRouteDistance(
      traveledDistance.current,
      delta,
      totalLength,
      speed,
    );
    const progress = totalLength > 0 ? traveledDistance.current / totalLength : 1;
    progressRef.current = progress;

    // Прорисовка: открываем всё больше индексов трубки.
    const visibleIndices = Math.max(
      0,
      Math.min(tube.totalIndices, Math.floor(progress * tube.totalIndices)),
    );
    tube.core.geometry.setDrawRange(0, visibleIndices);
    tube.casing.geometry.setDrawRange(0, visibleIndices);

    // Маркер едет по той же сглаженной кривой, что и полоса.
    const markerPos = tube.curve.getPointAt(progress);
    follow(markerPos);
    if (markerRef.current) {
      markerRef.current.position.copy(markerPos);
      // Двигающийся маркер мягко пульсирует, выделяя текущую точку построения.
      markerRef.current.scale.setScalar(
        1 + 0.08 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 7)),
      );
    }

    if (progress >= 1) {
      // Фиксируем конечное состояние до переключения на переход между этажами.
      if (lineMaterial instanceof MeshStandardMaterial) {
        lineMaterial.emissiveIntensity = 0.72;
      }
      markerRef.current?.scale.setScalar(1);
      completedRef.current = true;
      onComplete?.();
    }
  });

  if (!tube) return null;

  return (
    <group>
      <primitive object={tube.casing} />
      <primitive object={tube.core} />
      <RouteMotionAccent
        curve={tube.curve}
        progressRef={progressRef}
        radius={dashSize}
        style={animationStyle}
      />
      <group ref={markerRef}>
        <MovingMarker
          radius={dashSize * 1.2}
          color={markerColor}
          casingColor={effectiveCasingColor}
        />
      </group>
    </group>
  );
}

// ==================== Пожарные лестницы ====================

/**
 * Маркер пожарной лестницы на 3D-модели этажа: шар у пола, тонкий стержень
 * и конус-«огонь» сверху. Виден всегда, даже без построенного маршрута —
 * посетитель заранее знает, где выход.
 */
function EvacuationStairsMarker({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh>
        <sphereGeometry args={[9, 16, 16]} />
        <meshStandardMaterial
          color={EVACUATION_STAIRS_COLOR}
          emissive={EVACUATION_STAIRS_COLOR}
          emissiveIntensity={0.6}
          roughness={0.4}
        />
      </mesh>
      <mesh position={[0, 24, 0]}>
        <cylinderGeometry args={[2.5, 2.5, 30, 8]} />
        <meshStandardMaterial
          color={EVACUATION_STAIRS_COLOR}
          emissive={EVACUATION_STAIRS_COLOR}
          emissiveIntensity={0.4}
          roughness={0.4}
        />
      </mesh>
      <mesh position={[0, 44, 0]}>
        <coneGeometry args={[6, 10, 4]} />
        <meshStandardMaterial
          color={EVACUATION_STAIRS_COLOR}
          emissive={EVACUATION_STAIRS_COLOR}
          emissiveIntensity={0.6}
          roughness={0.4}
        />
      </mesh>
    </group>
  );
}

// ==================== Маркер стойки (PANEL) ====================

/** Map-pin маркер стойки/инфо-стойки: конус остриём в пол + шар сверху. */
function PanelMarker({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 7, 0]} rotation-x={Math.PI}>
        <coneGeometry args={[4.5, 14, 16]} />
        <meshStandardMaterial
          color="#F59E0B"
          emissive="#F59E0B"
          emissiveIntensity={0.55}
          roughness={0.4}
        />
      </mesh>
      <mesh position={[0, 16, 0]}>
        <sphereGeometry args={[5.5, 16, 16]} />
        <meshStandardMaterial
          color="#F59E0B"
          emissive="#F59E0B"
          emissiveIntensity={0.55}
          roughness={0.4}
        />
      </mesh>
    </group>
  );
}

// ==================== AnimatedShaftLine ====================

/**
 * Вертикальная «шахта» перехода между этажами. Живёт в системе координат
 * текущего этажа (внутри поднятой на routeLiftY группы маршрута), поэтому
 * нижний конец точно совпадает с концом нарисованной линии, а верхний — с
 * началом сегмента следующего этажа.
 */
export function AnimatedShaftLine({
  from,
  to,
  duration = 1.2,
  delay = 0,
  radius = 6,
  markerRadius = 8,
}: {
  from: [number, number, number];
  to: [number, number, number];
  duration?: number;
  delay?: number;
  radius?: number;
  markerRadius?: number;
}) {
  const markerRef = useRef<Group>(null);
  const progress = useRef(0);
  const elapsed = useRef(0);

  const fromKey = useMemo(() => from.join(','), [from]);
  const toKey = useMemo(() => to.join(','), [to]);

  const vectors = useMemo(
    () => [new Vector3(...from), new Vector3(...to)],
    [from, to],
  );

  const totalLength = useMemo(() => polylineLength(vectors), [vectors]);

  const dashMeshes = useMemo(() => buildDashedBundle(vectors, radius), [vectors, radius]);

  useEffect(() => {
    progress.current = 0;
    elapsed.current = 0;
  }, [fromKey, toKey, dashMeshes, duration, delay]);

  useFrame((state, delta) => {
    if (!dashMeshes) return;
    elapsed.current += Math.min(delta, 0.05);
    const travelElapsed = Math.max(0, elapsed.current - Math.max(0, delay));
    if (travelElapsed > 0 && progress.current < 1) {
      const raw = duration > 0 ? Math.min(1, travelElapsed / duration) : 1;
      // Match the route marker’s eased, purposeful travel rather than a linear tick.
      progress.current = raw * raw * (3 - 2 * raw);
    }
    const lineMaterial = dashMeshes.line.material;
    if (lineMaterial instanceof MeshStandardMaterial) {
      lineMaterial.emissiveIntensity =
        0.72 + 0.24 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5.5));
    }

    const visibleCount = Math.max(
      0,
      Math.min(dashMeshes.count, Math.ceil(progress.current * dashMeshes.count)),
    );
    if (dashMeshes.line.count !== visibleCount) {
      dashMeshes.line.count = visibleCount;
      dashMeshes.casing.count = visibleCount;
    }

    const markerPos = getPointOnPolyline(vectors, totalLength, progress.current * totalLength);
    if (markerRef.current && markerPos) {
      markerRef.current.position.copy(markerPos);
      markerRef.current.scale.setScalar(
        1 + 0.08 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 7)),
      );
    }
  });

  if (!dashMeshes) return null;

  return (
    <group>
      <primitive object={dashMeshes.casing} />
      <primitive object={dashMeshes.line} />
      {/* Нижняя точка чуть крупнее маркера конца линии этажа — иначе две
          концентрические сферы одинакового радиуса дают z-fighting. */}
      <PointMarker position={from} color={START_POINT_COLOR} radius={markerRadius * 1.4} />
      <PointMarker position={to} color={END_POINT_COLOR} radius={markerRadius} />
      <group ref={markerRef}>
        <MovingMarker radius={markerRadius * 1.2} />
      </group>
    </group>
  );
}

// ==================== UpwardShaft ====================

export interface UpwardShaft {
  /** Конец линии текущего этажа (в координатах плана текущего этажа). */
  fromPoint: [number, number, number];
  /** Начало линии следующего этажа (в координатах плана следующего этажа). */
  toPoint: [number, number, number];
  /** Вертикальное расстояние между этажами. */
  gap: number;
  /** Направление перехода: 'up' — текущий уходит вниз, следующий сверху;
   *  'down' — текущий уходит вверх, целевой выезжает снизу. */
  direction: 'up' | 'down';
  duration?: number;
  /** Seconds before the connector begins, matching the camera settle-in. */
  delay?: number;
}

// ==================== FloorScene ====================

function RouteDestinationMarker({
  position,
  name,
  logoUrl,
  categoryIconUrl,
}: {
  position: [number, number, number];
  name: string;
  logoUrl: string;
  categoryIconUrl?: string;
}) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const icon = [logoUrl, categoryIconUrl].find((url) => url && !failedImages.includes(url));
  return (
    <Html position={position} center zIndexRange={[4, 1]} style={{ pointerEvents: 'none' }}>
      <div className={styles.routeDestination} data-route-destination>
        {icon ? (
          <img src={icon} alt="" onError={() => setFailedImages((failed) => [...failed, icon])} />
        ) : <Store size={20} aria-hidden="true" />}
        <span>{name}</span>
      </div>
    </Html>
  );
}

export function FloorScene({
  gltf,
  groupRef,
  metrics,
  route,
  routeSegmentIndex = 0,
  destinationStore,
  activeFloor,
  onReachTransfer,
  upwardShaft = null,
  debug = false,
  textures = [],
  stores = [],
  onStoreClick,
  selectedStoreId,
  evacuationStairs = [],
  panelMarkers = [],
  onEvacuationRouteStart,
  routeAnimationPaused = false,
  routeSegmentCompleted = false,
  onRouteSegmentComplete,
  routeCamera,
  routeAnimationStyle = 'classic',
}: {
  gltf: GLTF;
  groupRef?: React.RefObject<Group | null>;
  metrics: PlanMetrics | null;
  route: ApiRouteToStoreResponse | null;
  routeSegmentIndex?: number;
  destinationStore?: { name: string; logoUrl: string; categoryIconUrl?: string };
  activeFloor: number;
  onReachTransfer?: (nextFloor: number) => void;
  upwardShaft?: UpwardShaft | null;
  debug?: boolean;
  textures?: ApiFloorTexture[];
  stores?: ApiStore[];
  onStoreClick?: (store: ApiStore) => void;
  selectedStoreId?: string;
  evacuationStairs?: ApiRouteNode[];
  panelMarkers?: ApiRouteNode[];
  onEvacuationRouteStart?: () => void;
  routeAnimationPaused?: boolean;
  routeSegmentCompleted?: boolean;
  onRouteSegmentComplete?: (segmentIndex: number) => void;
  routeCamera?: RouteCameraView;
  routeAnimationStyle?: RouteAnimationStyle | 'classic';
}) {
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  const routeAnimationPausedRef = useRef(routeAnimationPaused);
  routeAnimationPausedRef.current = routeAnimationPaused;

  const meshByName = useMemo(() => {
    const map = new Map<string, THREE.Mesh[]>();
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const name = child.userData?.name || child.name;
        if (!name) return;
        const list = map.get(name) || [];
        list.push(child);
        map.set(name, list);
      }
    });
    return map;
  }, [scene]);

  useEffect(() => {
    const activeTextures = textures.filter((t) => t.asset?.url);
    if (activeTextures.length === 0) return;

    const loader = new TextureLoader();
    const textureCache = new Map<string, THREE.Texture>();
    let cancelled = false;

    const originalMaterials = new Map<THREE.Mesh, {
      map: THREE.Texture | null;
      alphaMap: THREE.Texture | null;
      emissiveMap: THREE.Texture | null;
      transparent: boolean;
      opacity: number;
      alphaTest: number;
      emissive: THREE.Color;
      emissiveIntensity: number;
    }>();

    const applyTexture = (
      mesh: THREE.Mesh,
      texture: THREE.Texture,
      cfg: ApiFloorTexture,
    ) => {
      const material =
        cfg.materialSlot !== null && cfg.materialSlot !== undefined
          ? Array.isArray(mesh.material)
            ? mesh.material[parseInt(cfg.materialSlot, 10)]
            : mesh.material
          : mesh.material;

      if (!(material instanceof MeshStandardMaterial)) return;

      if (!originalMaterials.has(mesh)) {
        originalMaterials.set(mesh, {
          map: material.map,
          alphaMap: material.alphaMap,
          emissiveMap: material.emissiveMap,
          transparent: material.transparent,
          opacity: material.opacity,
          alphaTest: material.alphaTest,
          emissive: material.emissive.clone(),
          emissiveIntensity: material.emissiveIntensity,
        });
      }

      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.offset.set(cfg.positionX ?? 0, cfg.positionY ?? 0);
      texture.repeat.set(cfg.scaleX ?? 1, cfg.scaleY ?? 1);
      texture.rotation = (cfg.rotation ?? 0) * (Math.PI / 180);
      texture.needsUpdate = true;

      material.transparent = true;

      switch (cfg.blendMode) {
        case 'alphaMap':
          material.alphaMap = texture;
          material.alphaTest = 0;
          break;
        case 'emissiveMap':
          material.emissiveMap = texture;
          material.emissive = new THREE.Color(0xffffff);
          material.emissiveIntensity = 1;
          break;
        case 'normal':
        default:
          material.map = texture;
          break;
      }

      material.opacity = cfg.opacity ?? 1;
      material.needsUpdate = true;
    };

    const loadAndApply = async () => {
      for (const cfg of activeTextures) {
        if (cancelled) return;

        const url = cfg.asset!.url;
        let texture = textureCache.get(url);

        if (!texture) {
          try {
            texture = await new Promise<THREE.Texture>((resolve, reject) => {
              loader.load(
                url,
                (tex) => resolve(tex),
                undefined,
                (err) => reject(err),
              );
            });
            textureCache.set(url, texture);
          } catch {
            continue;
          }
        }

        if (cancelled) return;

        const meshes = meshByName.get(cfg.targetMesh);
        if (!meshes || meshes.length === 0) continue;

        for (const mesh of meshes) {
          applyTexture(mesh, texture, cfg);
        }
      }
    };

    loadAndApply();

    return () => {
      cancelled = true;
      for (const texture of textureCache.values()) {
        texture.dispose();
      }
      for (const [mesh, original] of originalMaterials.entries()) {
        if (!(mesh.material instanceof MeshStandardMaterial)) continue;
        mesh.material.map = original.map;
        mesh.material.alphaMap = original.alphaMap;
        mesh.material.emissiveMap = original.emissiveMap;
        mesh.material.transparent = original.transparent;
        mesh.material.opacity = original.opacity;
        mesh.material.alphaTest = original.alphaTest;
        mesh.material.emissive.copy(original.emissive);
        mesh.material.emissiveIntensity = original.emissiveIntensity;
        mesh.material.needsUpdate = true;
      }
    };
  }, [textures, meshByName]);

  // 1) Считаем bbox, масштаб и итоговый размер модели в МИРОВЫХ единицах.
  //    Модель приводится к plan-габаритам (width x height) и центрируется,
  //    поэтому её мировые габариты равны size * uniformScale.
  const { uniformScale, modelWorldSize, sizeValid } = useMemo(() => {
    // Мировые матрицы могли ещё не пересчитаться (первый кадр после HMR-ремоунта)
    // → Box3 вернул бы size 0 → фолбэк uniformScale = 1 → модель x100. Форсируем.
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    box.getSize(size);
    if (metrics && size.x > 0 && size.z > 0) {
      const s = Math.min(metrics.width / size.x, metrics.height / size.z);
      if (isFinite(s) && s > 0) {
        return { uniformScale: s, modelWorldSize: size.clone().multiplyScalar(s), sizeValid: true };
      }
    }
    return { uniformScale: 1, modelWorldSize: size.clone(), sizeValid: false };
  }, [scene, metrics]);

  // 2) Центрирование делаем ВНУТРИ группы, ПОСЛЕ её масштаба.
  //    Это принципиально: T * S != S * T, и если мы применим позицию
  //    к родителю вместе со scale, получим неправильное смещение.
  //    Здесь: outer — scale; inner — position = -center (в масштабированной СК).
  const center = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const c = new Vector3();
    box.getCenter(c);
    return c;
  }, [scene]);

  // planToScene уже отдаёт координаты в мировой системе (габарит этажа,
  // центрированный по X/Z). Дополнительного масштабирования/смещения не нужно.
  const planToScene = useCallback(
    (p: { x: number; y: number; z?: number | null }): [number, number, number] => {
      const w = metrics?.width ?? 1;
      const h = metrics?.height ?? 1;
      return [p.x - w / 2, p.z ?? 0, p.y - h / 2];
    },
    [metrics],
  );

  // Маркеры пожарных лестниц этажа — доступны всегда, маршрут не нужен.
  const evacuationStairMarkers = useMemo(
    () =>
      (evacuationStairs ?? []).map((stair) => ({
        id: stair.id,
        position: planToScene(stair),
      })),
    [evacuationStairs, planToScene],
  );

  // Эвакуационная линия: точки сегментов лестницы на текущем этаже.
  const evacuationPoints = useMemo(() => {
    const segments = route?.evacuation?.route?.segments ?? [];
    const points = segments
      .filter((segment) => segment.floorNumber === activeFloor)
      .flatMap((segment) => segment.points.map(planToScene));
    return points as [number, number, number][];
  }, [route, activeFloor, planToScene]);

  // Линия эвакуации стартует только на цельном этаже маршрута: пока панель
  // ведёт посетителя через лифт, показывать путь до лестницы преждевременно.
  const isRouteDestinationFloor = useMemo(() => {
    if (!route?.segments?.length) return false;
    return route.segments[route.segments.length - 1].floorNumber === activeFloor;
  }, [route, activeFloor]);

  const [evacuationRouteVisible, setEvacuationRouteVisible] = useState(false);
  const evacuationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setEvacuationRouteVisible(false);
  }, [route, activeFloor]);

  useEffect(
    () => () => {
      if (evacuationTimerRef.current) {
        clearTimeout(evacuationTimerRef.current);
        evacuationTimerRef.current = null;
      }
    },
    [],
  );

  // Координаты узла z отсчитываются от НИЗА модели (как в редакторе), поэтому
  // опускаем группу маршрута на -halfHeight: точки стоят на заданных
  // координатах (на полу), а не левитируют. +2 исключает z-fighting.
  const routeLiftY = useMemo(() => {
    const halfHeight = modelWorldSize.y / 2;
    return -halfHeight + 2;
  }, [modelWorldSize.y]);

  const lastSegment = route?.segments?.at(-1);
  const lastRoutePoint = route?.routePath?.at(-1);
  const destinationPoint = lastSegment?.points.at(-1) ?? lastRoutePoint;
  const destinationPosition = destinationStore && destinationPoint &&
    (lastSegment?.floorNumber ?? lastRoutePoint?.floorNumber) === activeFloor
    ? planToScene(destinationPoint)
    : null;

  const routeOverlay = useMemo(() => {
    if (!route || route.routePath.length < 1) return null;
    const activeSegment = getRouteSegment(route, routeSegmentIndex);
    if (!activeSegment || activeSegment.floorNumber !== activeFloor) return null;
    const points = activeSegment.points.map(planToScene);
    if (points.length < 1) return null;
    const start = points[0];
    const end = points[points.length - 1];

    const nextFloor = getNextRouteFloor(route, routeSegmentIndex);
    const handleComplete = () => {
      onRouteSegmentComplete?.(routeSegmentIndex);
      if (nextFloor != null) {
        onReachTransfer?.(nextFloor);
        return;
      }

      // Посетитель дошёл до магазина: через паузу запускаем эвакуационную
      // линию другим цветом — до ближайшей пожарной лестницы.
      if (!isRouteDestinationFloor || evacuationPoints.length < 2) return;
      if (evacuationTimerRef.current) {
        clearTimeout(evacuationTimerRef.current);
      }
      evacuationTimerRef.current = setTimeout(() => {
        evacuationTimerRef.current = null;
        setEvacuationRouteVisible(true);
        onEvacuationRouteStart?.();
      }, EVACUATION_ROUTE_DELAY_MS);
    };

    return (
      <group>
        <AnimatedRouteLine
          key={routeSegmentIndex}
          points={points}
          routeCamera={routeCamera}
          playbackRoute={route}
          returnAfterArrival={nextFloor == null}
          onComplete={handleComplete}
          pausedRef={routeAnimationPausedRef}
          initialCompleted={routeSegmentCompleted}
          animationStyle={routeAnimationStyle}
        />
        <mesh position={start}>
          <sphereGeometry args={[3, 16, 16]} />
          <meshStandardMaterial color="#F59E0B" emissive="#F59E0B" emissiveIntensity={0.6} />
        </mesh>
        <mesh position={end}>
          <sphereGeometry args={[3, 16, 16]} />
          <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={0.6} />
        </mesh>
      </group>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, planToScene, activeFloor, routeSegmentIndex, routeSegmentCompleted, routeAnimationStyle, routeCamera]);

  const shaft = useMemo(() => {
    if (!upwardShaft) return null;
    const toY = upwardShaft.direction === 'up' ? upwardShaft.gap : -upwardShaft.gap;
    return (
      <AnimatedShaftLine
        from={upwardShaft.fromPoint}
        to={[upwardShaft.toPoint[0], toY, upwardShaft.toPoint[2]]}
        duration={upwardShaft.duration}
        delay={upwardShaft.delay}
      />
    );
  }, [upwardShaft]);

  // Без габаритов этажа (metrics) или с невалидным size масштаб модели уходит
  // в фолбэк = 1, и она на кадр становится «сырой» (x100) — например, при
  // HMR-ремоунте. Поэтому не рендерим модель, пока данные не готовы.
  if (!metrics || !sizeValid) return null;

  return (
    <>
      {debug && <axesHelper args={[500]} />}
      <group ref={groupRef} scale={uniformScale}>
        <group position={[-center.x, -center.y, -center.z]}>
          <primitive object={scene} />
        </group>
      </group>
{metrics?.width === 900 && metrics?.height === 600 && !routeAnimationPaused && (
  <InfrastructureLayer floor={activeFloor} elevation={modelWorldSize.y / 2 + 1.5} stores={stores} selectedStoreId={selectedStoreId} onStoreClick={onStoreClick} />
)}
{metrics?.width === 900 && metrics?.height === 600 && stores.length > 0 && !routeAnimationPaused && (
  <StoreLabelLayer stores={stores} floor={activeFloor} elevation={modelWorldSize.y / 2 + 1} onStoreClick={onStoreClick} selectedStoreId={selectedStoreId} />
)}
      {destinationStore && destinationPosition ? (
        <RouteDestinationMarker
          position={[destinationPosition[0], modelWorldSize.y / 2 + 2, destinationPosition[2]]}
          name={destinationStore.name}
          logoUrl={destinationStore.logoUrl}
          categoryIconUrl={destinationStore.categoryIconUrl}
        />
      ) : null}
      {routeOverlay || shaft || panelMarkers.length > 0 || evacuationStairMarkers.length > 0 ? (
        <group position={[0, routeLiftY, 0]}>
          {routeOverlay}
          {shaft}
          {panelMarkers.map((marker) => (
            <PanelMarker key={marker.id} position={planToScene(marker)} />
          ))}
          {evacuationRouteVisible && evacuationStairMarkers.map((marker) => (
            <EvacuationStairsMarker key={marker.id} position={marker.position} />
          ))}
          {evacuationRouteVisible && evacuationPoints.length >= 2 ? (
            <AnimatedRouteLine
              points={evacuationPoints}
              color={EVACUATION_ROUTE_COLOR}
              casingColor={EVACUATION_ROUTE_CASING_COLOR}
            />
          ) : null}
        </group>
      ) : null}
    </>
  );
}
