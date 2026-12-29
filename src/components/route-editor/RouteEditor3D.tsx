import {
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
  useLayoutEffect,
} from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Line, Grid, TransformControls, useGLTF } from '@react-three/drei';
import { Object3D, Vector3, Box3, MOUSE } from 'three';
import type { Mesh } from 'three';
import type { ApiRouteNode, ApiRouteEdge, ApiRouteNodeType, ApiStore } from '@api/types';
import { StoreLabelLayer } from '@components/MallMap/StoreLabelLayer';
import { InfrastructureLayer } from '@components/MallMap/InfrastructureLayer';

// Модели этажей сжаты Draco — используем локальный декодер (офлайн-киоск).
useGLTF.setDecoderPath('/draco/');

export interface FloorPlanMetrics {
  width: number;
  height: number;
}

/** Приводит точку к шагу сетки (или округляет, если привязка выключена). */
function quantize(value: number, step: number, snap: boolean): number {
  if (!snap || step <= 0) return Math.round(value);
  return Math.round(value / step) * step;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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

/** Перевод координат плана в мировые координаты сцены.
 *  `baseY` — опорная высота (низ модели), от которой отсчитывается z узла,
 *  поэтому узел стоит ровно на поверхности, по которой кликнули. */
function planToScene(
  node: { x: number; y: number; z?: number | null },
  metrics: FloorPlanMetrics | null,
  baseY: number,
): [number, number, number] {
  if (!metrics) {
    return [node.x, baseY + ((node.z ?? 0) || 0), node.y];
  }
  const sceneX = node.x - metrics.width / 2;
  const sceneZ = node.y - metrics.height / 2;
  const sceneY = baseY + ((node.z ?? 0) || 0);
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

/** Модель этажа: уже загруженная сцена + масштаб/центр, чтобы не грузить
 *  один и тот же GLB несколько раз и иметь единую систему координат. */
function FloorModel({
  scene,
  scale,
  center,
  onClick,
  onPointerMove,
  onPointerOut,
}: {
  scene: Object3D;
  scale: number;
  center: Vector3;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
}) {
  return (
    <group
      scale={scale}
      position={[-center.x * scale, -center.y * scale, -center.z * scale]}
      onClick={onClick}
      onPointerMove={onPointerMove}
      onPointerOut={onPointerOut}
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
  baseY,
  interactive,
  selectedEdgeId,
  onEdgeClick,
  hiddenNodeId,
}: {
  nodes: ApiRouteNode[];
  edges: ApiRouteEdge[];
  selectedNodeId: string | null;
  pendingFromId: string | null;
  onNodeClick: (id: string) => void;
  metrics: FloorPlanMetrics | null;
  baseY: number;
  interactive: boolean;
  selectedEdgeId: string | null;
  onEdgeClick: (id: string) => void;
  hiddenNodeId?: string | null;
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
        const points = [
          planToScene(from, metrics, baseY),
          planToScene(to, metrics, baseY),
        ];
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
        if (node.id === hiddenNodeId) return null;
        const position = planToScene(node, metrics, baseY);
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
  const gltf = useGLTF(url);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  const elevation = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    box.getSize(size);
    const { scale } = resolveModelScale(scene, metrics);
    // Маркеры привязаны к плоскости пола (низ модели), а не к верхушке
    // объёма: иначе в перспективе они визуально парят над этажом.
    return -(size.y * scale) / 2 + 2;
  }, [scene, metrics]);

  if (!metrics || metrics.width !== 900 || metrics.height !== 600) return null;
  return (
    <>
      <InfrastructureLayer
        floor={floorNumber}
        elevation={elevation + 0.5}
        stores={stores}
        selectedStoreId={selectedStoreId}
        onStoreClick={onStoreClick}
      />
      {stores.length > 0 ? (
        <StoreLabelLayer
          stores={stores}
          floor={floorNumber}
          elevation={elevation}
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

interface SceneProps {
  modelUrl: string;
  metrics: FloorPlanMetrics | null;
  nodes: ApiRouteNode[];
  edges: ApiRouteEdge[];
  selectedNodeId: string | null;
  pendingFromId: string | null;
  mode: RouteEditorMode;
  stores: ApiStore[];
  floorNumber: number;
  selectedStoreId?: string;
  onStoreClick?: (store: ApiStore) => void;
  onAddNode: (coords: { x: number; y: number; z: number }) => void;
  onMoveNode: (coords: { x: number; y: number; z: number }) => void;
  onNodeClick: (id: string) => void;
  selectedEdgeId: string | null;
  onEdgeClick: (id: string | null) => void;
  onBackgroundClick?: () => void;
  gridStep: number;
  snapEnabled: boolean;
  showGrid: boolean;
}

/** Всё содержимое сцены: грузит модель один раз, считает опорную плоскость
 *  (низ модели) и рисует сетку/узлы/ручки. */
function Scene({
  modelUrl,
  metrics,
  nodes,
  edges,
  selectedNodeId,
  pendingFromId,
  mode,
  stores,
  floorNumber,
  selectedStoreId,
  onStoreClick,
  onAddNode,
  onMoveNode,
  onNodeClick,
  selectedEdgeId,
  onEdgeClick,
  onBackgroundClick,
  gridStep,
  snapEnabled,
  showGrid,
}: SceneProps) {
  const gltf = useGLTF(modelUrl);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);

  const { scale, center, worldSize } = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    const c = new Vector3();
    box.getSize(size);
    box.getCenter(c);
    let s = 1;
    if (metrics && size.x > 0 && size.z > 0) {
      const sx = metrics.width / size.x;
      const sz = metrics.height / size.z;
      s = Math.min(sx, sz) || 1;
    }
    return { scale: s, center: c, worldSize: size.clone().multiplyScalar(s) };
  }, [scene, metrics]);

  // Опорная плоскость для z — НИЗ модели: узел ставится ровно на поверхность,
  // по которой кликнули (пол в проходе), а не левитирует над картой.
  const baseY = -worldSize.y / 2;
  // Сетка — на верхней поверхности модели (видна сверху), чуть выше пола.
  const planeY = worldSize.y / 2 + 0.3;

  const halfWidth = metrics ? metrics.width / 2 : 450;
  const halfHeight = metrics ? metrics.height / 2 : 300;

  // Non-null ref: TransformControls.object требует RefObject<Object3D> без null.
  const moveRef = useRef<Mesh>(null!);
  const [ghost, setGhost] = useState<{ x: number; y: number; z: number } | null>(
    null,
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  // Мировые координаты -> координаты плана (с привязкой и округлением).
  // z — высота над опорной плоскостью (низом модели), поэтому точка ложится
  // точно на кликнутую поверхность.
  const toPlanCoords = useCallback(
    (p: { x: number; y: number; z: number }) => {
      const rawX = p.x + halfWidth;
      const rawY = p.z + halfHeight;
      return {
        x: clamp(
          quantize(rawX, gridStep, snapEnabled),
          0,
          metrics?.width ?? Number.POSITIVE_INFINITY,
        ),
        y: clamp(
          quantize(rawY, gridStep, snapEnabled),
          0,
          metrics?.height ?? Number.POSITIVE_INFINITY,
        ),
        z: Math.max(0, Math.round(p.y - baseY)),
      };
    },
    [gridStep, snapEnabled, halfWidth, halfHeight, baseY, metrics],
  );

  const handleModelClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (mode !== 'add' && mode !== 'move') {
        onEdgeClick(null);
        onBackgroundClick?.();
        return;
      }
      // В режиме перемещения узел двигается ручкой (gizmо), а не кликом.
      if (mode === 'move') return;
      e.stopPropagation();
      onAddNode(toPlanCoords(e.point));
    },
    [mode, onAddNode, onEdgeClick, onBackgroundClick, toPlanCoords],
  );

  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (mode !== 'add') return;
      setGhost(toPlanCoords(e.point));
    },
    [mode, toPlanCoords],
  );

  const handlePointerOut = useCallback(() => setGhost(null), []);

  return (
    <>
      <FloorModel
        scene={scene}
        scale={scale}
        center={center}
        onClick={handleModelClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      />

      {showGrid ? (
        <Grid
          args={[metrics?.width ?? 900, metrics?.height ?? 600]}
          position={[0, planeY, 0]}
          cellSize={gridStep}
          cellThickness={0.6}
          cellColor="#94a3b8"
          sectionSize={gridStep * 5}
          sectionThickness={1}
          sectionColor="#3b82f6"
          infiniteGrid={false}
          fadeDistance={Math.max(1200, (metrics?.width ?? 900) * 2)}
          fadeStrength={1}
          followCamera={false}
          raycast={() => null}
        />
      ) : null}

      <RouteGraph
        nodes={nodes}
        edges={edges}
        selectedNodeId={selectedNodeId}
        pendingFromId={pendingFromId}
        metrics={metrics}
        baseY={baseY}
        onNodeClick={onNodeClick}
        interactive={mode === 'select' || mode === 'connect'}
        selectedEdgeId={selectedEdgeId}
        onEdgeClick={onEdgeClick}
        hiddenNodeId={mode === 'move' ? selectedNodeId : null}
      />

      {mode === 'add' && ghost ? (
        <mesh
          position={planToScene(ghost, metrics, baseY)}
          raycast={() => null}
        >
          <sphereGeometry args={[3.5, 16, 16]} />
          <meshBasicMaterial color="#22c55e" transparent opacity={0.6} wireframe />
        </mesh>
      ) : null}

      {mode === 'move' && selectedNode ? (
        <>
          {/* Ручка TransformControls цепляется к самому мешу через object={ref},
              иначе gizmо оказывается в начале координат (0,0,0), а не у узла. */}
          <mesh ref={moveRef} position={planToScene(selectedNode, metrics, baseY)}>
            <sphereGeometry args={[4.5, 16, 16]} />
            <meshStandardMaterial
              color="#FFFFFF"
              emissive={NODE_COLORS[selectedNode.type] ?? '#64748B'}
              emissiveIntensity={0.9}
            />
          </mesh>
          <TransformControls
            object={moveRef}
            mode="translate"
            translationSnap={gridStep}
            showY={false}
            onMouseUp={() => {
              const pos = moveRef.current?.position;
              if (!pos) return;
              onMoveNode(toPlanCoords(pos));
            }}
          />
        </>
      ) : null}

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
    </>
  );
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
  onBackgroundClick?: () => void;
  gridStep: number;
  snapEnabled: boolean;
  showGrid: boolean;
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
  onBackgroundClick,
  gridStep,
  snapEnabled,
  showGrid,
}: RouteEditor3DProps) {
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
          onPointerMissed={onBackgroundClick}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[10, 20, 10]} intensity={1.2} />
          <Suspense fallback={null}>
            <Scene
              modelUrl={modelUrl}
              metrics={metrics}
              nodes={nodes}
              edges={edges}
              selectedNodeId={selectedNodeId}
              pendingFromId={pendingFromId}
              mode={mode}
              stores={stores}
              floorNumber={floorNumber}
              selectedStoreId={selectedStoreId}
              onStoreClick={onStoreClick}
              onAddNode={onAddNode}
              onMoveNode={onMoveNode}
              onNodeClick={onNodeClick}
              selectedEdgeId={selectedEdgeId}
              onEdgeClick={onEdgeClick}
              onBackgroundClick={onBackgroundClick}
              gridStep={gridStep}
              snapEnabled={snapEnabled}
              showGrid={showGrid}
            />
          </Suspense>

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