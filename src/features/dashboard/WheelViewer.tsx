import { Component, memo, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import * as THREE from 'three';
import { translate, type Locale } from '../../i18n/messages';
import { usePageVisible } from '../../shared/usePageVisible';
import { configureWheelMaterials } from './wheelMaterials';
import {
  WHEEL_RENDER_SETTINGS,
  wheelCanvasDpr,
  wheelComposerDpr,
  type WheelRenderSettings,
} from './wheelRenderQuality';

const WHEEL_MODEL = `${import.meta.env.BASE_URL}models/wheel.fbx`;
const WHEEL_TEXTURES = `${import.meta.env.BASE_URL}models/wheel/textures/`;

// Suppress benign internal Three.js deprecation/loader warnings (Clock, FBX Phong textures, HLSL shader log)
if (typeof window !== 'undefined' && !(window as unknown as { __three_warn_filtered?: boolean }).__three_warn_filtered) {
  (window as unknown as { __three_warn_filtered?: boolean }).__three_warn_filtered = true;
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    const first = typeof args[0] === 'string' ? args[0] : '';
    if (
      first.includes('THREE.Clock') ||
      first.includes('THREE.FBXLoader') ||
      first.includes('THREE.sigmaRadians') ||
      first.includes('THREE.WebGLProgram')
    ) {
      return;
    }
    originalWarn.apply(console, args);
  };
}

export function preloadWheelModel(): void {
  try {
    useLoader.preload(FBXLoader, WHEEL_MODEL, (loader) => {
      loader.setResourcePath(WHEEL_TEXTURES);
    });
  } catch {
    // ignore preload errors
  }
}

function prepareWheelMesh(fbx: THREE.Group): number {
  fbx.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;

    if (child.geometry instanceof THREE.BufferGeometry) {
      const merged = mergeVertices(child.geometry);
      merged.computeVertexNormals();
      merged.normalizeNormals();
      child.geometry.dispose();
      child.geometry = merged;
    }
  });

  const box = new THREE.Box3().setFromObject(fbx);
  const center = box.getCenter(new THREE.Vector3());
  fbx.position.sub(center);
  const size = box.getSize(new THREE.Vector3()).length();
  return size > 0 ? 1.6 / size : 1;
}

interface WheelViewerProps {
  positionDegRef: React.MutableRefObject<number | null>;
  connected: boolean;
  locale: Locale;
  height?: number;
}

const BG = new THREE.Color(0x050508);

function WheelEnvironment({ settings }: { settings: WheelRenderSettings }) {
  const { gl, scene, invalidate } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const room = new RoomEnvironment();
    const envMap = pmrem.fromScene(room).texture;
    scene.environment = envMap;
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity =
        settings.environmentIntensity;
    }

    room.dispose();
    invalidate();

    return () => {
      scene.environment = null;
      envMap.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, settings.environmentIntensity, invalidate]);

  return null;
}

function WheelRendererSetup({ settings }: { settings: WheelRenderSettings }) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    gl.setPixelRatio(wheelCanvasDpr(settings));
    gl.toneMappingExposure = settings.toneMappingExposure;
    invalidate();
  }, [gl, settings, invalidate]);

  return null;
}

function WheelPostProcessing({ settings }: { settings: WheelRenderSettings }) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const composerRef = useRef<EffectComposer | null>(null);

  useEffect(() => {
    if (!settings.smaa) {
      return;
    }

    const composer = new EffectComposer(gl);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new SMAAPass());
    composer.addPass(new OutputPass());
    composer.setPixelRatio(wheelComposerDpr(settings));
    composer.setSize(size.width, size.height);
    composerRef.current = composer;
    invalidate();

    return () => {
      composer.dispose();
      composerRef.current = null;
    };
  }, [settings.smaa, gl, scene, camera, settings, invalidate]);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer || !settings.smaa) {
      return;
    }

    composer.setPixelRatio(wheelComposerDpr(settings));
    composer.setSize(size.width, size.height);
    invalidate();
  }, [settings, settings.smaa, size.width, size.height, invalidate]);

  useFrame(() => {
    composerRef.current?.render();
  }, settings.smaa ? 1 : 0);

  return null;
}

/** Invalidate on-demand WebGL rendering only when wheel angle actually changes. */
function WheelDemandDriver({
  positionDegRef,
  active,
}: {
  positionDegRef: React.MutableRefObject<number | null>;
  active: boolean;
}) {
  const { invalidate } = useThree();

  useEffect(() => {
    invalidate();
    if (!active) {
      return undefined;
    }
    let rafId = 0;
    let lastDeg: number | null = positionDegRef.current;
    const tick = () => {
      const deg = positionDegRef.current;
      if (deg !== null && (lastDeg === null || Math.abs(deg - lastDeg) > 0.01)) {
        lastDeg = deg;
        invalidate();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, invalidate, positionDegRef]);

  return null;
}

function WheelMesh({
  positionDegRef,
  settings,
  onReady,
}: {
  positionDegRef: React.MutableRefObject<number | null>;
  settings: WheelRenderSettings;
  onReady: () => void;
}) {
  const { gl, invalidate } = useThree();
  const fbx = useLoader(FBXLoader, WHEEL_MODEL, (loader) => {
    loader.setResourcePath(WHEEL_TEXTURES);
  });
  const groupRef = useRef<THREE.Group>(null);
  const maxAnisotropy = gl.capabilities.getMaxAnisotropy();
  const [scale, setScale] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const nextScale = prepareWheelMesh(fbx);
      setScale(nextScale);
      onReady();
      invalidate();
    };

    const idleId =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(run, { timeout: 120 })
        : window.setTimeout(run, 0);

    return () => {
      cancelled = true;
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleId as number);
      } else {
        window.clearTimeout(idleId as number);
      }
    };
  }, [fbx, onReady, invalidate]);

  useEffect(() => {
    if (scale === null) return;
    configureWheelMaterials(fbx, settings, maxAnisotropy, () => invalidate());
    invalidate();
  }, [fbx, settings, maxAnisotropy, scale, invalidate]);

  useFrame(() => {
    if (!groupRef.current) return;
    const deg = positionDegRef.current;
    if (deg === null) return;
    groupRef.current.rotation.z = (-deg * Math.PI) / 180;
  });

  if (scale === null) return null;

  return (
    <group ref={groupRef} scale={scale}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <primitive object={fbx} />
      </group>
    </group>
  );
}

const WheelScene = memo(function WheelScene({
  positionDegRef,
  connected,
  renderActive,
  settings,
  modelReady,
  onModelReady,
}: {
  positionDegRef: React.MutableRefObject<number | null>;
  connected: boolean;
  renderActive: boolean;
  settings: WheelRenderSettings;
  modelReady: boolean;
  onModelReady: () => void;
}) {
  const { scene, invalidate } = useThree();

  useEffect(() => {
    scene.background = BG;
    invalidate();
  }, [scene, connected, modelReady, invalidate]);

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 2.65]} fov={36} />
      <WheelRendererSetup settings={settings} />
      <WheelPostProcessing settings={settings} />
      <WheelDemandDriver positionDegRef={positionDegRef} active={connected && renderActive} />
      {modelReady && <WheelEnvironment settings={settings} />}

      <Suspense fallback={null}>
        <WheelMesh positionDegRef={positionDegRef} settings={settings} onReady={onModelReady} />
      </Suspense>

      {!connected && (
        <mesh>
          <planeGeometry args={[6, 6]} />
          <meshBasicMaterial color={BG} transparent opacity={0.6} />
        </mesh>
      )}
    </>
  );
});

interface WheelErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

interface WheelErrorBoundaryState {
  hasError: boolean;
}

class WheelErrorBoundary extends Component<WheelErrorBoundaryProps, WheelErrorBoundaryState> {
  state: WheelErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WheelErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn('Wheel 3D viewer caught error, displaying fallback:', error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export const WheelViewer = memo(function WheelViewer({
  positionDegRef,
  connected,
  locale,
  height = 340,
}: WheelViewerProps) {
  const pageVisible = usePageVisible();
  const [modelReady, setModelReady] = useState(false);
  const renderActive = pageVisible;

  useEffect(() => {
    preloadWheelModel();
  }, []);

  const onModelReady = useCallback(() => {
    setModelReady(true);
  }, []);

  return (
    <div
      className="wheel-viewer"
      style={{ height, position: 'relative', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}
    >
      <WheelErrorBoundary
        fallback={
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#050508',
              color: 'var(--text-muted, #888)',
              fontSize: '0.875rem',
            }}
          >
            <svg
              width="64"
              height="64"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ marginBottom: 8, opacity: 0.6 }}
            >
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="3" />
              <line x1="12" y1="2" x2="12" y2="9" />
              <line x1="12" y1="15" x2="12" y2="22" />
              <line x1="2" y1="12" x2="9" y2="12" />
              <line x1="15" y1="12" x2="22" y2="12" />
            </svg>
            <span>Volante FFB ODrive</span>
          </div>
        }
      >
        <Canvas
          frameloop={renderActive ? 'demand' : 'never'}
          dpr={wheelCanvasDpr(WHEEL_RENDER_SETTINGS)}
          resize={{ scroll: false, debounce: { scroll: 0, resize: 0 } }}
          gl={{
            antialias: WHEEL_RENDER_SETTINGS.antialias,
            alpha: true,
            powerPreference: 'high-performance',
            stencil: false,
            depth: true,
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={({ gl }) => {
            gl.setPixelRatio(wheelCanvasDpr(WHEEL_RENDER_SETTINGS));
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = WHEEL_RENDER_SETTINGS.toneMappingExposure;
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
            });
          }}
        >
          <WheelScene
            positionDegRef={positionDegRef}
            connected={connected}
            renderActive={renderActive}
            settings={WHEEL_RENDER_SETTINGS}
            modelReady={modelReady}
            onModelReady={onModelReady}
          />
        </Canvas>
      </WheelErrorBoundary>

      {!modelReady && (
        <div className="wheel-viewer-loading" aria-busy="true" aria-live="polite">
          <div className="wheel-viewer-spinner" />
          <span className="wheel-viewer-loading-label">
            {translate(locale, 'wheelModelLoading')}
          </span>
        </div>
      )}

      {modelReady && !connected && (
        <div className="wheel-viewer-overlay">
          <span className="wheel-viewer-overlay-label">
            {translate(locale, 'wheelNoConnection')}
          </span>
        </div>
      )}
    </div>
  );
});
