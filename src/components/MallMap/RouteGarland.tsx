import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';

const colors = ['#ff3425', '#ffae22', '#12ba80', '#ffca58', '#328eff'];
const spacing = 11;

// Shared geometry and one draw call per part, independent of route length.
export function RouteGarland({ curve, progressRef }: {
  curve: THREE.CatmullRomCurve3;
  progressRef: RefObject<number>;
}) {
  const sockets = useRef<THREE.InstancedMesh>(null);
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.InstancedMesh>(null);
  const count = Math.max(1, Math.round(curve.getLength() / spacing));
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);

  useLayoutEffect(() => {
    const part = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const origin = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const angle = Math.atan2(tangent.z, tangent.x) + (i % 2 ? 1 : -1) * (1.1 + 0.21 * Math.sin(i * 4));
      const axis = new THREE.Vector3(Math.cos(angle), 0.2, Math.sin(angle)).normalize();
      part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
      part.position.copy(origin).addScaledVector(axis, 1.3);
      part.position.y += 0.55;
      part.updateMatrix();
      sockets.current!.setMatrixAt(i, part.matrix);
      part.position.addScaledVector(axis, 3.45);
      part.scale.set(1.85, 2.85, 1.85);
      part.updateMatrix();
      bulbs.current!.setMatrixAt(i, part.matrix);
      color.set(colors[i % colors.length]);
      bulbs.current!.setColorAt(i, color);
      part.rotation.set(-Math.PI / 2, 0, 0);
      part.scale.setScalar(18);
      part.position.y += 1.9;
      part.updateMatrix();
      glow.current!.setMatrixAt(i, part.matrix);
      glow.current!.setColorAt(i, color);
      part.scale.setScalar(1);
    }
    for (const mesh of [sockets.current!, bulbs.current!, glow.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [curve, count]);

  useFrame(({ clock }) => {
    uniforms.time.value = clock.elapsedTime;
    const shown = Math.round(THREE.MathUtils.clamp(progressRef.current ?? 0, 0, 1) * count);
    sockets.current!.count = bulbs.current!.count = glow.current!.count = shown;
  });

  return <>
    <instancedMesh ref={sockets} args={[undefined, undefined, count]} frustumCulled={false}>
      <cylinderGeometry args={[1.36, 1.05, 2.8, 10]} />
      <meshStandardMaterial color="#163b2d" roughness={0.45} />
    </instancedMesh>
    <instancedMesh ref={bulbs} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshPhysicalMaterial roughness={0.18} clearcoat={1} toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={glow} args={[undefined, undefined, count]} frustumCulled={false} renderOrder={2}>
      <planeGeometry />
      <shaderMaterial transparent depthWrite={false} toneMapped={false} uniforms={uniforms}
        vertexShader={`
          varying vec2 uv0;
          varying vec3 tint;
          varying float phase;
          void main() {
            uv0 = uv;
            tint = instanceColor;
            phase = float(gl_InstanceID) * 0.67;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
          }
        `}
        fragmentShader={`
          uniform float time;
          varying vec2 uv0;
          varying vec3 tint;
          varying float phase;
          void main() {
            float pulse = 0.5 + 0.5 * sin(time * 2.8 - phase);
            float d = length(uv0 - 0.5) * 2.;
            float core = exp(-d*d*75.);
            float halo = exp(-d*d*5.5);
            vec3 light = mix(tint, vec3(1.,0.95,0.78), core);
            gl_FragColor = vec4(light, min(1., core + halo * (0.29 + pulse * 0.35)));
            #include <colorspace_fragment>
          }
        `}
      />
    </instancedMesh>
  </>;
}
