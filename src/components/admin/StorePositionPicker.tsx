import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF } from '@react-three/drei';
import { MOUSE, Box3, Vector3 } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import Modal from '@components/admin/Modal';
import { fetchFloorScene } from '@api/floors';
import { resolveModelUrl } from '@utils/floors';
import styles from '@styles/AdminPage.module.css';

// Модели этажей сжаты Draco — локальный декодер (офлайн-киоск).
useGLTF.setDecoderPath('/draco/');

const PLAN_W = 900;
const PLAN_H = 600;

function planToScene(x: number, y: number, z = 0): [number, number, number] {
  return [x - PLAN_W / 2, z, y - PLAN_H / 2];
}

function FitCamera({ dist }: { dist: number }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const fitted = useRef(false);
  if (!fitted.current && size.width > 0) {
    fitted.current = true;
    const aspect = size.width / size.height;
    const fov = ((camera as { fov?: number }).fov ?? 50) * (Math.PI / 180);
    const tan = Math.tan(fov / 2);
    const d = Math.max(PLAN_H / 2 / tan, PLAN_W / 2 / (tan * aspect)) * 1.08;
    camera.position.set(0, d || dist, 0.001);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix?.();
  }
  return null;
}

function Model({ url, onClick }: { url: string; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const { scene } = useGLTF(url);
  const { size, center, scale } = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const s = new Vector3();
    box.getSize(s);
    const c = new Vector3();
    box.getCenter(c);
    const k = Math.min(PLAN_W / (s.x || 1), PLAN_H / (s.z || 1));
    return { size: s, center: c, scale: k };
  }, [scene]);
  return (
    <group scale={scale} onClick={onClick}>
      <group position={[-center.x, -center.y, -center.z]}>
        <primitive object={scene} />
      </group>
    </group>
  );
}

export type StorePositionPickerProps = {
  open: boolean;
  floorId: string;
  floorNumber?: number;
  initialX: string;
  initialY: string;
  title?: string;
  marker?: ReactNode;
  referenceMarkers?: { id: string; x: number; y: number; content: ReactNode }[];
  onClose: () => void;
  onPick: (x: number, y: number) => void;
};

export default function StorePositionPicker({
  open,
  floorId,
  floorNumber,
  initialX,
  initialY,
  title = 'Позиция магазина на карте',
  marker,
  referenceMarkers = [],
  onClose,
  onPick,
}: StorePositionPickerProps) {
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ x: number; y: number } | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!open || !floorId) return;
    const controller = new AbortController();
    setPicked(initialX && initialY ? { x: Number(initialX), y: Number(initialY) } : null);
    setModelUrl(null);
    setLoadError(false);
    fetchFloorScene(floorId, controller.signal)
      .then((scene) => {
        if (controller.signal.aborted) return;
        const url = resolveModelUrl(floorNumber, scene.floor.modelAsset?.url ?? null);
        setModelUrl(url);
        setLoadError(!url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [open, floorId, floorNumber, initialX, initialY]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const x = Math.round(Math.min(PLAN_W, Math.max(0, e.point.x + PLAN_W / 2)));
    const y = Math.round(Math.min(PLAN_H, Math.max(0, e.point.z + PLAN_H / 2)));
    setPicked({ x, y });
  };

  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className={styles.muted}>
          Кликните по полу этажа, чтобы поставить маркер. Координаты плана 900×600.
          {referenceMarkers.length > 0 ? ' Уже добавленные объекты показаны на плане.' : ''}
        </p>
        <div style={{ height: 420, border: '1px solid var(--admin-line)', borderRadius: 10, overflow: 'hidden', background: '#eef2f7' }}>
          {modelUrl ? (
            <Canvas camera={{ position: [0, 800, 0.001], fov: 50 }}>
              <color attach="background" args={['#eef2f7']} />
              <ambientLight intensity={0.85} />
              <directionalLight position={[300, 800, 200]} intensity={0.6} />
              <Suspense fallback={null}>
                <Model url={modelUrl} onClick={handleClick} />
              </Suspense>
              <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} onClick={handleClick}>
                <planeGeometry args={[PLAN_W, PLAN_H]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              {referenceMarkers.map(({ id, x, y, content }) => (
                <Html key={id} center position={planToScene(x, y, 14)} zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
                  {content}
                </Html>
              ))}
              {picked && marker ? (
                <Html center position={planToScene(picked.x, picked.y, 14)} zIndexRange={[32, 32]} style={{ pointerEvents: 'none' }}>
                  {marker}
                </Html>
              ) : picked ? (
                <mesh position={planToScene(picked.x, picked.y, 14)}>
                  <sphereGeometry args={[6, 16, 16]} />
                  <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.6} />
                </mesh>
              ) : null}
              <FitCamera dist={800} />
              <OrbitControls
                makeDefault
                target={[0, 0, 0]}
                enableRotate={false}
                enableZoom
                enablePan
                mouseButtons={{ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }}
              />
            </Canvas>
          ) : (
            <div className={styles.loading}>{loadError ? 'Не удалось загрузить модель этажа.' : 'Загрузка модели этажа…'}</div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className={styles.smallBtn} onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={!picked}
            onClick={() => picked && onPick(picked.x, picked.y)}
          >
            Готово
          </button>
        </div>
        {picked ? (
          <p className={styles.muted}>
            Выбрано: X {picked.x} · Y {picked.y}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}