import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AlertTriangle, WifiOff } from 'lucide-react';

export type VoiceBrainState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'disconnected';

interface HolographicBrain3DProps {
  state: VoiceBrainState;
  audioLevel: number; // Real 0..1 amplitude from Web Audio AnalyserNode
  reducedMotion?: boolean;
  forceLightweight?: boolean;
  onClick?: () => void;
  sizeClassName?: string;
  ariaLabel?: string;
}

function createGlowParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(165, 243, 252, 0.85)');
    grad.addColorStop(0.7, 'rgba(139, 92, 246, 0.32)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
  } catch {
    return false;
  }
}

export const HolographicBrain3D: React.FC<HolographicBrain3DProps> = ({
  state,
  audioLevel,
  reducedMotion = false,
  forceLightweight = false,
  onClick,
  sizeClassName = 'w-60 h-60 sm:w-72 sm:h-72',
  ariaLabel = 'STRANGE 11 Holographic AI Brain',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<VoiceBrainState>(state);
  const audioRef = useRef<number>(audioLevel);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  stateRef.current = state;
  audioRef.current = Math.max(0, Math.min(1, audioLevel));

  const useLightweight = reducedMotion || forceLightweight || webglUnavailable;

  useEffect(() => {
    if (useLightweight) return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(gl);
    const width = Math.max(180, container.clientWidth || 260);
    const height = Math.max(180, container.clientHeight || 260);
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.set(0, 0.2, 5.2);
    camera.lookAt(0, 0, 0);

    // PMREM environment reflection for holographic specular crispness (skipped on software GL)
    let pmremGen: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      pmremGen = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGen.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
    }

    // Lighting
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.75);
    scene.add(ambient);

    const cyanLight = new THREE.PointLight(0x38bdf8, 4.5, 16);
    cyanLight.position.set(2.4, 1.8, 2.8);
    scene.add(cyanLight);

    const purpleLight = new THREE.PointLight(0x8b5cf6, 4.0, 16);
    purpleLight.position.set(-2.5, -1.5, 2.4);
    scene.add(purpleLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Track disposable resources cleanly
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // 1. Custom GLSL Holographic Neural Core (Fresnel + synaptic harmonic energy)
    const coreUniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPrimary: { value: new THREE.Color(0x38bdf8) },
      uAccent: { value: new THREE.Color(0x8b5cf6) },
      uIntensity: { value: 1.0 },
    };

    const coreGeo = new THREE.IcosahedronGeometry(0.66, isSoftwareGl ? 3 : 4);
    geometries.push(coreGeo);

    const coreMat = new THREE.ShaderMaterial({
      uniforms: coreUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uAudio;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        varying float vPulse;

        void main() {
          float wave = sin(position.x * 5.0 + uTime * 2.4) *
                       cos(position.y * 5.0 - uTime * 1.9) *
                       sin(position.z * 5.0 + uTime * 2.1);
          float disp = wave * (0.035 + uAudio * 0.16);
          vPulse = 0.5 + 0.5 * wave;
          vec3 displaced = position + normal * disp;
          vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
          vNormalDir = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uPrimary;
        uniform vec3 uAccent;
        uniform float uAudio;
        uniform float uIntensity;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        varying float vPulse;

        void main() {
          float fresnel = pow(1.0 - max(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0), 2.1);
          vec3 col = mix(uPrimary, uAccent, clamp(vPulse * 0.75 + fresnel * 0.35, 0.0, 1.0));
          float alpha = clamp((0.36 + fresnel * 0.65 + uAudio * 0.25) * uIntensity, 0.12, 0.96);
          gl_FragColor = vec4(col * (1.05 + uAudio * 0.75), alpha);
        }
      `,
    });
    materials.push(coreMat);

    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);

    // 2. Dual Bi-Hemisphere Neural Lattice Lobes (composite multi-part brain silhouette)
    const lobeBaseGeo = new THREE.IcosahedronGeometry(0.76, isSoftwareGl ? 1 : 2);
    geometries.push(lobeBaseGeo);
    const lobePositions = lobeBaseGeo.attributes.position;
    const lobeBaseCopy = new Float32Array(lobePositions.array.length);
    lobeBaseCopy.set(lobePositions.array as Float32Array);

    const lobeMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.75,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      roughness: 0.2,
      metalness: 0.5,
    });
    materials.push(lobeMat);

    const leftHemisphere = new THREE.Mesh(lobeBaseGeo, lobeMat);
    leftHemisphere.position.set(-0.24, 0.04, 0);
    leftHemisphere.scale.set(0.76, 0.94, 1.08);
    rootGroup.add(leftHemisphere);

    const rightHemisphere = new THREE.Mesh(lobeBaseGeo, lobeMat);
    rightHemisphere.position.set(0.24, 0.04, 0);
    rightHemisphere.scale.set(0.76, 0.94, 1.08);
    rootGroup.add(rightHemisphere);

    // 3. Rotating Holographic Orbital Rings (Electric Blue, Ice Cyan, Holographic Purple)
    const ringConfigs = [
      { radius: 1.24, tube: 0.015, color: 0x38bdf8, rx: 1.05, ry: 0.35, rz: 0.2 },
      { radius: 1.44, tube: 0.013, color: 0x8b5cf6, rx: -0.78, ry: 0.95, rz: -0.3 },
      { radius: 1.62, tube: 0.01, color: 0x3b82f6, rx: 0.35, ry: -0.65, rz: 1.1 },
    ];
    const rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseRot: [number, number, number] }> = [];
    for (const rc of ringConfigs) {
      const rGeo = new THREE.TorusGeometry(rc.radius, rc.tube, 10, isSoftwareGl ? 56 : 96);
      const rMat = new THREE.MeshBasicMaterial({
        color: rc.color,
        transparent: true,
        opacity: 0.55,
      });
      geometries.push(rGeo);
      materials.push(rMat);
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.set(rc.rx, rc.ry, rc.rz);
      rootGroup.add(rMesh);
      rings.push({ mesh: rMesh, mat: rMat, baseRot: [rc.rx, rc.ry, rc.rz] });
    }

    // 4. Dynamic Helical Neural Energy Trails (TubeGeometry)
    const trailGroup = new THREE.Group();
    rootGroup.add(trailGroup);
    const trailMaterials: THREE.MeshBasicMaterial[] = [];
    for (let t = 0; t < 3; t++) {
      const pts: THREE.Vector3[] = [];
      const phase = (t * Math.PI * 2) / 3;
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const radius = 1.04 + 0.14 * Math.sin(angle * 2 + phase);
        pts.push(
          new THREE.Vector3(
            Math.cos(angle + phase) * radius,
            Math.sin(angle * 2) * 0.52,
            Math.sin(angle + phase) * radius
          )
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tubeGeo = new THREE.TubeGeometry(curve, isSoftwareGl ? 40 : 72, 0.011, 6, true);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: t === 1 ? 0xa855f7 : 0x38bdf8,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
      });
      geometries.push(tubeGeo);
      materials.push(tubeMat);
      trailMaterials.push(tubeMat);
      const trailMesh = new THREE.Mesh(tubeGeo, tubeMat);
      trailMesh.rotation.z = t * 0.65;
      trailGroup.add(trailMesh);
    }

    // 5. Floating Synaptic Particle Field
    const particleCount = isSoftwareGl ? 64 : 150;
    const particlePos = new Float32Array(particleCount * 3);
    const particleBase = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 1.15 + Math.random() * 1.15;
      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);
      particlePos[i * 3] = x;
      particlePos[i * 3 + 1] = y;
      particlePos[i * 3 + 2] = z;
      particleBase[i * 3] = x;
      particleBase[i * 3 + 1] = y;
      particleBase[i * 3 + 2] = z;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
    geometries.push(particleGeo);

    const spriteTex = createGlowParticleTexture();
    textures.push(spriteTex);

    const particleMat = new THREE.PointsMaterial({
      size: isSoftwareGl ? 0.1 : 0.085,
      map: spriteTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    materials.push(particleMat);

    const particles = new THREE.Points(particleGeo, particleMat);
    rootGroup.add(particles);

    // Pre-allocated math objects for zero-GC tick loop
    const targetPrimary = new THREE.Color();
    const targetAccent = new THREE.Color();
    const targetEmissive = new THREE.Color();
    let smoothedAudio = 0;
    let rafId: number | null = null;
    let timerId: number | null = null;
    let contextLost = false;
    let disposed = false;
    const clock = new THREE.Clock();

    const afterDraw = (fn: () => void) => {
      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(fn);
        }, 16);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(180, container.clientWidth || width);
      const h = Math.max(180, container.clientHeight || height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const tick = () => {
      if (disposed) return;
      if (contextLost) {
        afterDraw(tick);
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.elapsedTime;
      const st = stateRef.current;
      const rawAudio = audioRef.current;

      // Smooth audio level with quick attack & natural decay
      smoothedAudio += (rawAudio - smoothedAudio) * Math.min(1, dt * 14);

      let rotSpeed = 0.28;
      let ringSpeed = 0.45;
      let coreScale = 1 + Math.sin(elapsed * 1.6) * 0.03;

      if (st === 'listening') {
        targetPrimary.setHex(0x38bdf8);
        targetAccent.setHex(0x3b82f6);
        targetEmissive.setHex(0x0284c7);
        rotSpeed = 0.55 + smoothedAudio * 0.9;
        ringSpeed = 0.8 + smoothedAudio * 1.3;
        coreScale = 1.04 + smoothedAudio * 0.24;
        coreUniforms.uIntensity.value = 1.15;
      } else if (st === 'thinking') {
        targetPrimary.setHex(0x8b5cf6);
        targetAccent.setHex(0x38bdf8);
        targetEmissive.setHex(0x6d28d9);
        rotSpeed = 1.05;
        ringSpeed = 2.15;
        coreScale = 1.02 + Math.sin(elapsed * 5.2) * 0.05;
        coreUniforms.uIntensity.value = 1.25;
      } else if (st === 'speaking') {
        targetPrimary.setHex(0x38bdf8);
        targetAccent.setHex(0xa855f7);
        targetEmissive.setHex(0x2563eb);
        rotSpeed = 0.68 + smoothedAudio * 1.1;
        ringSpeed = 1.05 + smoothedAudio * 1.6;
        coreScale = 1.05 + smoothedAudio * 0.32;
        coreUniforms.uIntensity.value = 1.3;
      } else if (st === 'error') {
        targetPrimary.setHex(0xef4444);
        targetAccent.setHex(0xf97316);
        targetEmissive.setHex(0x991b1b);
        rotSpeed = 0.12;
        ringSpeed = 0.15;
        coreScale = 0.96 + Math.sin(elapsed * 4) * 0.02;
        coreUniforms.uIntensity.value = 0.95;
      } else if (st === 'disconnected') {
        targetPrimary.setHex(0x64748b);
        targetAccent.setHex(0x334155);
        targetEmissive.setHex(0x1e293b);
        rotSpeed = 0.06;
        ringSpeed = 0.08;
        coreScale = 0.92;
        coreUniforms.uIntensity.value = 0.45;
      } else {
        // idle
        targetPrimary.setHex(0x3b82f6);
        targetAccent.setHex(0x8b5cf6);
        targetEmissive.setHex(0x1d4ed8);
        coreUniforms.uIntensity.value = 0.92;
      }

      coreUniforms.uTime.value = elapsed;
      coreUniforms.uAudio.value = smoothedAudio;
      coreUniforms.uPrimary.value.lerp(targetPrimary, 0.12);
      coreUniforms.uAccent.value.lerp(targetAccent, 0.12);

      lobeMat.color.lerp(targetPrimary, 0.12);
      lobeMat.emissive.lerp(targetEmissive, 0.12);
      lobeMat.opacity = st === 'disconnected' ? 0.2 : 0.36 + smoothedAudio * 0.35;

      // Subtly breathe & audio-modulate outer neural lattice vertices without allocating arrays
      const posAttr = lobeBaseGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const amp = st === 'disconnected' ? 0.005 : 0.02 + smoothedAudio * 0.11;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = lobeBaseCopy[i];
        const by = lobeBaseCopy[i + 1];
        const bz = lobeBaseCopy[i + 2];
        const wave = Math.sin(bx * 4.5 + elapsed * 2.2) * Math.cos(by * 4.5 - elapsed * 1.7);
        const factor = 1 + wave * amp;
        arr[i] = bx * factor;
        arr[i + 1] = by * factor;
        arr[i + 2] = bz * factor;
      }
      posAttr.needsUpdate = true;

      rootGroup.rotation.y += dt * rotSpeed;
      rootGroup.rotation.x = Math.sin(elapsed * 0.55) * 0.1;
      rootGroup.scale.setScalar(coreScale);

      // Counter-rotating holographic orbital rings
      rings[0].mesh.rotation.z += dt * ringSpeed;
      rings[1].mesh.rotation.x -= dt * ringSpeed * 0.85;
      rings[2].mesh.rotation.y += dt * ringSpeed * 0.7;
      for (const r of rings) {
        r.mat.opacity = st === 'disconnected' ? 0.18 : 0.42 + smoothedAudio * 0.42;
      }

      // Dynamic energy trails
      trailGroup.rotation.y -= dt * ringSpeed * 0.6;
      trailGroup.rotation.z += dt * ringSpeed * 0.35;
      for (const tm of trailMaterials) {
        tm.opacity = st === 'disconnected' ? 0.1 : st === 'error' ? 0.18 : 0.28 + smoothedAudio * 0.55;
      }

      // Orbit particles gently & modulate distance with audio
      particles.rotation.y += dt * (0.14 + smoothedAudio * 0.45);
      particles.rotation.z -= dt * 0.08;
      const pAttr = particleGeo.attributes.position as THREE.BufferAttribute;
      const pArr = pAttr.array as Float32Array;
      const pExpand = 1 + smoothedAudio * 0.22;
      for (let i = 0; i < pArr.length; i += 3) {
        pArr[i] = particleBase[i] * pExpand;
        pArr[i + 1] = particleBase[i + 1] * pExpand + Math.sin(elapsed * 1.4 + i) * 0.03;
        pArr[i + 2] = particleBase[i + 2] * pExpand;
      }
      pAttr.needsUpdate = true;
      particleMat.opacity = st === 'disconnected' ? 0.25 : 0.6 + smoothedAudio * 0.38;

      // Dynamic audio-reactive lights
      cyanLight.intensity = st === 'disconnected' ? 1.0 : 3.8 + smoothedAudio * 6.5;
      purpleLight.intensity =
        st === 'thinking' ? 5.6 : st === 'disconnected' ? 0.8 : 3.2 + smoothedAudio * 5.2;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    afterDraw(tick);

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envRT?.dispose();
      pmremGen?.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [useLightweight]);

  if (useLightweight) {
    const reactiveScale =
      state === 'listening' || state === 'speaking'
        ? 1 + Math.min(0.24, audioLevel * 0.65)
        : state === 'thinking'
          ? 1.06
          : 1;

    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={`relative ${sizeClassName} flex items-center justify-center rounded-full cursor-pointer focus:outline-none`}
      >
        <div
          aria-hidden="true"
          className={`absolute inset-4 rounded-full border transition-transform duration-150 ${
            state === 'error'
              ? 'border-red-500/70 bg-red-500/10'
              : state === 'disconnected'
                ? 'border-slate-700 bg-slate-900/40'
                : 'border-sky-400/50 bg-gradient-to-br from-sky-500/15 via-blue-600/15 to-violet-500/20'
          }`}
          style={{ transform: `scale(${reactiveScale})` }}
        />
        <div
          className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full flex items-center justify-center border ${
            state === 'error'
              ? 'border-red-500 bg-red-950/70'
              : state === 'disconnected'
                ? 'border-slate-700 bg-[#0B111E]'
                : 'border-sky-400/70 bg-gradient-to-br from-[#0B111E] via-[#131C3A] to-[#1A1038] shadow-[0_0_45px_rgba(56,189,248,0.22)]'
          }`}
        >
          {state === 'error' ? (
            <AlertTriangle className="w-9 h-9 text-red-400" />
          ) : state === 'disconnected' ? (
            <WifiOff className="w-9 h-9 text-slate-400" />
          ) : (
            <div className="flex items-end gap-1.5 h-10">
              {[0.65, 1, 0.85, 1.15, 0.7].map((mult, i) => {
                const heightPx =
                  state === 'listening' || state === 'speaking'
                    ? Math.max(8, Math.min(38, 10 + audioLevel * 120 * mult))
                    : state === 'thinking'
                      ? 14 + ((i % 3) + 1) * 6
                      : 10;
                return (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full transition-[height] duration-100 ${
                      i % 2 === 0 ? 'bg-sky-400' : 'bg-violet-400'
                    }`}
                    style={{ height: `${heightPx}px` }}
                  />
                );
              })}
            </div>
          )}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`relative ${sizeClassName} flex items-center justify-center cursor-pointer focus:outline-none select-none`}
    >
      <div ref={containerRef} className="w-full h-full" />
      {state === 'error' && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <AlertTriangle className="w-8 h-8 text-red-400 drop-shadow" />
        </span>
      )}
      {state === 'disconnected' && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <WifiOff className="w-8 h-8 text-slate-400 drop-shadow" />
        </span>
      )}
    </button>
  );
};
