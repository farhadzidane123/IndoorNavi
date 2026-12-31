"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import campusGeometry from "@/lib/routing/campus-geometry.json";
import type {
  ComputedRoute,
  DirectionStep,
  NavigationFloor,
  NavigationNode,
  NavigationRoom,
} from "@/lib/routing/engine";

type GeometryPolygon = {
  roomCode: string | null;
  label: string;
  category: string;
  open: boolean;
  icon: string | null;
  poly: number[][];
  doors: number[][];
};

type GeometryFloor = {
  key: string;
  block: string;
  level: number;
  name: string;
  origin: number[];
  elevation: number;
  ox: number;
  oy: number;
  width: number;
  height: number;
  outline: number[][];
  polygons: GeometryPolygon[];
};

const SCALE = campusGeometry.scale; // 1/24 m per plan unit
const EXPLODED_GAP = 140; // extra vertical plan-units per elevation rank when exploded

const CATEGORY_HEX: Record<string, number> = {
  lab: 0x2563eb,
  teaching: 0xd97706,
  office: 0x7c3aed,
  social: 0x10b981,
  amenity: 0xdb2777,
  circulation: 0x475569,
  service: 0x64748b,
  landscape: 0x15803d,
  bridge: 0x9333ea,
};

function makeExtrudedPoly(poly: number[][], depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  poly.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x!, z!);
    else shape.lineTo(x!, z!);
  });
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 4,
  });
  geom.rotateX(Math.PI / 2);
  geom.translate(0, depth, 0);
  geom.computeVertexNormals();
  return geom;
}

function makeTextSprite(
  text: string,
  bgColor = "rgba(15, 12, 26, 0.86)",
  borderColor = "rgba(167, 139, 250, 0.65)",
  textColor = "#f8fafc",
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const fontSize = 26;
  ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
  const textWidth = ctx.measureText(text).width;
  canvas.width = Math.max(96, Math.ceil(textWidth + 32));
  canvas.height = 46;

  ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3;

  const r = 12;
  const w = canvas.width - 4;
  const h = canvas.height - 4;
  ctx.beginPath();
  ctx.moveTo(2 + r, 2);
  ctx.lineTo(2 + w - r, 2);
  ctx.quadraticCurveTo(2 + w, 2, 2 + w, 2 + r);
  ctx.lineTo(2 + w, 2 + h - r);
  ctx.quadraticCurveTo(2 + w, 2 + h, 2 + w - r, 2 + h);
  ctx.lineTo(2 + r, 2 + h);
  ctx.quadraticCurveTo(2, 2 + h, 2, 2 + h - r);
  ctx.lineTo(2, 2 + r);
  ctx.quadraticCurveTo(2, 2, 2 + r, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(canvas.width * 0.48, canvas.height * 0.48, 1);
  sprite.renderOrder = 20;
  return sprite;
}

/** Build a 3D safety railing segment (top rail, mid rail, glass panel, and vertical posts) between two 3D points */
function addRailingSegment(
  parent: THREE.Group,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  height: number,
  railMat: THREE.Material,
  postMat: THREE.Material,
  glassMat?: THREE.Material,
) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const length = dir.length();
  if (length < 2) return;

  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  const horizontalLen = Math.hypot(dir.x, dir.z);
  const yaw = Math.atan2(-dir.z, dir.x);
  const pitch = Math.atan2(dir.y, Math.max(0.001, horizontalLen));

  const group = new THREE.Group();
  group.position.copy(mid);
  group.rotation.order = "YXZ";
  group.rotation.y = yaw;
  group.rotation.z = pitch;

  // Top handrail
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(length, 3.2, 3.2), railMat);
  topRail.position.y = height;
  group.add(topRail);

  // Mid rail
  const midRail = new THREE.Mesh(new THREE.BoxGeometry(length, 2.0, 2.0), railMat);
  midRail.position.y = height * 0.52;
  group.add(midRail);

  // Optional translucent glass balustrade
  if (glassMat) {
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(length, height * 0.84, 1.2),
      glassMat,
    );
    glass.position.y = height * 0.46;
    group.add(glass);
  }

  parent.add(group);

  // Vertical balustrade posts evenly spaced along p1 -> p2
  const postCount = Math.max(2, Math.floor(length / 32) + 1);
  const postGeom = new THREE.CylinderGeometry(1.4, 1.4, height, 6);
  for (let i = 0; i < postCount; i += 1) {
    const t = i / (postCount - 1);
    const pos = new THREE.Vector3().lerpVectors(p1, p2, t);
    const post = new THREE.Mesh(postGeom, postMat);
    post.position.set(pos.x, pos.y + height / 2, pos.z);
    parent.add(post);
  }
}

/** Build a prominent 3D stepped staircase with treads, risers, and dual side handrails */
function add3DStaircase(
  parent: THREE.Group,
  poly: number[][],
  flightHeight: number,
  treadMat: THREE.Material,
  railMat: THREE.Material,
  postMat: THREE.Material,
) {
  const xs = poly.map(([x]) => x!);
  const zs = poly.map(([, z]) => z!);
  const x1 = Math.min(...xs);
  const x2 = Math.max(...xs);
  const z1 = Math.min(...zs);
  const z2 = Math.max(...zs);
  const w = x2 - x1;
  const d = z2 - z1;
  const runAlongX = w >= d;
  const steps = 10;
  const stepRise = flightHeight / steps;

  const stairGroup = new THREE.Group();

  for (let s = 0; s < steps; s += 1) {
    const h = (s + 1) * stepRise;
    if (runAlongX) {
      const stepW = w / steps;
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(stepW - 0.6, h, d - 6),
        treadMat,
      );
      tread.position.set(x1 + stepW * (s + 0.5), h / 2, (z1 + z2) / 2);
      stairGroup.add(tread);
    } else {
      const stepD = d / steps;
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(w - 6, h, stepD - 0.6),
        treadMat,
      );
      tread.position.set((x1 + x2) / 2, h / 2, z1 + stepD * (s + 0.5));
      stairGroup.add(tread);
    }
  }

  // Sloped handrails on both sides of the staircase
  const railHeight = 24;
  if (runAlongX) {
    addRailingSegment(
      stairGroup,
      new THREE.Vector3(x1 + 2, 4, z1 + 3),
      new THREE.Vector3(x2 - 2, flightHeight, z1 + 3),
      railHeight,
      railMat,
      postMat,
    );
    addRailingSegment(
      stairGroup,
      new THREE.Vector3(x1 + 2, 4, z2 - 3),
      new THREE.Vector3(x2 - 2, flightHeight, z2 - 3),
      railHeight,
      railMat,
      postMat,
    );
  } else {
    addRailingSegment(
      stairGroup,
      new THREE.Vector3(x1 + 3, 4, z1 + 2),
      new THREE.Vector3(x1 + 3, flightHeight, z2 - 2),
      railHeight,
      railMat,
      postMat,
    );
    addRailingSegment(
      stairGroup,
      new THREE.Vector3(x2 - 3, 4, z1 + 2),
      new THREE.Vector3(x2 - 3, flightHeight, z2 - 2),
      railHeight,
      railMat,
      postMat,
    );
  }

  parent.add(stairGroup);
}

type FloorMap3DViewerProps = {
  floors: NavigationFloor[];
  rooms: NavigationRoom[];
  nodes: NavigationNode[];
  route?: ComputedRoute | null;
  activeStep?: DirectionStep | null;
  activeStepIndex?: number | null;
  startNodeId?: string | null;
  startRoomCode?: string | null;
  destRoomCode?: string | null;
  selectedRoomCode?: string | null;
  onSelectRoom?: (room: NavigationRoom | null) => void;
  onSetStartRoom?: (roomCode: string) => void;
  onSetDestRoom?: (roomCode: string) => void;
};

export function FloorMap3DViewer({
  floors,
  rooms,
  nodes,
  route = null,
  activeStep = null,
  activeStepIndex = null,
  startNodeId = null,
  startRoomCode = null,
  destRoomCode = null,
  selectedRoomCode = null,
  onSelectRoom,
  onSetStartRoom,
  onSetDestRoom,
}: FloorMap3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [exploded, setExploded] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [cameraMode, setCameraMode] = useState<"iso" | "top">("iso");

  const roomsByCode = useMemo(
    () => new Map(rooms.map((r) => [r.code.toUpperCase(), r])),
    [rooms],
  );

  const floorsById = useMemo(
    () => new Map(floors.map((f) => [f.id, f])),
    [floors],
  );

  const nodesById = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes],
  );

  const geomFloorByBlockLevel = useMemo(() => {
    const map = new Map<string, GeometryFloor>();
    for (const gf of campusGeometry.floors as GeometryFloor[]) {
      map.set(`${gf.block}:${gf.level}`, gf);
    }
    return map;
  }, []);

  const selectedRoom = useMemo(() => {
    if (!selectedRoomCode) return null;
    return roomsByCode.get(selectedRoomCode.toUpperCase()) ?? null;
  }, [roomsByCode, selectedRoomCode]);

  // Compute elevation rank per floor for exploded mode
  const uniqueElevations = useMemo(
    () =>
      [
        ...new Set(
          (campusGeometry.floors as GeometryFloor[]).map((f) => f.elevation),
        ),
      ].sort((a, b) => a - b),
    [],
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 500;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0a14);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 400);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 8;
    controls.maxDistance = 160;

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xe9d5ff, 0x1e1b2e, 1.35);
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
    dirLight.position.set(45, 85, 55);
    scene.add(dirLight);
    const rimLight = new THREE.DirectionalLight(0xa78bfa, 0.55);
    rimLight.position.set(-50, 40, -40);
    scene.add(rimLight);

    // Subtle ground grid
    const grid = new THREE.GridHelper(130, 32, 0x3b2f63, 0x1a152b);
    grid.position.y = -6;
    scene.add(grid);

    const root = new THREE.Group();
    root.scale.setScalar(SCALE);
    scene.add(root);

    const content = new THREE.Group();
    root.add(content);

    // Shared materials
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x1c172e,
      roughness: 0.9,
      metalness: 0.05,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.75,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
    });
    const stairTreadMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.55,
      metalness: 0.15,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.3,
      metalness: 0.7,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.4,
      metalness: 0.6,
    });
    const bridgeRailMat = new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      roughness: 0.25,
      metalness: 0.65,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
    });
    const liftShaftMat = new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      roughness: 0.3,
      metalness: 0.2,
      transparent: true,
      opacity: 0.35,
    });

    const getFloorY = (elevation: number) => {
      const rank = uniqueElevations.indexOf(elevation);
      return elevation + (exploded && rank >= 0 ? rank * EXPLODED_GAP : 0);
    };

    const pickableMeshes: THREE.Object3D[] = [];
    const normStart = startRoomCode?.toUpperCase() ?? null;
    const normDest = destRoomCode?.toUpperCase() ?? null;
    const normSel = selectedRoomCode?.toUpperCase() ?? null;

    // Build all 6 floors
    for (const gf of campusGeometry.floors as GeometryFloor[]) {
      const floorGroup = new THREE.Group();
      const y = getFloorY(gf.elevation);
      floorGroup.position.set(gf.origin[0]!, y, gf.origin[1]!);
      content.add(floorGroup);

      // Floor slab
      const slab = new THREE.Mesh(makeExtrudedPoly(gf.outline, 7), slabMat);
      slab.position.y = -7;
      floorGroup.add(slab);

      // Crisp slab border line
      const outlinePts = gf.outline.map(([x, z]) => new THREE.Vector3(x!, 0.8, z!));
      outlinePts.push(outlinePts[0]!.clone());
      const outlineLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(outlinePts),
        new THREE.LineBasicMaterial({ color: 0x64748b }),
      );
      floorGroup.add(outlineLine);

      // Rooms, stairs, voids, and railings
      for (const p of gf.polygons) {
        const codeUpper = p.roomCode?.toUpperCase() ?? null;
        const isStart = Boolean(normStart && codeUpper === normStart);
        const isDest = Boolean(normDest && codeUpper === normDest);
        const isSelected = Boolean(normSel && codeUpper === normSel);
        const isStairs = p.icon === "stairs";
        const isLift = p.icon === "lift";
        const isVoid = p.label === "Void";

        if (isStairs && p.poly.length === 4) {
          const xs = p.poly.map(([x]) => x!);
          const zs = p.poly.map(([, z]) => z!);
          const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
          const cz = (Math.min(...zs) + Math.max(...zs)) / 2;

          if (gf.level === 3) {
            // Top floor (Aras Tiga): render recessed stairwell landing + 3D safety railings (no stairs above roof)
            const landing = new THREE.Mesh(
              makeExtrudedPoly(p.poly, 2.5),
              stairTreadMat,
            );
            landing.position.y = 0.5;
            floorGroup.add(landing);

            for (let i = 0; i < p.poly.length; i += 1) {
              const [x1, z1] = p.poly[i]!;
              const [x2, z2] = p.poly[(i + 1) % p.poly.length]!;
              addRailingSegment(
                floorGroup,
                new THREE.Vector3(x1!, 1, z1!),
                new THREE.Vector3(x2!, 1, z2!),
                24,
                railMat,
                postMat,
              );
            }

            if (showLabels) {
              const sprite = makeTextSprite(
                "STAIRS ↓",
                "rgba(120, 53, 15, 0.92)",
                "rgba(251, 191, 36, 0.9)",
                "#fef3c7",
              );
              sprite.position.set(cx, 40, cz);
              floorGroup.add(sprite);
            }
          } else {
            // Ascending 3D stepped staircase with dual sloped handrails
            const flightH = exploded ? 76 : 68;
            add3DStaircase(
              floorGroup,
              p.poly,
              flightH,
              stairTreadMat,
              railMat,
              postMat,
            );
            if (showLabels) {
              const sprite = makeTextSprite(
                "STAIRS",
                "rgba(120, 53, 15, 0.92)",
                "rgba(251, 191, 36, 0.9)",
                "#fef3c7",
              );
              sprite.position.set(cx, flightH + 26, cz);
              floorGroup.add(sprite);
            }
          }
          continue;
        }

        if (isVoid && p.poly.length === 4) {
          // Dark atrium void + prominent 3D safety railings around all 4 sides
          const voidMesh = new THREE.Mesh(
            makeExtrudedPoly(p.poly, 2),
            new THREE.MeshBasicMaterial({ color: 0x07050f }),
          );
          voidMesh.position.y = 0.4;
          floorGroup.add(voidMesh);

          for (let i = 0; i < p.poly.length; i += 1) {
            const [x1, z1] = p.poly[i]!;
            const [x2, z2] = p.poly[(i + 1) % p.poly.length]!;
            addRailingSegment(
              floorGroup,
              new THREE.Vector3(x1!, 1, z1!),
              new THREE.Vector3(x2!, 1, z2!),
              26,
              railMat,
              postMat,
              glassMat,
            );
          }
          continue;
        }

        if (isLift && p.poly.length === 4) {
          const liftMesh = new THREE.Mesh(
            makeExtrudedPoly(p.poly, exploded ? 84 : 74),
            liftShaftMat,
          );
          liftMesh.position.y = 0.5;
          floorGroup.add(liftMesh);
          if (showLabels) {
            const xs = p.poly.map(([x]) => x!);
            const zs = p.poly.map(([, z]) => z!);
            const sprite = makeTextSprite(
              "LIFT B",
              "rgba(49, 46, 129, 0.92)",
              "rgba(129, 140, 248, 0.9)",
              "#e0e7ff",
            );
            sprite.position.set(
              (Math.min(...xs) + Math.max(...xs)) / 2,
              96,
              (Math.min(...zs) + Math.max(...zs)) / 2,
            );
            floorGroup.add(sprite);
          }
          continue;
        }

        // Regular room or open area
        const colorHex = isDest
          ? 0xf43f5e
          : isStart
            ? 0x14b8a6
            : isSelected
              ? 0xa855f7
              : CATEGORY_HEX[p.category] ?? 0x475569;

        const roomFloorMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.72,
          metalness: 0.08,
          transparent: true,
          opacity: p.open ? 0.42 : isDest || isStart || isSelected ? 0.95 : 0.82,
        });

        const roomHeight = p.open ? 2 : 34;
        const mesh = new THREE.Mesh(
          makeExtrudedPoly(p.poly, roomHeight),
          p.open ? roomFloorMat : wallMat,
        );
        mesh.position.y = 0.5;

        // Add colored floor pad inside closed rooms for crisp visual contrast
        if (!p.open) {
          const pad = new THREE.Mesh(makeExtrudedPoly(p.poly, 3), roomFloorMat);
          pad.position.y = 0.8;
          if (p.roomCode) {
            pad.userData.roomCode = p.roomCode;
            pickableMeshes.push(pad);
          }
          floorGroup.add(pad);
        }

        if (p.roomCode) {
          mesh.userData.roomCode = p.roomCode;
          pickableMeshes.push(mesh);
        }
        floorGroup.add(mesh);

        // Room code sprite label
        if (showLabels && p.roomCode) {
          const xs = p.poly.map(([x]) => x!);
          const zs = p.poly.map(([, z]) => z!);
          const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
          const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
          const sprite = makeTextSprite(
            p.roomCode,
            isDest
              ? "rgba(190, 18, 60, 0.95)"
              : isStart
                ? "rgba(15, 118, 110, 0.95)"
                : "rgba(15, 12, 26, 0.86)",
            isDest
              ? "#fda4af"
              : isStart
                ? "#5eead4"
                : "rgba(167, 139, 250, 0.65)",
          );
          sprite.position.set(cx, roomHeight + 18, cz);
          floorGroup.add(sprite);
        }
      }
    }

    // Upper Inter-Block Bridge (Blok A Aras Dua <-> Blok B Aras Tiga) with prominent 3D railings
    const upperBridge = campusGeometry.bridges[0]!;
    if (upperBridge.poly) {
      const bridgeY = getFloorY(upperBridge.elevation!);
      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.y = bridgeY;
      const deck = new THREE.Mesh(makeExtrudedPoly(upperBridge.poly, 7), slabMat);
      deck.position.y = -7;
      bridgeGroup.add(deck);

      // North & South bridge safety railings with glass panels and posts
      const bXs = upperBridge.poly.map(([x]) => x!);
      const bZs = upperBridge.poly.map(([, z]) => z!);
      const bx1 = Math.min(...bXs);
      const bx2 = Math.max(...bXs);
      const bz1 = Math.min(...bZs);
      const bz2 = Math.max(...bZs);
      addRailingSegment(
        bridgeGroup,
        new THREE.Vector3(bx1, 1, bz1 + 2),
        new THREE.Vector3(bx2, 1, bz1 + 2),
        28,
        bridgeRailMat,
        postMat,
        glassMat,
      );
      addRailingSegment(
        bridgeGroup,
        new THREE.Vector3(bx1, 1, bz2 - 2),
        new THREE.Vector3(bx2, 1, bz2 - 2),
        28,
        bridgeRailMat,
        postMat,
        glassMat,
      );
      if (showLabels) {
        const bSprite = makeTextSprite(
          "UPPER BRIDGE (A2 ↔ B3)",
          "rgba(88, 28, 135, 0.92)",
          "#d8b4fe",
          "#f3e8ff",
        );
        bSprite.position.set((bx1 + bx2) / 2, 46, (bz1 + bz2) / 2);
        bridgeGroup.add(bSprite);
      }
      content.add(bridgeGroup);
    }

    // Ground Inter-Block Sloped Walkway (Blok A Aras Bawah <-> Blok B Aras Bawah) with sloped railings
    const yA1 = getFloorY(0);
    const yB1 = getFloorY(-96);
    const rampGroup = new THREE.Group();
    const pStart = new THREE.Vector3(-40, yB1, 442);
    const pEnd = new THREE.Vector3(80, yA1, 582);
    const rampDir = new THREE.Vector3().subVectors(pEnd, pStart);
    const rampLen = rampDir.length();
    const rampMid = new THREE.Vector3().addVectors(pStart, pEnd).multiplyScalar(0.5);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 6, 44), slabMat);
    rampDeck.position.copy(rampMid);
    rampDeck.rotation.order = "YXZ";
    rampDeck.rotation.y = Math.atan2(-rampDir.z, rampDir.x);
    rampDeck.rotation.z = Math.atan2(
      rampDir.y,
      Math.hypot(rampDir.x, rampDir.z),
    );
    rampGroup.add(rampDeck);

    // Sloped railings on both sides of the ground walkway
    const perp = new THREE.Vector3(-rampDir.z, 0, rampDir.x)
      .normalize()
      .multiplyScalar(20);
    addRailingSegment(
      rampGroup,
      pStart.clone().add(perp),
      pEnd.clone().add(perp),
      26,
      bridgeRailMat,
      postMat,
      glassMat,
    );
    addRailingSegment(
      rampGroup,
      pStart.clone().sub(perp),
      pEnd.clone().sub(perp),
      26,
      bridgeRailMat,
      postMat,
      glassMat,
    );
    content.add(rampGroup);

    // Helper: convert a Supabase NavigationNode to 3D world plan coordinates
    const nodeTo3D = (node: NavigationNode): THREE.Vector3 | null => {
      const floor = floorsById.get(node.floor_id);
      if (!floor) return null;
      const gf = geomFloorByBlockLevel.get(`${floor.block}:${floor.level}`);
      if (!gf) return null;
      const worldX = node.x + gf.ox + gf.origin[0]!;
      const worldZ = node.y + gf.oy + gf.origin[1]!;
      const worldY = getFloorY(gf.elevation) + 14;
      return new THREE.Vector3(worldX, worldY, worldZ);
    };

    // Render crisp piecewise-straight 3D Route Segments (no spline cutting through walls or railings)
    if (route && route.nodeIds.length >= 2) {
      const corridorTubeMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.72,
        roughness: 0.28,
      });
      const transitionTubeMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        roughness: 0.3,
      });
      const jointGeom = new THREE.SphereGeometry(5.2, 10, 10);
      const upVec = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i < route.nodeIds.length - 1; i += 1) {
        const nA = nodesById.get(route.nodeIds[i]!);
        const nB = nodesById.get(route.nodeIds[i + 1]!);
        if (!nA || !nB) continue;
        const pA = nodeTo3D(nA);
        const pB = nodeTo3D(nB);
        if (!pA || !pB) continue;

        const dir = new THREE.Vector3().subVectors(pB, pA);
        const len = dir.length();
        if (len < 0.5) continue;

        const isVerticalTransition = nA.floor_id !== nB.floor_id;
        const mat = isVerticalTransition ? transitionTubeMat : corridorTubeMat;
        const radius = isVerticalTransition ? 4.2 : 5.0;

        const segMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, len, 8),
          mat,
        );
        segMesh.position.addVectors(pA, pB).multiplyScalar(0.5);
        segMesh.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
        content.add(segMesh);

        // Smooth corner joint sphere so 90-degree turns join cleanly
        const joint = new THREE.Mesh(jointGeom, corridorTubeMat);
        joint.position.copy(pA);
        content.add(joint);
      }
    }

    // Start & Destination 3D pins
    const effectiveStartId = route?.nodeIds[0] ?? startNodeId;
    if (effectiveStartId) {
      const sn = nodesById.get(effectiveStartId);
      const sp = sn ? nodeTo3D(sn) : null;
      if (sp) {
        const pin = new THREE.Mesh(
          new THREE.SphereGeometry(12, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0x14b8a6,
            emissive: 0x0d9488,
            emissiveIntensity: 0.6,
          }),
        );
        pin.position.copy(sp).add(new THREE.Vector3(0, 12, 0));
        content.add(pin);
        const lbl = makeTextSprite("START", "rgba(15, 118, 110, 0.95)", "#5eead4");
        lbl.position.copy(sp).add(new THREE.Vector3(0, 44, 0));
        content.add(lbl);
      }
    }

    const effectiveDestId =
      route && route.nodeIds.length > 0
        ? route.nodeIds[route.nodeIds.length - 1]
        : destRoomCode
          ? roomsByCode.get(destRoomCode.toUpperCase())?.graph_node_id ?? null
          : null;
    if (effectiveDestId) {
      const dn = nodesById.get(effectiveDestId);
      const dp = dn ? nodeTo3D(dn) : null;
      if (dp) {
        const pin = new THREE.Mesh(
          new THREE.SphereGeometry(13, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0xf43f5e,
            emissive: 0xe11d48,
            emissiveIntensity: 0.7,
          }),
        );
        pin.position.copy(dp).add(new THREE.Vector3(0, 12, 0));
        content.add(pin);
        const lbl = makeTextSprite("DEST", "rgba(190, 18, 60, 0.95)", "#fda4af");
        lbl.position.copy(dp).add(new THREE.Vector3(0, 44, 0));
        content.add(lbl);
      }
    }

    // Active Step 3D Pulsing Beacon
    let beaconRing: THREE.Mesh | null = null;
    let focusTargetWorld: THREE.Vector3 | null = null;
    if (activeStep) {
      const floor = floorsById.get(activeStep.floorId);
      const gf = floor
        ? geomFloorByBlockLevel.get(`${floor.block}:${floor.level}`)
        : null;
      if (gf) {
        const bx = activeStep.x + gf.ox + gf.origin[0]!;
        const bz = activeStep.y + gf.oy + gf.origin[1]!;
        const by = getFloorY(gf.elevation) + 18;
        const beaconPos = new THREE.Vector3(bx, by, bz);

        const core = new THREE.Mesh(
          new THREE.SphereGeometry(10, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 0.9,
          }),
        );
        core.position.copy(beaconPos);
        content.add(core);

        beaconRing = new THREE.Mesh(
          new THREE.RingGeometry(12, 18, 28),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
          }),
        );
        beaconRing.rotation.x = -Math.PI / 2;
        beaconRing.position.copy(beaconPos);
        content.add(beaconRing);

        if (activeStepIndex !== null) {
          const bLbl = makeTextSprite(
            `Step ${activeStepIndex + 1}`,
            "rgba(12, 74, 110, 0.95)",
            "#7dd3fc",
            "#f0f9ff",
          );
          bLbl.position.copy(beaconPos).add(new THREE.Vector3(0, 36, 0));
          content.add(bLbl);
        }

        focusTargetWorld = beaconPos.clone();
      }
    }

    // Update world matrices so Box3 is measured in scaled world meters, then center at (0, y, 0)
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(content);
    const center = box.getCenter(new THREE.Vector3());
    content.position.x -= center.x / SCALE;
    content.position.z -= center.z / SCALE;
    grid.position.y = box.min.y - 1.5;

    // Set camera position based on activeStep or cameraMode
    if (focusTargetWorld) {
      const targetScaled = focusTargetWorld
        .clone()
        .add(new THREE.Vector3(content.position.x, 0, content.position.z))
        .multiplyScalar(SCALE);
      controls.target.copy(targetScaled);
      camera.position.copy(
        targetScaled.clone().add(new THREE.Vector3(18, 22, 22)),
      );
    } else if (cameraMode === "top") {
      controls.target.set(0, center.y, 0);
      camera.position.set(0, center.y + 88, 0.01);
    } else {
      controls.target.set(0, center.y, 0);
      camera.position.set(42, center.y + (exploded ? 50 : 38), 60);
    }
    controls.update();

    // Raycaster for clicking 3D rooms
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!onSelectRoom) return;
      if (
        Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) >
        6
      ) {
        return; // Ignore drags/orbits
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length > 0) {
        const code = hits[0]?.object.userData?.roomCode as string | undefined;
        if (code) {
          const room = roomsByCode.get(code.toUpperCase()) ?? null;
          if (room) onSelectRoom(room);
        }
      }
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (beaconRing) {
        const pulse = 1 + ((t * 1.4) % 1.4);
        beaconRing.scale.set(pulse, pulse, 1);
        (beaconRing.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0.08,
          1 - (pulse - 1) / 1.4,
        );
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [
    activeStep,
    activeStepIndex,
    cameraMode,
    destRoomCode,
    exploded,
    floorsById,
    geomFloorByBlockLevel,
    nodesById,
    onSelectRoom,
    roomsByCode,
    route,
    selectedRoomCode,
    showLabels,
    startNodeId,
    startRoomCode,
    uniqueElevations,
  ]);

  return (
    <div className="space-y-4">
      {/* 3D Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            className={
              exploded
                ? "fin-btn-primary min-h-8 rounded-lg px-3 text-xs font-semibold text-white"
                : "min-h-8 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
            }
            onClick={() => setExploded((prev) => !prev)}
            type="button"
          >
            {exploded ? "Exploded Floors" : "Assembled Building"}
          </button>
          <button
            className={
              cameraMode === "iso"
                ? "min-h-8 rounded-lg border border-violet-400/50 bg-violet-500/20 px-3 text-xs font-semibold text-violet-100"
                : "min-h-8 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-300 hover:bg-white/10"
            }
            onClick={() => setCameraMode("iso")}
            type="button"
          >
            3D Isometric
          </button>
          <button
            className={
              cameraMode === "top"
                ? "min-h-8 rounded-lg border border-violet-400/50 bg-violet-500/20 px-3 text-xs font-semibold text-violet-100"
                : "min-h-8 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-300 hover:bg-white/10"
            }
            onClick={() => setCameraMode("top")}
            type="button"
          >
            Top-Down
          </button>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
          <input
            checked={showLabels}
            className="h-3.5 w-3.5 rounded accent-violet-500"
            onChange={(e) => setShowLabels(e.target.checked)}
            type="checkbox"
          />
          Room &amp; stair labels
        </label>
      </div>

      {/* 3D WebGL Canvas */}
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0c0a14] shadow-inner">
        <div
          aria-label="Interactive 3D FCSIT campus map"
          className="h-[500px] w-full cursor-grab active:cursor-grabbing"
          ref={mountRef}
        />
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl border border-white/15 bg-[#141022]/90 px-3 py-1.5 text-[11px] font-medium text-slate-300 backdrop-blur-md">
          Drag to orbit · Scroll to zoom · Right-drag to pan · Click any room
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
          3D Stairs &amp; Handrails
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
          Lift B Shaft
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-purple-400" />
          Bridges &amp; Safety Railings
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
          Start
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          Destination / 3D Route
        </span>
      </div>

      {/* Selected Room Quick Action Card */}
      {selectedRoom && (onSetStartRoom || onSetDestRoom) ? (
        <div className="rounded-2xl border border-violet-400/35 bg-[#1b1630] p-4 shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-violet-300">
                  {selectedRoom.code}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                  {selectedRoom.block} · {selectedRoom.floor?.name ?? ""}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-white">
                {selectedRoom.name_ms ?? selectedRoom.name ?? selectedRoom.code}
              </p>
              {selectedRoom.name_en ? (
                <p className="text-xs text-slate-400">{selectedRoom.name_en}</p>
              ) : null}
            </div>
            {onSelectRoom ? (
              <button
                aria-label="Close selected room card"
                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
                onClick={() => onSelectRoom(null)}
                type="button"
              >
                ×
              </button>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {onSetDestRoom ? (
              <button
                className="fin-btn-primary min-h-9 rounded-xl px-3.5 text-xs font-semibold text-white"
                onClick={() => onSetDestRoom(selectedRoom.code)}
                type="button"
              >
                Directions to here
              </button>
            ) : null}
            {onSetStartRoom ? (
              <button
                className="min-h-9 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3.5 text-xs font-semibold text-teal-100 hover:bg-teal-500/25"
                onClick={() => onSetStartRoom(selectedRoom.code)}
                type="button"
              >
                Set as start
              </button>
            ) : null}
            <Link
              className="inline-flex min-h-9 items-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/15"
              href={`/rooms/${encodeURIComponent(selectedRoom.code)}`}
            >
              Details &amp; timetable
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
