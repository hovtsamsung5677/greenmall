import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchRouteNodes,
  fetchAllRouteNodes,
  createRouteNode,
  updateRouteNode,
  deleteRouteNode,
  type CreateRouteNodeInput,
} from '@api/routeNodes';
import {
  fetchRouteEdges,
  createRouteEdge,
  deleteRouteEdge,
} from '@api/routeEdges';
import { fetchFloors, fetchFloorScene } from '@api/floors';
import { fetchMapObjects } from '@api/mapObjects';
import { fetchStores } from '@api/categories';
import { resolveModelUrl } from '@utils/floors';
import type {
  ApiFloor,
  ApiRouteNode,
  ApiRouteEdge,
  ApiRouteNodeType,
  ApiMapObject,
  ApiMapObjectType,
  ApiRouteDirection,
  ApiStore,
} from '@api/types';
import {
  isDirectionalNodeType,
  normalizeDirection,
  ROUTE_DIRECTION_LABELS,
} from '@utils/direction';
import RouteEditor3D, { type RouteEditorMode } from './RouteEditor3D';
import RouteToolbar from './RouteToolbar';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { routeThemeQuery, updateRouteTheme } from '@api/routeTheme';
import styles from '@styles/RouteAdminPanel.module.css';

const NODE_TYPE_LABELS: Record<ApiRouteNodeType, string> = {
  ROUTE_POINT: 'Точка маршрута',
  ENTRANCE: 'Вход',
  PANEL: 'Стойка',
  STORE_ANCHOR: 'Якорь магазина',
  ELEVATOR: 'Лифт',
  ESCALATOR: 'Эскалатор',
  STAIRS: 'Лестница',
  TOILET: 'Туалет',
  INFO_DESK: 'Инфо-стойка',
  OTHER: 'Прочее',
};

/** Пожарная лестница: узел STAIRS с metadata.isEvacuation. */
function isEvacuationStair(node: ApiRouteNode): boolean {
  if (node.type !== 'STAIRS') return false;
  const { metadata } = node;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return false;
  }
  return Boolean((metadata as Record<string, unknown>).isEvacuation);
}

function withEvacuationFlag(
  metadata: ApiRouteNode['metadata'],
  isEvacuation: boolean,
): Record<string, unknown> {
  const base =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? { ...(metadata as Record<string, unknown>) }
      : {};
  return { ...base, isEvacuation: isEvacuation };
}

const VERTICAL_NODE_TYPES: ApiRouteNodeType[] = ['ELEVATOR', 'ESCALATOR', 'STAIRS'];

// Какой тип MapObject подходит для привязки узла каждого типа.
// Пустой массив — привязка не нужна (ROUTE_POINT, OTHER).
// STORE_ANCHOR обрабатывается отдельно: список берётся из Store.
const MAP_OBJECT_TYPES_BY_NODE: Record<ApiRouteNodeType, ApiMapObjectType[]> = {
  ROUTE_POINT: [],
  ENTRANCE: ['ENTRANCE', 'EXIT'],
  PANEL: ['INFO'],
  STORE_ANCHOR: ['STORE'],
  ELEVATOR: ['ELEVATOR'],
  ESCALATOR: ['ESCALATOR'],
  STAIRS: ['STAIRS'],
  TOILET: ['TOILET'],
  INFO_DESK: ['INFO'],
  OTHER: [],
};

function clampCoord(value: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(value)));
}

function VerticalNodeMatches({
  matches,
  floors,
  nodeTypeLabels,
}: {
  matches: ApiRouteNode[];
  floors: ApiFloor[];
  nodeTypeLabels: Record<string, string>;
}) {
  if (matches.length === 0) return null;
  return (
    <div style={{ marginTop: 8, padding: 8, background: '#f8fafc', borderRadius: 4 }}>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
        Связанные узлы на других этажах:
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 13 }}>
        {matches.map((n) => {
          const f = floors.find((fl) => fl.id === n.floorId);
          return (
            <li key={n.id} style={{ padding: '2px 0', color: '#334155' }}>
              {f ? `Этаж #${f.number} (${f.name})` : n.floorId}:{' '}
              {nodeTypeLabels[n.type]} {n.name || ''}
            </li>
          );
        })}
      </ul>
      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
        {matches.length === 1
          ? 'Этот узел будет соединён с 1 узлом на другом этаже'
          : `Этот узел будет соединён с ${matches.length} узлами на других этажах`}
      </div>
    </div>
  );
}

export default function RouteAdminPanel({ canEditTheme }: { canEditTheme: boolean }) {
  const queryClient = useQueryClient();
  const themeQuery = useQuery(routeThemeQuery);
  const themeMutation = useMutation({
    mutationFn: updateRouteTheme,
    onSuccess: async (theme) => {
      await queryClient.cancelQueries({ queryKey: routeThemeQuery.queryKey });
      queryClient.setQueryData(routeThemeQuery.queryKey, theme);
    },
  });
  const [floors, setFloors] = useState<ApiFloor[]>([]);
  const [floorId, setFloorId] = useState<string>('');
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [nodes, setNodes] = useState<ApiRouteNode[]>([]);
  const [edges, setEdges] = useState<ApiRouteEdge[]>([]);
  const [allVerticalNodes, setAllVerticalNodes] = useState<ApiRouteNode[]>([]);
  const [mapObjects, setMapObjects] = useState<ApiMapObject[]>([]);
  const [stores, setStores] = useState<ApiStore[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<RouteEditorMode>('select');
  const [newNodeType, setNewNodeType] = useState<ApiRouteNodeType>('ROUTE_POINT');
  const [newNodeCode, setNewNodeCode] = useState('');
  const [newNodeEvacuation, setNewNodeEvacuation] = useState(false);
  const [newNodeDirection, setNewNodeDirection] = useState<ApiRouteDirection>('BOTH');
  const [anchorMapObjectId, setAnchorMapObjectId] = useState<string>('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState('');
  const [editingAnchorMapObjectId, setEditingAnchorMapObjectId] = useState<string>('');
  const [pendingFromId, setPendingFromId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show3D, setShow3D] = useState(false);
  // Сворачивание списков в сайдбаре.
  const [nodesOpen, setNodesOpen] = useState(true);
  const [edgesOpen, setEdgesOpen] = useState(true);
  // Сетка и привязка (точная расстановка точек без «на глаз»).
  const [gridStep, setGridStep] = useState<number>(10);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  // Редактируемые координаты выбранного узла.
  const [editX, setEditX] = useState('');
  const [editY, setEditY] = useState('');
  const [editZ, setEditZ] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);

  useEffect(() => {
    fetchFloors()
      .then((list) => {
        setFloors(list);
        const active = list.find((f) => f.isActive) ?? list[0];
        if (active) setFloorId(active.id);
      })
      .catch(() => setError('Не удалось загрузить этажи'));
  }, []);

  useEffect(() => {
    fetchStores()
      .then((list) => setStores(list))
      .catch(() => setStores([]));
  }, []);

  useEffect(() => {
    if (!floorId) return;
    setLoading(true);
    setError(null);

    // Граф и объекты карты загружаются независимо: отказ объектов карты
    // не должен обнулять узлы и рёбра — иначе редактор выглядит пустым.
    Promise.all([
      fetchRouteNodes(floorId, false),
      fetchRouteEdges(floorId, false),
    ])
      .then(([n, e]) => {
        // Загружаем все узлы/рёбра; неактивные скрываются по флагу и уходят
        // в конец списка (см. visibleNodes/visibleEdges).
        setNodes(n);
        setEdges(e);
        setSelectedNodeId(null);
        setEditingCode('');
        setPendingFromId(null);
        setSelectedEdgeId(null);
      })
      .catch(() => {
        setNodes([]);
        setEdges([]);
        setError('Не удалось загрузить граф маршрута');
      })
      .finally(() => setLoading(false));

    Promise.all([
      fetchAllRouteNodes(['ELEVATOR', 'ESCALATOR', 'STAIRS']),
    ])
      .then(([allVertical]) => setAllVerticalNodes(allVertical.filter((node) => node.isActive)))
      .catch(() => setAllVerticalNodes([]));

    fetchMapObjects(floorId)
      .then((m) => setMapObjects(m))
      .catch(() => setMapObjects([]));
  }, [floorId]);

  useEffect(() => {
    if (!floorId) return;
    setModelUrl(null);
    const floor = floors.find((f) => f.id === floorId);
    fetchFloorScene(floorId)
      .then((scene) => {
        const floorNumber = floor?.number;
        const assetUrl = scene.floor.modelAsset?.url ?? null;
        setModelUrl(resolveModelUrl(floorNumber, assetUrl));
      })
      .catch(() => setModelUrl(null));
  }, [floorId, floors]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  useEffect(() => {
    setEditingCode(selectedNode?.code ?? '');
    setEditingAnchorMapObjectId(selectedNode?.mapObjectId ?? '');
    setEditX(selectedNode ? String(selectedNode.x) : '');
    setEditY(selectedNode ? String(selectedNode.y) : '');
    setEditZ(selectedNode ? String(selectedNode.z ?? 0) : '');
    setCoordError(null);
  }, [selectedNode?.id, selectedNode?.code, selectedNode?.mapObjectId, selectedNode?.x, selectedNode?.y, selectedNode?.z]);

  const planMetrics = useMemo(() => {
    const floor = floors.find((f) => f.id === floorId);
    if (!floor) return null;
    return {
      width: floor.width ?? 900,
      height: floor.height ?? 600,
    };
  }, [floors, floorId]);

  const floorMapObjects = useMemo(() => {
    if (!floorId) return [];
    return mapObjects.filter((obj) => obj.floorId === floorId);
  }, [mapObjects, floorId]);

  const storesByFloor = useMemo(
    () => stores.filter((s) => s.floorId === floorId),
    [stores, floorId],
  );

  // Store -> его map-объект на этом этаже (предпочитаем type=STORE).
  function resolveStoreMapObject(storeId: string): ApiMapObject | undefined {
    return (
      mapObjects.find(
        (o) => o.storeId === storeId && o.floorId === floorId && o.type === 'STORE',
      ) ?? mapObjects.find((o) => o.storeId === storeId && o.floorId === floorId)
    );
  }

  // Привязка зависит от типа узла: «Якорь магазина» -> список из Store,
  // остальные -> MapObject нужного типа, ROUTE_POINT/OTHER -> без поля.
  function renderBindingControl(
    nodeType: ApiRouteNodeType,
    value: string,
    onValue: (v: string) => void,
  ) {
    if (nodeType === 'STORE_ANCHOR') {
      const currentStoreId = mapObjects.find((o) => o.id === value)?.storeId ?? '';
      return (
        <label className={styles.field}>
          <span>Привязать к магазину</span>
          <select
            className={styles.select}
            value={currentStoreId}
            onChange={(e) => {
              const storeId = e.target.value;
              onValue(storeId ? resolveStoreMapObject(storeId)?.id ?? '' : '');
            }}
          >
            <option value="">— без привязки —</option>
            {storesByFloor.map((s) => {
              const hasObject = Boolean(resolveStoreMapObject(s.id));
              return (
                <option key={s.id} value={s.id} disabled={!hasObject}>
                  {s.name}
                  {s.roomNumber ? ` (${s.roomNumber})` : ''}
                  {hasObject ? '' : ' — нет на карте'}
                </option>
              );
            })}
          </select>
        </label>
      );
    }

    const types = MAP_OBJECT_TYPES_BY_NODE[nodeType];
    if (types.length === 0) return null;
    const options = floorMapObjects.filter((o) => types.includes(o.type));
    return (
      <label className={styles.field}>
        <span>Привязать к объекту</span>
        <select
          className={styles.select}
          value={value}
          onChange={(e) => onValue(e.target.value)}
        >
          <option value="">— без привязки —</option>
          {options.map((obj) => (
            <option key={obj.id} value={obj.id}>
              {obj.name}
            </option>
          ))}
        </select>
      </label>
    );
  }

  // Активные — сверху, неактивные — в конец.
  const visibleNodes = useMemo(() => {
    return [...nodes].sort((a, b) => Number(b.isActive) - Number(a.isActive));
  }, [nodes]);
  const visibleEdges = useMemo(() => {
    const ids = new Set(visibleNodes.map((n) => n.id));
    const list = edges.filter((e) => ids.has(e.fromNodeId) && ids.has(e.toNodeId));
    return [...list].sort((a, b) => Number(b.isActive) - Number(a.isActive));
  }, [edges, visibleNodes]);

  function isVerticalType(type: ApiRouteNodeType): boolean {
    return type === 'ELEVATOR' || type === 'ESCALATOR' || type === 'STAIRS';
  }

  const verticalTypeLabels = {
    ELEVATOR: 'Лифт',
    ESCALATOR: 'Эскалатор',
    STAIRS: 'Лестница',
  };

  // ---- История (undo/redo) ----
  type HistoryEntry = { undo: () => Promise<void>; redo: () => Promise<void> };
  const undoStack = useRef<HistoryEntry[]>([]);
  const redoStack = useRef<HistoryEntry[]>([]);
  const [, setHistoryTick] = useState(0);
  const bumpHistory = () => setHistoryTick((t) => (t + 1) % 1_000_000);

  function recordHistory(entry: HistoryEntry) {
    undoStack.current.push(entry);
    redoStack.current = [];
    bumpHistory();
  }

  async function reloadGraph() {
    if (!floorId) return;
    const [n, e] = await Promise.all([
      fetchRouteNodes(floorId),
      fetchRouteEdges(floorId),
    ]);
    setNodes(n);
    setEdges(e);
  }

  async function handleUndo() {
    const entry = undoStack.current.pop();
    if (!entry) return;
    setBusy(true);
    setError(null);
    try {
      await entry.undo();
      redoStack.current.push(entry);
      bumpHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка отмены');
    } finally {
      setBusy(false);
    }
  }

  async function handleRedo() {
    const entry = redoStack.current.pop();
    if (!entry) return;
    setBusy(true);
    setError(null);
    try {
      await entry.redo();
      undoStack.current.push(entry);
      bumpHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка повтора');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddNode(coords: { x: number; y: number; z: number }) {
    if (!floorId) return;
    setBusy(true);
    setError(null);
    try {
      const input: CreateRouteNodeInput = {
        floorId,
        type: newNodeType,
        x: coords.x,
        y: coords.y,
        z: coords.z,
        name: NODE_TYPE_LABELS[newNodeType],
        code: newNodeCode.trim() || undefined,
        direction: isDirectionalNodeType(newNodeType) ? newNodeDirection : undefined,
        mapObjectId:
          anchorMapObjectId && newNodeType !== 'ROUTE_POINT' && newNodeType !== 'OTHER'
            ? anchorMapObjectId
            : null,
        metadata:
          newNodeType === 'STAIRS' && newNodeEvacuation
            ? { isEvacuation: true }
            : undefined,
      };
      const created = await createRouteNode(input);
      setNodes((prev) => [...prev, created]);
      // Сразу открываем созданный узел в панели, чтобы можно было продолжить работу с ним.
      setSelectedNodeId(created.id);
      const holder: { node: ApiRouteNode } = { node: created };
      recordHistory({
        undo: async () => {
          await deleteRouteNode(holder.node.id);
          setNodes((prev) => prev.filter((n) => n.id !== holder.node.id));
          setEdges((prev) =>
            prev.filter(
              (e) => e.fromNodeId !== holder.node.id && e.toNodeId !== holder.node.id,
            ),
          );
          setSelectedNodeId((id) => (id === holder.node.id ? null : id));
        },
        redo: async () => {
          const re = await createRouteNode(input);
          holder.node = re;
          setNodes((prev) => [...prev, re]);
        },
      });
      setNewNodeCode('');
      setNewNodeEvacuation(false);
      setNewNodeDirection('BOTH');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка создания узла');
    } finally {
      setBusy(false);
    }
  }

  async function handleEvacuationFlagChange(node: ApiRouteNode, isEvacuation: boolean) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateRouteNode(node.id, {
        metadata: withEvacuationFlag(node.metadata, isEvacuation),
      });
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Ошибка сохранения признака эвакуации',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleNodeDirectionChange(
    node: ApiRouteNode,
    direction: ApiRouteDirection,
  ) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateRouteNode(node.id, { direction });
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения направления');
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveNode(coords: { x: number; y: number; z: number }) {
    if (!selectedNodeId || !selectedNode) return;
    setBusy(true);
    setError(null);
    try {
      const id = selectedNodeId;
      const before = { x: selectedNode.x, y: selectedNode.y, z: selectedNode.z ?? 0 };
      const after = { x: coords.x, y: coords.y, z: coords.z };
      const updated = await updateRouteNode(id, after);
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      setSelectedNodeId(updated.id);
      recordHistory({
        undo: async () => {
          const u = await updateRouteNode(id, before);
          setNodes((prev) => prev.map((n) => (n.id === id ? u : n)));
        },
        redo: async () => {
          const u = await updateRouteNode(id, after);
          setNodes((prev) => prev.map((n) => (n.id === id ? u : n)));
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка перемещения узла');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCoords() {
    if (!selectedNodeId) return;
    const rawX = editX.trim();
    const rawY = editY.trim();
    const rawZ = editZ.trim();
    if (!rawX || !rawY) {
      setCoordError('Введите координаты X и Y');
      return;
    }
    const parsedX = Number(rawX);
    const parsedY = Number(rawY);
    const parsedZ = rawZ === '' ? 0 : Number(rawZ);
    if (!Number.isFinite(parsedX) || !Number.isFinite(parsedY)) {
      setCoordError('Координаты X и Y должны быть числами');
      return;
    }
    if (!Number.isFinite(parsedZ)) {
      setCoordError('Координата Z должна быть числом');
      return;
    }
    if (parsedX < 0 || parsedY < 0 || parsedZ < 0) {
      setCoordError('Координаты не могут быть отрицательными');
      return;
    }
    const maxX = planMetrics?.width ?? Number.POSITIVE_INFINITY;
    const maxY = planMetrics?.height ?? Number.POSITIVE_INFINITY;
    const x = clampCoord(parsedX, maxX);
    const y = clampCoord(parsedY, maxY);
    const z = Math.max(0, Math.round(parsedZ));
    setCoordError(null);
    setEditX(String(x));
    setEditY(String(y));
    setEditZ(String(z));
    // Не дёргаем API, если координаты не изменились.
    if (
      selectedNode &&
      selectedNode.x === x &&
      selectedNode.y === y &&
      (selectedNode.z ?? 0) === z
    ) {
      return;
    }
    await handleMoveNode({ x, y, z });
  }

  async function handleNudge(dx: number, dy: number) {
    if (!selectedNode) return;
    const maxX = planMetrics?.width ?? Number.POSITIVE_INFINITY;
    const maxY = planMetrics?.height ?? Number.POSITIVE_INFINITY;
    await handleMoveNode({
      x: clampCoord(selectedNode.x + dx, maxX),
      y: clampCoord(selectedNode.y + dy, maxY),
      z: selectedNode.z ?? 0,
    });
  }

  // Nudge клавиатурой: стрелки — на шаг сетки, Shift+стрелки — на 1/10 шага.
  const nudgeRef = useRef(handleNudge);
  useEffect(() => {
    nudgeRef.current = handleNudge;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!selectedNodeId) return;
      if (mode !== 'select' && mode !== 'move') return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }
      const step = e.shiftKey ? Math.max(1, Math.round(gridStep / 10)) : gridStep;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;
      e.preventDefault();
      e.stopPropagation();
      void nudgeRef.current(dx, dy);
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selectedNodeId, mode, gridStep]);

  async function handleUpdateNodeCode() {
    if (!selectedNodeId || !selectedNode) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateRouteNode(selectedNodeId, {
        code: editingCode.trim() || null,
      });
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения кода');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateNodeBinding() {
    if (!selectedNodeId || !selectedNode) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateRouteNode(selectedNodeId, {
        mapObjectId: editingAnchorMapObjectId || null,
      });
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка обновления привязки');
    } finally {
      setBusy(false);
    }
  }

  function handleNodeClick(id: string) {
    if (mode === 'connect') {
      if (!pendingFromId) {
        setPendingFromId(id);
        return;
      }
      if (pendingFromId === id) {
        setPendingFromId(null);
        return;
      }
      void connectNodes(pendingFromId, id);
      return;
    }
    setSelectedNodeId(id);
  }

  // Клик по пустому месту карты (вне узлов и рёбер) сбрасывает выбор
  // и возвращает правую панель к спискам узлов и рёбер.
  const handleBackgroundClick = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setPendingFromId(null);
  }, []);

  async function connectNodes(fromNodeId: string, toNodeId: string) {
    if (!floorId) return;
    setBusy(true);
    setError(null);
    try {
      const from = nodes.find((n) => n.id === fromNodeId);
      const to = nodes.find((n) => n.id === toNodeId);
      const distance = from && to
        ? Math.round(Math.hypot(from.x - to.x, from.y - to.y))
        : undefined;
      const created = await createRouteEdge({
        floorId,
        fromNodeId,
        toNodeId,
        distance,
        isBidirectional: true,
      });
      setEdges((prev) => [...prev, created]);
      setPendingFromId(null);
      recordHistory({
        undo: async () => {
          await deleteRouteEdge(created.id);
          setEdges((prev) => prev.filter((e) => e.id !== created.id));
        },
        redo: async () => {
          const re = await createRouteEdge({
            floorId,
            fromNodeId,
            toNodeId,
            distance,
            isBidirectional: true,
          });
          setEdges((prev) => [...prev, re]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка создания ребра');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteNode(id: string) {
    setBusy(true);
    setError(null);
    try {
      const node = nodes.find((n) => n.id === id);
      const connected = edges.filter((e) => e.fromNodeId === id || e.toNodeId === id);
      await deleteRouteNode(id);
      setNodes((prev) => prev.filter((n) => n.id !== id));
      setEdges((prev) =>
        prev.filter((e) => e.fromNodeId !== id && e.toNodeId !== id),
      );
      if (selectedNodeId === id) setSelectedNodeId(null);
      if (node) {
        recordHistory({
          undo: async () => {
            const re = await createRouteNode({
              floorId: node.floorId,
              type: node.type,
              name: node.name ?? undefined,
              code: node.code ?? undefined,
              x: node.x,
              y: node.y,
              z: node.z ?? undefined,
              mapObjectId: node.mapObjectId,
              metadata: node.metadata ?? undefined,
              sortOrder: node.sortOrder,
              isActive: node.isActive,
            });
            for (const e of connected) {
              const fromId = e.fromNodeId === id ? re.id : e.fromNodeId;
              const toId = e.toNodeId === id ? re.id : e.toNodeId;
              await createRouteEdge({
                floorId: e.floorId,
                fromNodeId: fromId,
                toNodeId: toId,
                distance: e.distance ?? undefined,
                weight: e.weight ?? undefined,
                isBidirectional: e.isBidirectional,
              });
            }
            await reloadGraph();
          },
          redo: async () => {
            await deleteRouteNode(id);
            await reloadGraph();
          },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления узла');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEdge(id: string) {
    setBusy(true);
    setError(null);
    try {
      const edge = edges.find((e) => e.id === id);
      await deleteRouteEdge(id);
      setEdges((prev) => prev.filter((e) => e.id !== id));
      if (edge) {
        recordHistory({
          undo: async () => {
            const re = await createRouteEdge({
              floorId: edge.floorId,
              fromNodeId: edge.fromNodeId,
              toNodeId: edge.toNodeId,
              distance: edge.distance ?? undefined,
              weight: edge.weight ?? undefined,
              isBidirectional: edge.isBidirectional,
            });
            setEdges((prev) => [...prev, re]);
          },
          redo: async () => {
            await deleteRouteEdge(id);
            setEdges((prev) => prev.filter((e) => e.id !== id));
          },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления ребра');
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteSelected() {
    if (selectedEdgeId) {
      void handleDeleteEdge(selectedEdgeId);
      return;
    }
    if (selectedNodeId) void handleDeleteNode(selectedNodeId);
  }

  // Горячие клавиши: Ctrl+Z отмена, Ctrl+Shift+Z / Ctrl+Y повтор, Delete — удалить.
  const undoRef = useRef(handleUndo);
  const redoRef = useRef(handleRedo);
  const delRef = useRef(handleDeleteSelected);
  useEffect(() => {
    undoRef.current = handleUndo;
    redoRef.current = handleRedo;
    delRef.current = handleDeleteSelected;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const inField =
        !!t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) void redoRef.current();
        else void undoRef.current();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        if (inField) return;
        e.preventDefault();
        void redoRef.current();
        return;
      }
      if (inField) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        delRef.current();
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const addExtras =
    mode === 'add' ? (
      <>
        <label className={styles.field}>
          <span>Тип узла</span>
          <select
            className={styles.select}
            value={newNodeType}
            onChange={(e) => {
              setNewNodeType(e.target.value as ApiRouteNodeType);
              setAnchorMapObjectId('');
              setNewNodeCode('');
              setNewNodeEvacuation(false);
              setNewNodeDirection('BOTH');
            }}
          >
            {(Object.keys(NODE_TYPE_LABELS) as ApiRouteNodeType[]).map((t) => (
              <option key={t} value={t}>
                {NODE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <div key="binding">
          {renderBindingControl(newNodeType, anchorMapObjectId, setAnchorMapObjectId)}
        </div>
        {isDirectionalNodeType(newNodeType) ? (
          <label className={styles.field}>
            <span>Направление</span>
            <select
              className={styles.select}
              value={newNodeDirection}
              onChange={(e) => setNewNodeDirection(e.target.value as ApiRouteDirection)}
            >
              {(Object.keys(ROUTE_DIRECTION_LABELS) as ApiRouteDirection[]).map((direction) => (
                <option key={direction} value={direction}>
                  {ROUTE_DIRECTION_LABELS[direction]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {isVerticalType(newNodeType) ? (
          <label className={styles.field}>
            <span>Код (для связи между этажами)</span>
            <input
              className={styles.input}
              maxLength={120}
              value={newNodeCode}
              onChange={(e) => setNewNodeCode(e.target.value)}
              placeholder="напр. elevator-1, stairs-a"
            />
            <span className={styles.hint}>
              Узлы с одинаковым кодом на разных этажах автоматически соединяются
            </span>
          </label>
        ) : null}
        {isVerticalType(newNodeType) && newNodeCode.trim() ? (
          <VerticalNodeMatches
            matches={allVerticalNodes.filter(
              (n) => n.code === newNodeCode.trim() && n.floorId !== floorId,
            )}
            floors={floors}
            nodeTypeLabels={verticalTypeLabels}
          />
        ) : null}
        {newNodeType === 'STAIRS' ? (
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={newNodeEvacuation}
              onChange={(e) => setNewNodeEvacuation(e.target.checked)}
            />
            <span>Пожарная лестница</span>
          </label>
        ) : null}
      </>
    ) : null;

  const hint =
    mode === 'connect' && pendingFromId ? (
      <span>Выберите второй узел для ребра</span>
    ) : mode === 'move' && selectedNodeId ? (
      <span>
        Тяните ручку узла «{selectedNode?.name || selectedNodeId.slice(0, 6)}»
        или двигайте стрелками (Shift — точнее)
      </span>
    ) : null;

  return (
    <div className={styles.root}>
      <div className={styles.themeSettings}>
        <label className={styles.field}>
          <span>Стилистика маршрутов</span>
          <select
            className={styles.select}
            value={themeMutation.isPending ? themeMutation.variables : themeQuery.data ?? ''}
            disabled={!canEditTheme || !themeQuery.data || themeMutation.isPending || themeQuery.isError}
            onChange={(event) => {
              themeMutation.mutate(event.target.value === 'classic' ? 'classic' : 'holiday');
            }}
          >
            {!themeQuery.data ? <option value="">Не загружено</option> : null}
            <option value="classic">Обычная</option>
            <option value="holiday">Новогодняя</option>
          </select>
        </label>
        <span className={styles.muted} role="status">
          {themeMutation.isPending ? 'Сохранение…' : 'Общая настройка карты для всех устройств.'}
        </span>
        {themeQuery.isError ? (
          <button type="button" className={styles.modeBtn} onClick={() => void themeQuery.refetch()}>
            Повторить загрузку стилистики
          </button>
        ) : null}
        {themeMutation.isError ? <p className={styles.error} role="alert">Не удалось сохранить стилистику. Повторите выбор.</p> : null}
      </div>
      <RouteToolbar
        floors={floors}
        floorId={floorId}
        onFloorChange={setFloorId}
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          setPendingFromId(null);
        }}
        hasSelection={!!selectedNodeId}
        canUndo={undoStack.current.length > 0}
        canRedo={redoStack.current.length > 0}
        busy={busy}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        onDelete={handleDeleteSelected}
        show3D={show3D}
        onToggle3D={() => setShow3D((v) => !v)}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((v) => !v)}
        snapEnabled={snapEnabled}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        gridStep={gridStep}
        onGridStepChange={setGridStep}
        addExtras={addExtras}
        hint={hint}
      />

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <div className={styles.body}>
        <div className={styles.canvasWrap}>
          {loading ? (
            <div className={styles.loading}>Загрузка графа…</div>
          ) : show3D ? (
            <RouteEditor3D
              modelUrl={modelUrl}
              floorId={floorId}
              nodes={visibleNodes}
              edges={visibleEdges}
              selectedNodeId={selectedNodeId}
              pendingFromId={pendingFromId}
              mode={mode}
              metrics={planMetrics}
              stores={stores}
              floorNumber={floors.find((f) => f.id === floorId)?.number ?? 0}
              onAddNode={handleAddNode}
              onMoveNode={handleMoveNode}
              onNodeClick={handleNodeClick}
              selectedEdgeId={selectedEdgeId}
              onEdgeClick={setSelectedEdgeId}
              onBackgroundClick={handleBackgroundClick}
              gridStep={gridStep}
              snapEnabled={snapEnabled}
              showGrid={showGrid}
            />
          ) : (
            <div className={styles.loading}>
              3D-редактор скрыт. Нажмите «Показать 3D» выше.
            </div>
          )}
          {busy ? <div className={styles.busy}>Сохранение…</div> : null}
        </div>

        <aside className={styles.sidebar}>
          {!selectedNode ? (
          <div className={styles.sideBlock}>
            <button
              type="button"
              className={styles.sideToggle}
              onClick={() => setNodesOpen((v) => !v)}
              aria-expanded={nodesOpen}
            >
              <span>Узлы ({visibleNodes.length})</span>
              <span className={styles.caret}>{nodesOpen ? '▾' : '▸'}</span>
            </button>
            {nodesOpen ? (
            <ul className={styles.list}>
              {visibleNodes.map((node) => (
                <li
                  key={node.id}
                  className={`${styles.listItem} ${node.id === selectedNodeId ? styles.listItemActive : ''}`}
                  onClick={() => setSelectedNodeId(node.id)}
                >
                  <div>
                    <strong>{NODE_TYPE_LABELS[node.type]}</strong>
                    <span className={styles.muted}>
                      {' '}
                      x:{node.x} y:{node.y} z:{node.z ?? 0}
                      {isDirectionalNodeType(node.type)
                        ? ` · ${ROUTE_DIRECTION_LABELS[normalizeDirection(node.direction)]}`
                        : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.delBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteNode(node.id);
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            ) : null}
          </div>
          ) : null}

          {!selectedNode ? (
          <div className={styles.sideBlock}>
            <button
              type="button"
              className={styles.sideToggle}
              onClick={() => setEdgesOpen((v) => !v)}
              aria-expanded={edgesOpen}
            >
              <span>Рёбра ({visibleEdges.length})</span>
              <span className={styles.caret}>{edgesOpen ? '▾' : '▸'}</span>
            </button>
            {edgesOpen ? (
            <ul className={styles.list}>
              {visibleEdges.map((edge) => (
                <li
                  key={edge.id}
                  className={styles.listItem + (edge.id === selectedEdgeId ? ' ' + styles.listItemActive : '')}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedEdgeId(edge.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedEdgeId(edge.id);
                    }
                  }}
                >
                  <div className={styles.muted}>
                    {edge.fromNodeId.slice(0, 6)} → {edge.toNodeId.slice(0, 6)}
                    {edge.distance != null ? ` · ${edge.distance}` : ''}
                  </div>
                  <button
                    type="button"
                    className={styles.delBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selectedEdgeId === edge.id) setSelectedEdgeId(null);
                      void handleDeleteEdge(edge.id);
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            ) : null}
          </div>
          ) : null}

          {selectedNode ? (
            <div className={styles.sideBlock}>
              <div className={styles.sideHeading}>
                <h3 className={styles.sideTitle}>Выбранный узел</h3>
                <button
                  type="button"
                  className={styles.backBtn}
                  onClick={() => setSelectedNodeId(null)}
                >
                  ← Все узлы и рёбра
                </button>
              </div>
              <div className={styles.sideScroll}>
              <p className={styles.muted}>ID: {selectedNode.id}</p>
              <p className={styles.muted}>Тип: {NODE_TYPE_LABELS[selectedNode.type]}</p>
              <h4 className={styles.sideSectionTitle}>Положение на плане</h4>
              <div className={styles.coordRow}>
                <label className={styles.field}>
                  <span>X</span>
                  <input
                    className={styles.input}
                    type="number"
                    value={editX}
                    onChange={(e) => {
                      setEditX(e.target.value);
                      setCoordError(null);
                    }}
                    onBlur={() => void handleSaveCoords()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveCoords();
                      }
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span>Y</span>
                  <input
                    className={styles.input}
                    type="number"
                    value={editY}
                    onChange={(e) => {
                      setEditY(e.target.value);
                      setCoordError(null);
                    }}
                    onBlur={() => void handleSaveCoords()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveCoords();
                      }
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span>Z</span>
                  <input
                    className={styles.input}
                    type="number"
                    value={editZ}
                    onChange={(e) => {
                      setEditZ(e.target.value);
                      setCoordError(null);
                    }}
                    onBlur={() => void handleSaveCoords()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveCoords();
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={styles.modeBtn}
                  onClick={handleSaveCoords}
                  disabled={busy}
                >
                  Сохранить
                </button>
              </div>
              {coordError ? (
                <p className={styles.error} role="alert">{coordError}</p>
              ) : null}
              <p className={styles.hint}>
                Допустимый диапазон: X 0–{planMetrics?.width ?? 900}, Y 0–{planMetrics?.height ?? 600}.
              </p>
              {selectedNode.mapObjectId ? (
                <p className={styles.muted}>MapObject: {selectedNode.mapObjectId}</p>
              ) : null}
              {isVerticalType(selectedNode.type) ? (
                <>
                <h4 className={styles.sideSectionTitle}>Код между этажами</h4>
                <label className={styles.field}>
                  <span>Код (для связи между этажами)</span>
                  <input
                    className={styles.input}
                    maxLength={120}
                    value={editingCode}
                    onChange={(e) => setEditingCode(e.target.value)}
                    placeholder="напр. elevator-1, stairs-a"
                  />
                  <button
                    type="button"
                    className={styles.modeBtn}
                    onClick={handleUpdateNodeCode}
                    disabled={!selectedNode}
                  >
                    Сохранить код
                  </button>
                </label>
                <p className={styles.muted}>
                  {editingCode.trim()
                    ? 'Узлы с одинаковым кодом на разных этажах связываются в один переход.'
                    : 'Укажите код, чтобы связать этот узел с одноимёнными узлами других этажей.'}
                </p>
                </>
              ) : null}
              {isVerticalType(selectedNode.type) && editingCode.trim() ? (
                <VerticalNodeMatches
                  matches={allVerticalNodes.filter(
                    (n) => n.code === editingCode.trim() && n.id !== selectedNode.id,
                  )}
                  floors={floors}
                  nodeTypeLabels={verticalTypeLabels}
                />
              ) : null}
              {isDirectionalNodeType(selectedNode.type) ? (
                <>
                <h4 className={styles.sideSectionTitle}>Дополнительно</h4>
                <label className={styles.field}>
                  <span>Направление</span>
                  <select
                    className={styles.select}
                    value={normalizeDirection(selectedNode.direction)}
                    disabled={busy}
                    onChange={(e) =>
                      void handleNodeDirectionChange(
                        selectedNode,
                        e.target.value as ApiRouteDirection,
                      )
                    }
                  >
                    {(Object.keys(ROUTE_DIRECTION_LABELS) as ApiRouteDirection[]).map((direction) => (
                      <option key={direction} value={direction}>
                        {ROUTE_DIRECTION_LABELS[direction]}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedNode.type === 'STAIRS' ? (
                  <label className={styles.checkbox}>
                    <input
                      type="checkbox"
                      checked={isEvacuationStair(selectedNode)}
                      onChange={(e) =>
                        void handleEvacuationFlagChange(selectedNode, e.target.checked)
                      }
                    />
                    <span>Пожарная лестница (эвакуация)</span>
                  </label>
                ) : null}
                </>
              ) : null}
              {selectedNode &&
              (selectedNode.mapObjectId ||
                MAP_OBJECT_TYPES_BY_NODE[selectedNode.type].length > 0) ? (
                <>
                <h4 className={styles.sideSectionTitle}>Привязка к объекту карты</h4>
                {renderBindingControl(
                  selectedNode.type,
                  editingAnchorMapObjectId,
                  setEditingAnchorMapObjectId,
                )}
                {MAP_OBJECT_TYPES_BY_NODE[selectedNode.type].length > 0 ? (
                  <button
                    type="button"
                    className={styles.modeBtn}
                    onClick={handleUpdateNodeBinding}
                    disabled={!selectedNode}
                  >
                    Сохранить привязку
                  </button>
                ) : null}
                </>
              ) : null}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
