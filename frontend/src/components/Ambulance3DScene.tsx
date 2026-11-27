import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraPreset, HotspotId, HotspotInfo } from '../lib/ambulanceTwin';

interface Ambulance3DSceneProps {
  speedKmh: number;
  sirenActive: boolean;
  greenCorridor: boolean;
  hotspots: HotspotInfo[];
  selectedHotspot: HotspotId | null;
  onSelectHotspot: (id: HotspotId) => void;
  cameraPreset: CameraPreset;
  isDark: boolean;
}

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  orbit: { pos: [5.4, 3.2, 5.2], target: [0, 1.0, 0] },
  chase: { pos: [-6.2, 2.5, 0.2], target: [0.8, 1.0, 0] },
  top: { pos: [0.1, 7.6, 0.1], target: [0, 0.8, 0] },
  cabin: { pos: [-1.4, 2.3, 4.3], target: [-0.9, 1.2, 0] },
};

export default function Ambulance3DScene({
  speedKmh,
  sirenActive,
  greenCorridor,
  hotspots,
  selectedHotspot,
  onSelectHotspot,
  cameraPreset,
  isDark,
}: Ambulance3DSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pinRefs = useRef<Partial<Record<HotspotId, HTMLButtonElement | null>>>({});

  // Mutable refs for animation loop without re-creating WebGL context
  const speedRef = useRef(speedKmh);
  const sirenRef = useRef(sirenActive);
  const hotspotsRef = useRef(hotspots);
  const targetCameraRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    speedRef.current = speedKmh;
  }, [speedKmh]);

  useEffect(() => {
    sirenRef.current = sirenActive;
  }, [sirenActive]);

  useEffect(() => {
    hotspotsRef.current = hotspots;
  }, [hotspots]);

  useEffect(() => {
    const preset = CAMERA_PRESET_POSITIONS[cameraPreset];
    targetCameraRef.current = {
      pos: new THREE.Vector3(...preset.pos),
      target: new THREE.Vector3(...preset.target),
    };
  }, [cameraPreset]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? 0x070d1a : 0xf1f5f9);
    scene.fog = new THREE.Fog(isDark ? 0x070d1a : 0xf1f5f9, 14, 34);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(5.4, 3.2, 5.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.2;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(0, 1.0, 0);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, isDark ? 0.65 : 0.9);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, isDark ? 0.55 : 0.7);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, isDark ? 1.15 : 1.35);
    dirLight.position.set(7, 11, 6);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 26;
    dirLight.shadow.camera.left = -6;
    dirLight.shadow.camera.right = 6;
    dirLight.shadow.camera.top = 6;
    dirLight.shadow.camera.bottom = -6;
    scene.add(dirLight);

    // Road & Environment
    const groundGeo = new THREE.PlaneGeometry(60, 60);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x0b1324 : 0xe2e8f0,
      roughness: 0.95,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const roadGeo = new THREE.PlaneGeometry(50, 4.2);
    const roadMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x111c33 : 0x334155,
      roughness: 0.85,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    road.receiveShadow = true;
    scene.add(road);

    // Scrolling center lane dashes
    const dashGroup = new THREE.Group();
    const dashGeo = new THREE.PlaneGeometry(1.4, 0.12);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const dashes: THREE.Mesh[] = [];
    for (let i = -8; i <= 8; i++) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(i * 3.0, 0.018, 0);
      dashGroup.add(dash);
      dashes.push(dash);
    }
    scene.add(dashGroup);

    // Subtle side grid
    const gridHelper = new THREE.GridHelper(40, 40, isDark ? 0x1e293b : 0xcbd5e1, isDark ? 0x0f172a : 0xe2e8f0);
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);

    // ─── Ambulance 3D Model ───
    const ambulance = new THREE.Group();
    scene.add(ambulance);

    const whiteBodyMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.25,
      metalness: 0.12,
    });
    const tealAccentMat = new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      roughness: 0.3,
      metalness: 0.15,
    });
    const redStripeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.3,
      metalness: 0.1,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.55,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.85,
      transparent: true,
      opacity: 0.82,
    });

    // Rear Patient Box
    const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(3.05, 1.65, 1.88), whiteBodyMat);
    boxMesh.position.set(-0.75, 1.32, 0);
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    ambulance.add(boxMesh);

    // Red & Teal Emergency Stripes along patient box
    const stripeLeft = new THREE.Mesh(new THREE.BoxGeometry(3.07, 0.18, 1.9), redStripeMat);
    stripeLeft.position.set(-0.75, 1.05, 0);
    ambulance.add(stripeLeft);

    const tealBand = new THREE.Mesh(new THREE.BoxGeometry(3.07, 0.09, 1.9), tealAccentMat);
    tealBand.position.set(-0.75, 0.88, 0);
    ambulance.add(tealBand);

    // Medical Cross on both sides
    const addCross = (zPos: number) => {
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.03), redStripeMat);
      crossV.position.set(-0.95, 1.56, zPos);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.03), redStripeMat);
      crossH.position.set(-0.95, 1.56, zPos);
      ambulance.add(crossV, crossH);
    };
    addCross(0.95);
    addCross(-0.95);

    // Cab Main Body
    const cabMesh = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.78), whiteBodyMat);
    cabMesh.position.set(1.38, 1.12, 0);
    cabMesh.castShadow = true;
    ambulance.add(cabMesh);

    // Sloped Front Hood
    const hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 1.74), whiteBodyMat);
    hoodMesh.position.set(2.15, 0.84, 0);
    hoodMesh.castShadow = true;
    ambulance.add(hoodMesh);

    // Front Bumper & Grille
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 1.82), darkTrimMat);
    bumper.position.set(2.58, 0.45, 0);
    ambulance.add(bumper);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 1.1), darkTrimMat);
    grille.position.set(2.58, 0.78, 0);
    ambulance.add(grille);

    // Windshield & Side Cab Windows
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 1.58), glassMat);
    windshield.position.set(1.98, 1.42, 0);
    windshield.rotation.z = 0.28;
    ambulance.add(windshield);

    const cabWinLeft = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 1.8), glassMat);
    cabWinLeft.position.set(1.38, 1.38, 0);
    ambulance.add(cabWinLeft);

    // Rear Doors Seam & Window
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 1.2), glassMat);
    rearWin.position.set(-2.28, 1.56, 0);
    ambulance.add(rearWin);

    // Chassis Undercarriage
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.22, 1.62), darkTrimMat);
    chassis.position.set(0.1, 0.42, 0);
    chassis.castShadow = true;
    ambulance.add(chassis);

    // Roof AC & 5G Comms Pod
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 1.05), whiteBodyMat);
    acPod.position.set(-0.95, 2.24, 0);
    acPod.castShadow = true;
    ambulance.add(acPod);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.32, 8), tealAccentMat);
    antenna.position.set(-0.85, 2.48, 0);
    ambulance.add(antenna);

    // Emergency Lightbar (Roof)
    const lightbarBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 1.38), darkTrimMat);
    lightbarBase.position.set(0.35, 2.2, 0);
    ambulance.add(lightbarBase);

    const redBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const blueBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.56), redBeaconMat);
    redBeacon.position.set(0.35, 2.3, 0.38);
    const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.56), blueBeaconMat);
    blueBeacon.position.set(0.35, 2.3, -0.38);
    ambulance.add(redBeacon, blueBeacon);

    const redPointLight = new THREE.PointLight(0xef4444, 2.2, 5.5);
    redPointLight.position.set(0.35, 2.55, 0.55);
    const bluePointLight = new THREE.PointLight(0x3b82f6, 2.2, 5.5);
    bluePointLight.position.set(0.35, 2.55, -0.55);
    ambulance.add(redPointLight, bluePointLight);

    // Headlights & Taillights
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfef08a,
      emissiveIntensity: 1.4,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.0,
    });
    [-0.64, 0.64].forEach((z) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.28), headlightMat);
      hl.position.set(2.58, 0.72, z);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.22), tailMat);
      tl.position.set(-2.28, 0.82, z * 1.15);
      ambulance.add(hl, tl);
    });

    // Wheels (4 rotating wheels)
    const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.28, 24);
    wheelGeo.rotateX(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12);
    rimGeo.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.25 });

    const wheels: THREE.Group[] = [];
    const wheelPositions: [number, number, number][] = [
      [1.62, 0.4, 0.92],
      [1.62, 0.4, -0.92],
      [-1.35, 0.4, 0.92],
      [-1.35, 0.4, -0.92],
    ];
    wheelPositions.forEach(([x, y, z]) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wg.add(tire, rim);
      ambulance.add(wg);
      wheels.push(wg);
    });

    // ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    let animId = 0;
    let lastTime = performance.now();
    const tempVec = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const currentSpeed = speedRef.current;
      const wheelAngularVel = (currentSpeed / 3.6) / 0.4;

      // Rotate wheels
      wheels.forEach((w) => {
        w.rotation.z -= wheelAngularVel * dt;
      });

      // Scroll road dashes
      const roadSpeed = (currentSpeed / 3.6) * 0.45;
      dashes.forEach((d) => {
        d.position.x -= roadSpeed * dt;
        if (d.position.x < -25.5) d.position.x += 51;
      });

      // Subtle suspension bounce when moving
      if (currentSpeed > 2) {
        ambulance.position.y = Math.sin(now * 0.012) * 0.012;
      } else {
        ambulance.position.y = 0;
      }

      // Flashing emergency lightbar
      if (sirenRef.current) {
        const pulse = Math.sin(now * 0.018);
        const redOn = pulse > 0;
        redBeaconMat.emissiveIntensity = redOn ? 2.8 : 0.25;
        blueBeaconMat.emissiveIntensity = redOn ? 0.25 : 2.8;
        redPointLight.intensity = redOn ? 2.6 : 0.1;
        bluePointLight.intensity = redOn ? 0.1 : 2.6;
      } else {
        redBeaconMat.emissiveIntensity = 0.15;
        blueBeaconMat.emissiveIntensity = 0.15;
        redPointLight.intensity = 0;
        bluePointLight.intensity = 0;
      }

      // Smooth camera preset transition
      if (targetCameraRef.current) {
        camera.position.lerp(targetCameraRef.current.pos, 0.08);
        controls.target.lerp(targetCameraRef.current.target, 0.08);
        if (camera.position.distanceTo(targetCameraRef.current.pos) < 0.06) {
          targetCameraRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Project 3D hotspots to 2D screen coords via DOM refs (avoids 60fps React re-renders)
      const w = container.clientWidth;
      const h = container.clientHeight;
      hotspotsRef.current.forEach((hs) => {
        const el = pinRefs.current[hs.id];
        if (!el) return;
        tempVec.set(hs.position[0], hs.position[1] + ambulance.position.y, hs.position[2]);
        tempVec.project(camera);
        const visible = tempVec.z < 1 && tempVec.z > -1;
        if (visible) {
          el.style.display = 'block';
          el.style.left = `${(tempVec.x * 0.5 + 0.5) * w}px`;
          el.style.top = `${(-tempVec.y * 0.5 + 0.5) * h}px`;
        } else {
          el.style.display = 'none';
        }
      });
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isDark]);

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden rounded-2xl">
      {/* 2D Projected Interactive Hotspot Pins */}
      {hotspots.map((info) => {
        const isSelected = selectedHotspot === info.id;
        return (
          <button
            key={info.id}
            ref={(el) => {
              pinRefs.current[info.id] = el;
            }}
            onClick={() => onSelectHotspot(info.id)}
            style={{ display: 'none' }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 group transition-transform duration-150 ${
              isSelected ? 'scale-110 z-20' : 'hover:scale-110'
            }`}
            title={info.label}
          >
            <span className="relative flex h-6 w-6 items-center justify-center">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-55 ${
                  info.status === 'warning'
                    ? 'bg-amber-400'
                    : isSelected || info.status === 'active'
                    ? 'bg-teal-400'
                    : 'bg-sky-400'
                }`}
              />
              <span
                className={`relative inline-flex items-center justify-center rounded-full h-4 w-4 border-2 border-white shadow-md ${
                  info.status === 'warning'
                    ? 'bg-amber-500'
                    : isSelected
                    ? 'bg-teal-500'
                    : info.status === 'active'
                    ? 'bg-rose-500'
                    : 'bg-sky-500'
                }`}
              />
            </span>
            <span
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -top-7 whitespace-nowrap px-2 py-0.5 rounded-md text-[10px] font-bold shadow-sm border transition-opacity ${
                isSelected
                  ? 'opacity-100 bg-slate-900 text-white border-slate-700'
                  : 'opacity-0 group-hover:opacity-100 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {info.label}
            </span>
          </button>
        );
      })}

      {/* Green Corridor Subtle Banner */}
      {greenCorridor && sirenActive && (
        <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 backdrop-blur-md flex items-center space-x-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
            Green Corridor Active · Drag to Orbit
          </span>
        </div>
      )}
    </div>
  );
}
