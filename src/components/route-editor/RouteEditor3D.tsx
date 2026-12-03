import { Suspense, useMemo, useRef, useState, useEffect, useLayoutEffect } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useLoader } from '@react-three/fiber';
import { Object3D, Vector3, Box3, MOUSE } from 'three';
import type { Group } from 'three';
import type { ApiRouteNode, ApiRouteEdge, ApiRouteNodeType, ApiStore } from '@api/types';
import { StoreLabelLayer } from '@components/MallMap/StoreLabelLayer';
import { InfrastructureLayer } from '@components/MallMap/InfrastructureLayer';

export interface FloorPlanMetrics {
  width: number;
  height: number;
}

function resolveModelScale(
  model: Object3D,
  metrics: FloorPlanMetrics | null,
): { scale: number; center: Vector3 } {
  const box = new Box3().setFromObject(model);
  const size = new Vector3();
  const center = new Vector3();
  box.getSize(size);
  box.getCenter(center);

  const baseScale = 1;
  if (!metrics || size.x === 0 || size.z === 0) {
    return { scale: baseScale, center };
  }

  const scaleX = metrics.width / size.x;
  const scaleZ = metrics.height / size.z;
  const scale = Math.min(scaleX, scaleZ) || baseScale;
  return { scale, center };
}

function planToScene(
  node: { x: number; y: number; z?: number | null },
  metrics: FloorPlanMetrics | null,
): [number, number, number] {
  if (!metrics) {
    return [node.x, (node.z ?? 0) || 0, node.y];
  }
  const sceneX = node.x - metrics.width / 2;
  const sceneZ = node.y - metrics.height / 2;
  const sceneY = (node.z ?? 0) || 0;
  return [sceneX, sceneY, sceneZ];
}

const NODE_COLORS: Record<ApiRouteNodeType, string> = {
  ROUTE_POINT: '#3B82F6',
  ENTRANCE: '#22C55E',
  PANEL: '#F59E0B',
  STORE_ANCHOR: '#EF4444',
  ELEVATOR: '#A855F7',
  ESCALATOR: '#A855F7',
  STAIRS: '#A855F7',
  TOILET: '#14B8A6',
  INFO_DESK: '#14B8A6',
  OTHER: '#64748B',
};

function FloorModel({
  url,
  groupRef,
  onClick,
  metrics,
}: {
  url: string;
  groupRef?: React.RefObject<Group | null>;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  metrics: FloorPlanMetrics | null;
}) {
  const gltf = useLoader(GLTFLoader, url);
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    return cloned;
  }, [gltf]);

  const { scale, center } = useMemo(
    () => resolveModelScale(scene, metrics),
    [scene, metrics],
  );

  return (
    <group
      ref={groupRef}
      onClick={onClick}
      scale={scale}
      position={[-center.x * scale, -center.y * scale, -center.z * scale]}
    >
      <primitive object={scene} />
    </group>
  );
}

function RouteGraph({
  nodes,
  edges,
  selectedNodeId,
  pendingFromId,
  onNodeClick,
  metrics,
  interactive,
  selectedEdgeId,
  onEdgeClick,
}: {
  nodes: ApiRouteNode[];
  edges: ApiRouteEdge[];
  selectedNodeId: string | null;
  pendingFromId: string | null;
  onNodeClick: (id: string) => void;
  metrics: FloorPlanMetrics | null;
  interactive: boolean;
  selectedEdgeId: string | null;
  onEdgeClick: (id: string) => void;
}) {
  const nodeById = useMemo(() => {
    const map = new Map<string, ApiRouteNode>();
    for (const node of nodes) map.set(node.id, node);
    return map;
  }, [nodes]);

  return (
    <group>
      {edges.map((edge) => {
        const from = nodeById.get(edge.fromNodeId);
        const to = nodeById.get(edge.toNodeId);
        if (!from || !to) return null;
        const points = [planToScene(from, metrics), planToScene(to, metrics)];
        const isSelected = edge.id === selectedEdgeId;
        return (
          <group key={edge.id}>
            <Line
              points={points}
              color={isSelected ? '#F59E0B' : edge.isActive ? '#94A3B8' : '#F87171'}
              lineWidth={isSelected ? 4 : 2}
              dashed={!edge.isActive && !isSelected}
            />
            {interactive ? (
              // Невидимая толстая линия-хитбокс: ребро проще выбрать кликом,
              // не попадая точно в тонкую видимую линию.
              <Line
                points={points}
                color="#FFFFFF"
                lineWidth={14}
                transparent
                opacity={0}
                onClick={(e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation();
                  onEdgeClick(edge.id);
                }}
              />
            ) : null}
          </group>
        );
      })}

      {nodes.map((node) => {
        const position = planToScene(node, metrics);
        const color = NODE_COLORS[node.type] ?? '#64748B';
        const isSelected = node.id === selectedNodeId;
        const isPending = node.id === pendingFromId;
        // Выделение без увеличения: радиус всегда одинаковый, меняется только
        // цвет (белый) и свечение.
        const radius = 3.5;
        // В режимах «+ Узел» и «Переместить» узлы не перехватывают клик:
        // иначе клик рядом с существующим узлом (например, якорём магазина)
        // выбирает его вместо добавления/перемещения точки вплотную.
        const handleClick = interactive
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onNodeClick(node.id);
            }
          : undefined;
        return (
          <group key={node.id} position={position}>
            <mesh onClick={handleClick}>
              <sphereGeometry args={[radius, 16, 16]} />
              <meshStandardMaterial
                color={isSelected || isPending ? '#FFFFFF' : color}
                emissive={color}
                emissiveIntensity={isSelected || isPending ? 0.9 : 0.4}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export type RouteEditorMode = 'select' | 'add' | 'connect' | 'move';

/** Слои иконок магазинов и инфраструктуры — копия главной карты для наглядности.
 *  Работают только для плана 900×600 (как на публичной карте). */
function ModelLayers({
  url,
  metrics,
  floorNumber,
  stores,
  selectedStoreId,
  onStoreClick,
}: {
  url: string;
  metrics: FloorPlanMetrics | null;
  floorNumber: number;
  stores: ApiStore[];
  selectedStoreId?: string;
  onStoreClick?: (store: ApiStore) => void;
}) {
  const gltf = useLoader(GLTFLoader, url);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  const elevation = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    box.getSize(size);
    const { scale } = resolveModelScale(scene, metrics);
    return (size.y * scale) / 2 + 1.5;
  }, [scene, metrics]);

  if (!metrics || metrics.width !== 900 || metrics.height !== 600) return null;
  return (
    <>
      <InfrastructureLayer
        floor={floorNumber}
        elevation={elevation}
        stores={stores}
        selectedStoreId={selectedStoreId}
        onStoreClick={onStoreClick}
      />
      {stores.length > 0 ? (
        <StoreLabelLayer
          stores={stores}
          floor={floorNumber}
          elevation={elevation + 0.5}
          onStoreClick={onStoreClick}
          selectedStoreId={selectedStoreId}
        />
      ) : null}
    </>
  );
}

/** Подгоняет камеру под габариты плана, чтобы модель занимала максимум
 *  экрана (меньше пустого поля — удобнее ставить точки). */
function FitCamera({ metrics }: { metrics: FloorPlanMetrics | null }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  // Подгоняем камеру только при смене этажа (или первом рендере), но НЕ на
  // каждый ресайз canvas: иначе зум сбрасывался бы при появлении/исчезновении
  // подсказок в тулбаре (например, при соединении узлов).
  const fittedKey = useRef('');
  useLayoutEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    const key = `${metrics?.width ?? 900}x${metrics?.height ?? 600}`;
    if (fittedKey.current === key) return;
    fittedKey.current = key;
    const planW = metrics?.width ?? 900;
    const planH = metrics?.height ?? 600;
    const aspect = size.width / size.height;
    const fov = ((camera as { fov?: number }).fov ?? 50) * (Math.PI / 180);
    const tan = Math.tan(fov / 2);
    const distH = planH / 2 / tan;
    const distW = planW / 2 / (tan * aspect);
    const dist = Math.max(distH, distW) * 1.08;
    camera.position.set(0, dist, 0.001);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix?.();
  }, [camera, size.width, size.height, metrics?.width, metrics?.height]);
  return null;
}

interface RouteEditor3DProps {
  modelUrl: string | null;
  floorId: string;
  nodes: ApiRouteNode[];
  edges: ApiRouteEdge[];
  selectedNodeId: string | null;
  pendingFromId: string | null;
  mode: RouteEditorMode;
  metrics: FloorPlanMetrics | null;
  stores?: ApiStore[];
  floorNumber?: number;
  selectedStoreId?: string;
  onStoreClick?: (store: ApiStore) => void;
  onAddNode: (coords: { x: number; y: number; z: number }) => void;
  onMoveNode: (coords: { x: number; y: number; z: number }) => void;
  onNodeClick: (id: string) => void;
  selectedEdgeId: string | null;
  onEdgeClick: (id: string | null) => void;
}

export default function RouteEditor3D({
  modelUrl,
  nodes,
  edges,
  selectedNodeId,
  pendingFromId,
  mode,
  metrics,
  stores = [],
  floorNumber = 0,
  selectedStoreId,
  onStoreClick,
  onAddNode,
  onMoveNode,
  onNodeClick,
  selectedEdgeId,
  onEdgeClick,
}: RouteEditor3DProps) {
  const modelGroupRef = useRef<Group | null>(null);
  const [error, setError] = useState(false);

  if (!modelUrl || !modelUrl.endsWith('.glb')) {
    return (
      <div style={{ padding: 24, color: '#64748B' }}>
        {!modelUrl
          ? 'Нет 3D-модели этажа для редактирования.'
          : `Некорректный URL модели: ${modelUrl}`}
      </div>
    );
  }

  const halfWidth = metrics ? metrics.width / 2 : 450;
  const halfHeight = metrics ? metrics.height / 2 : 300;

  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
      {error ? (
        <div style={{ padding: 24, color: '#EF4444' }}>
          Ошибка загрузки 3D-модели.
        </div>
      ) : (
        <Canvas
          camera={{ position: [0, 1200, 0.001], fov: 50, near: 0.1, far: 100000000 }}
          onCreated={() => setError(false)}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[10, 20, 10]} intensity={1.2} />
          <Suspense fallback={null}>
            <FloorModel
              url={modelUrl}
              groupRef={modelGroupRef}
              metrics={metrics}
              onClick={(e: ThreeEvent<MouseEvent>) => {
                if (mode !== 'add' && mode !== 'move') {
                  onEdgeClick(null);
                  return;
                }
                e.stopPropagation();
                const p = e.point;
                const coords = {
                  x: Math.round(p.x + halfWidth),
                  y: Math.round(p.z + halfHeight),
                  z: Math.round(Math.max(0, p.y)),
                };
                if (mode === 'add') {
                  onAddNode(coords);
                } else {
                  onMoveNode(coords);
                }
              }}
            />
          </Suspense>

          <RouteGraph
            nodes={nodes}
            edges={edges}
            selectedNodeId={selectedNodeId}
            pendingFromId={pendingFromId}
            metrics={metrics}
            onNodeClick={onNodeClick}
            interactive={mode === 'select' || mode === 'connect'}
            selectedEdgeId={selectedEdgeId}
            onEdgeClick={onEdgeClick}
          />

          <Suspense fallback={null}>
            <ModelLayers
              url={modelUrl}
              metrics={metrics}
              floorNumber={floorNumber}
              stores={stores}
              selectedStoreId={selectedStoreId}
              onStoreClick={onStoreClick}
            />
          </Suspense>

          <FitCamera metrics={metrics} />

          <OrbitControls
            makeDefault
            target={[0, 0, 0]}
            enableRotate={mode === 'select'}
            enableZoom
            enablePan
            enableDamping
            dampingFactor={0.08}
            minPolarAngle={0}
            maxPolarAngle={Math.PI / 6}
            minAzimuthAngle={0}
            maxAzimuthAngle={0}
            mouseButtons={{
              LEFT: mode === 'select' ? MOUSE.ROTATE : MOUSE.PAN,
              MIDDLE: MOUSE.DOLLY,
              RIGHT: MOUSE.PAN,
            }}
          />
        </Canvas>
      )}
    </div>
  );
}
