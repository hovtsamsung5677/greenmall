import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { MathUtils, SRGBColorSpace, Texture, type PerspectiveCamera } from 'three';
import { useFocusTrap } from '@hooks/useFocusTrap';
import styles from '@styles/StorePanoramaModal.module.css';

export interface StorePanoramaModalProps {
  open: boolean;
  title: string;
  imageUrl: string;
  onClose: () => void;
}

function PanoramaSphere({ texture }: { texture: Texture }) {
  return (
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[500, 60, 40]} />
      <meshBasicMaterial map={texture} side={2} />
    </mesh>
  );
}

function FovZoom() {
  const { camera, gl } = useThree();

  useEffect(() => {
    const dom = gl.domElement;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const perspective = camera as PerspectiveCamera;
      perspective.fov = MathUtils.clamp(perspective.fov + event.deltaY * 0.05, 30, 100);
      perspective.updateProjectionMatrix();
    };

    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => dom.removeEventListener('wheel', onWheel);
  }, [camera, gl]);

  return null;
}

export default function StorePanoramaModal({ open, title, imageUrl, onClose }: StorePanoramaModalProps) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const [loadError, setLoadError] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, overlayRef, onClose);

  useEffect(() => {
    if (!open) return;
    setTexture(null);
    setLoadError(false);

    let disposed = false;
    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      const tex = new Texture(image);
      tex.colorSpace = SRGBColorSpace;
      tex.needsUpdate = true;
      setTexture(tex);
    };
    image.onerror = () => {
      if (disposed) return;
      // Retry without cache-busting issues as plain load failure
      setLoadError(true);
    };
    image.src = imageUrl;

    return () => {
      disposed = true;
      image.onload = null;
      image.onerror = null;
      setTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, [open, imageUrl]);

  if (!open) return null;

  const ready = texture !== null;

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={`Панорама магазина ${title}`}
    >
      <div className={styles.header}>
        <div>
          <strong>{title}</strong>
          <span>Потяните для обзора, колесо/пинч для приближения</span>
        </div>
      </div>

      {ready && !loadError ? (
        <div className={styles.viewer} role="img" aria-label={`Панорамный обзор магазина ${title}`}>
          <Canvas camera={{ fov: 75, near: 0.1, far: 2000, position: [0, 0, 0.1] }}>
            <PanoramaSphere texture={texture} />
            <FovZoom />
            <OrbitControls enablePan={false} enableZoom={false} rotateSpeed={-0.3} enableDamping dampingFactor={0.08} />
          </Canvas>
        </div>
      ) : null}

      <button
        type="button"
        className={styles.closeButton}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onClose}
        aria-label="Закрыть панораму"
      >
        ×
      </button>

      {loadError ? (
        <div className={styles.loading}>Не удалось загрузить панораму</div>
      ) : !ready ? (
        <div className={styles.loading}>Загрузка панорамы…</div>
      ) : null}
    </div>
  );
}
