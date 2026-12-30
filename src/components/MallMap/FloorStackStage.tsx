import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Group } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { FloorStageGroup } from './mapPerformance';
import { CAMERA_HEIGHT_DEFAULT } from './SceneCanvas';

function easeInOutCubic(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

// Более мягкий, «кинематографичный» профиль без резких стыков на 0.5.
function easeInOutQuint(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

const CAMERA_IN_RATIO = 0.28;
const CAMERA_OUT_RATIO = 0.28;
const NEXT_FLOOR_DELAY_SEC = 1.0;

export interface FloorStackStageProps {
  current: React.ReactNode;
  next: React.ReactNode;
  currentFloor: number;
  nextFloor?: number | null;
  nextReady: boolean;
  gap: number;
  direction: 'up' | 'down';
  active: boolean;
  duration: number;
  /** Final top-view camera position (already accounts for floor and current zoom). */
  normalCameraPosition?: [number, number, number];
  normalCameraTarget?: [number, number, number];
  onComplete?: () => void;
  controlsRef?: React.RefObject<OrbitControlsImpl | null>;
}

/**
 * Smoothly swaps the visible floor like a lift travelling between levels.
 * The current and upcoming scenes stay mounted together so the route animation
 * does not restart when the transfer begins. The vertical floor movement and
 * the animated route connector use the same middle part of the timeline.
 */
export default function FloorStackStage({
  current,
  next,
  currentFloor,
  nextFloor,
  nextReady,
  gap,
  direction,
  active,
  duration,
  normalCameraPosition,
  normalCameraTarget,
  onComplete,
  controlsRef,
}: FloorStackStageProps) {
  const movingRef = useRef<Group>(null);
  const currentRef = useRef<Group>(null);
  const nextRef = useRef<Group>(null);
  const elapsed = useRef(0);
  const finished = useRef(false);
  const wasActive = useRef(false);
  const dampingBeforeTransfer = useRef<boolean | null>(null);
  const angleLimitsBeforeTransfer = useRef<{
    minPolarAngle: number;
    maxPolarAngle: number;
    minAzimuthAngle: number;
    maxAzimuthAngle: number;
  } | null>(null);
  const startCameraPosition = useRef(new THREE.Vector3(0, CAMERA_HEIGHT_DEFAULT, 0.001));
  const startCameraTarget = useRef(new THREE.Vector3(0, 0, 0));
  // Конечная камера перехода фиксируется в момент его старта: после onComplete
  // пропсы normalCamera* успевают пересчитаться под уже новый сегмент маршрута,
  // и восстановление по ним сбрасывало вид в центр карты.
  const endCameraPosition = useRef(new THREE.Vector3(0, CAMERA_HEIGHT_DEFAULT, 0.001));
  const endCameraTarget = useRef(new THREE.Vector3(0, 0, 0));

  const isUp = direction === 'up';
  const normalPosX = normalCameraPosition?.[0] ?? 0;
  const normalPosY = normalCameraPosition?.[1] ?? CAMERA_HEIGHT_DEFAULT;
  const normalPosZ = normalCameraPosition?.[2] ?? 0.001;
  const normalTargetX = normalCameraTarget?.[0] ?? 0;
  const normalTargetY = normalCameraTarget?.[1] ?? 0;
  const normalTargetZ = normalCameraTarget?.[2] ?? 0;

  // Профильный вид: камера уходит вбок и чуть выше центра этажей, чтобы было
  // видно ребро/толщину карты и вертикальный разнос этажей во время перехода.
  // Дистанция уменьшена, чтобы карта была ближе в момент перехода.
  const sidePos = new THREE.Vector3(0, gap * 0.2, gap * 1);
  // Keep the stacked pair centred while the floors pass each other. Targeting
  // +/- gap/2 made the camera drift toward one floor and then snap back.
  const sideTarget = new THREE.Vector3(0, 0, 0);
  const normalPos = useMemo(
    () => new THREE.Vector3(normalPosX, normalPosY, normalPosZ),
    [normalPosX, normalPosY, normalPosZ],
  );
  const normalTarget = useMemo(
    () => new THREE.Vector3(normalTargetX, normalTargetY, normalTargetZ),
    [normalTargetX, normalTargetY, normalTargetZ],
  );
  const tmpPosition = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();

  useLayoutEffect(() => {
    const moving = movingRef.current;
    const upcoming = nextRef.current;
    const controls = controlsRef?.current;
    if (!moving) return;

    moving.position.y = 0;
    if (upcoming) upcoming.position.y = isUp ? gap : -gap;
    if (currentRef.current) {
      currentRef.current.position.y = 0;
      currentRef.current.visible = true;
    }

    if (active && !wasActive.current) {
      elapsed.current = 0;
      finished.current = false;
      endCameraPosition.current.copy(normalPos);
      endCameraTarget.current.copy(normalTarget);
      if (upcoming) upcoming.visible = false;
      if (controls?.object) {
        startCameraPosition.current.copy(controls.object.position);
        startCameraTarget.current.copy(controls.target);
      }
      if (controls) {
        dampingBeforeTransfer.current = Boolean(controls.enableDamping);
        angleLimitsBeforeTransfer.current = {
          minPolarAngle: controls.minPolarAngle,
          maxPolarAngle: controls.maxPolarAngle,
          minAzimuthAngle: controls.minAzimuthAngle,
          maxAzimuthAngle: controls.maxAzimuthAngle,
        };
        controls.enabled = false;
        // OrbitControls damping/angle clamps fight direct camera interpolation
        // during the transfer and prevent the intended profile view.
        controls.enableDamping = false;
        controls.minPolarAngle = 0;
        controls.maxPolarAngle = Math.PI;
        controls.minAzimuthAngle = -Infinity;
        controls.maxAzimuthAngle = Infinity;
        controls.update();
      }
    } else if (!active && wasActive.current) {
      if (upcoming) upcoming.visible = true;
      if (controls) {
        controls.target.copy(endCameraTarget.current);
        if (controls.object) {
          controls.object.position.copy(endCameraPosition.current);
          controls.object.updateProjectionMatrix();
        }
        controls.enabled = true;
        if (dampingBeforeTransfer.current !== null) {
          controls.enableDamping = dampingBeforeTransfer.current;
        }
        if (angleLimitsBeforeTransfer.current) {
          controls.minPolarAngle = angleLimitsBeforeTransfer.current.minPolarAngle;
          controls.maxPolarAngle = angleLimitsBeforeTransfer.current.maxPolarAngle;
          controls.minAzimuthAngle = angleLimitsBeforeTransfer.current.minAzimuthAngle;
          controls.maxAzimuthAngle = angleLimitsBeforeTransfer.current.maxAzimuthAngle;
        }
        dampingBeforeTransfer.current = null;
        angleLimitsBeforeTransfer.current = null;
        controls.update();
      }
    }

    wasActive.current = active;
  }, [active, gap, direction, controlsRef, isUp, normalPos, normalTarget, currentFloor, nextFloor]);

  useFrame((_, delta) => {
    const moving = movingRef.current;
    const upcoming = nextRef.current;
    if (!moving || !upcoming || !active) return;

    // Finish the initial camera turn while the model loads. Hold that view
    // until the destination can be rendered, then continue on the same timeline.
    const frameLimit = nextReady ? duration : duration * CAMERA_IN_RATIO;
    elapsed.current = Math.min(Math.max(0, frameLimit), elapsed.current + Math.min(delta, 0.05));
    const t = duration > 0 ? elapsed.current / duration : 1;
    const controls = controlsRef?.current;

    // Целевой этаж показываем с задержкой, чтобы в первые секунды перехода
    // не было видно "следующий" этаж поверх/вместо текущего.
    upcoming.visible = nextReady && elapsed.current >= NEXT_FLOOR_DELAY_SEC;

    // Camera moves to a profile view, holds while the route travels between
    // levels, then eases back to the exact top view used by the target floor.
    let cameraInT = 0;
    let cameraOutT = 0;
    if (t < CAMERA_IN_RATIO) {
      cameraInT = easeInOutQuint(t / CAMERA_IN_RATIO);
    } else if (t > 1 - CAMERA_OUT_RATIO) {
      cameraOutT = easeInOutQuint((t - (1 - CAMERA_OUT_RATIO)) / CAMERA_OUT_RATIO);
    }

    if (t < CAMERA_IN_RATIO) {
      tmpPosition.lerpVectors(startCameraPosition.current, sidePos, cameraInT);
      tmpTarget.lerpVectors(startCameraTarget.current, sideTarget, cameraInT);
    } else if (t <= 1 - CAMERA_OUT_RATIO) {
      tmpPosition.copy(sidePos);
      tmpTarget.copy(sideTarget);
    } else {
      tmpPosition.lerpVectors(sidePos, endCameraPosition.current, cameraOutT);
      tmpTarget.lerpVectors(sideTarget, endCameraTarget.current, cameraOutT);
    }

    // The same 60% time window is used by the animated shaft line. This makes
    // the glowing route marker arrive as the destination floor settles in.
    const travelStart = CAMERA_IN_RATIO;
    const travelEnd = 1 - CAMERA_OUT_RATIO;
    const floorT = easeInOutQuint((t - travelStart) / (travelEnd - travelStart));
    moving.position.y = (isUp ? -1 : 1) * gap * THREE.MathUtils.clamp(floorT, 0, 1);

    // После вертикального проезда старый этаж уже не нужен: при движении вниз
    // он остаётся над целевым этажом и перекрывает его, когда камера
    // возвращается в вид сверху. Скрываем его до завершения перехода.
    if (currentRef.current) currentRef.current.visible = t < travelEnd;

    if (controls?.object) {
      controls.object.position.copy(tmpPosition);
      controls.object.updateProjectionMatrix();
    }
    if (controls) {
      controls.target.copy(tmpTarget);
      controls.update();
    }

    if (nextReady && t >= 1 && !finished.current) {
      finished.current = true;
      moving.position.y = isUp ? -gap : gap;
      upcoming.position.y = isUp ? gap : -gap;
      // Keep OrbitControls disabled until React swaps the target scene and the
      // layout effect above restores the camera and controls in one step.
      onComplete?.();
    }
  }, -1);

  return (
    <group ref={movingRef}>
      <group key={currentFloor} ref={currentRef}>
        <FloorStageGroup.Provider value={currentRef}>{current}</FloorStageGroup.Provider>
      </group>
      {nextFloor != null && nextFloor !== currentFloor && (
        <group key={nextFloor} ref={nextRef}>
          <FloorStageGroup.Provider value={nextRef}>{next}</FloorStageGroup.Provider>
        </group>
      )}
    </group>
  );
}
