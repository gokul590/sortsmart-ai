"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BinRecord, CentreRecord, RouteRecord, VehicleRecord } from "@/lib/module-api";

type Props = { bins: BinRecord[]; vehicles: VehicleRecord[]; centres: CentreRecord[]; routes: RouteRecord[] };

function labelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(7,17,14,.9)";
  context.strokeStyle = "rgba(166,198,177,.3)";
  context.lineWidth = 3;
  context.beginPath();
  context.roundRect(4, 4, 504, 88, 18);
  context.fill();
  context.stroke();
  context.fillStyle = color;
  context.font = "600 34px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text.slice(0, 34), 256, 48);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(3.9, .74, 1);
  return sprite;
}

export default function DigitalTwinScene({ bins, vehicles, centres, routes }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#08120f");
    scene.fog = new THREE.Fog("#08120f", 32, 88);
    const camera = new THREE.PerspectiveCamera(42, 1, .1, 150);
    camera.position.set(22, 21, 27);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);
    controls.maxPolarAngle = Math.PI * .48;
    controls.minDistance = 9;
    controls.maxDistance = 60;

    scene.add(new THREE.HemisphereLight("#d3f2de", "#16221b", 2.1));
    const keyLight = new THREE.DirectionalLight("#d9ffe8", 2.3);
    keyLight.position.set(12, 22, 9);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(72, 72), new THREE.MeshStandardMaterial({ color: "#0c1b14", roughness: .96 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.24;
    floor.receiveShadow = true;
    scene.add(floor);

    const roadMaterial = new THREE.MeshStandardMaterial({ color: "#1d3027", roughness: .96 });
    for (let index = -3; index <= 3; index += 1) {
      const roadX = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 58), roadMaterial);
      roadX.rotation.x = -Math.PI / 2;
      roadX.position.set(index * 7, -.22, 0);
      scene.add(roadX);
      const roadZ = new THREE.Mesh(new THREE.PlaneGeometry(58, 2.1), roadMaterial);
      roadZ.rotation.x = -Math.PI / 2;
      roadZ.position.set(0, -.21, index * 7);
      scene.add(roadZ);
    }
    const roadLines = new THREE.GridHelper(58, 28, "#355344", "#1a3025");
    roadLines.position.y = -.19;
    roadLines.material.transparent = true;
    roadLines.material.opacity = .34;
    scene.add(roadLines);

    const all = [...bins, ...vehicles, ...centres];
    const centerLat = all.length ? all.reduce((sum, row) => sum + row.latitude, 0) / all.length : 0;
    const centerLon = all.length ? all.reduce((sum, row) => sum + row.longitude, 0) / all.length : 0;
    const rawPoints = all.map((row) => ({
      x: (row.longitude - centerLon) * 111320 * Math.cos(centerLat * Math.PI / 180),
      z: -(row.latitude - centerLat) * 110540,
    }));
    const span = Math.max(900, ...rawPoints.flatMap((point) => [Math.abs(point.x), Math.abs(point.z)]));
    const scale = 18 / span;
    const project = (longitude: number, latitude: number) => new THREE.Vector3(
      (longitude - centerLon) * 111320 * Math.cos(centerLat * Math.PI / 180) * scale,
      0,
      -(latitude - centerLat) * 110540 * scale,
    );

    // The low-rise blocks provide visual context only; the measured assets below
    // come from the collection records and are labelled by their source.
    const blockMaterial = new THREE.MeshStandardMaterial({ color: "#173126", roughness: .9 });
    for (let x = -3; x <= 3; x += 1) for (let z = -3; z <= 3; z += 1) {
      if ((x + z) % 3 === 0 || (x === 0 && z === 0)) continue;
      const height = 1.2 + ((Math.abs(x * 13 + z * 7) % 6) * .35);
      const building = new THREE.Mesh(new THREE.BoxGeometry(2.4, height, 2.4), blockMaterial);
      building.position.set(x * 7 + 3.5, height / 2 - .18, z * 7 + 3.5);
      building.castShadow = true;
      building.receiveShadow = true;
      scene.add(building);
    }

    bins.forEach((bin) => {
      const point = project(bin.longitude, bin.latitude);
      const fill = Math.max(0, Math.min(100, Number(bin.fill_pct) || 0));
      const color = fill >= 90 ? "#f47768" : fill >= 80 ? "#f0ad63" : fill >= 60 ? "#e8cd71" : "#4ed6a0";
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.62, .72, 1.55, 16), new THREE.MeshStandardMaterial({ color: "#263b31", metalness: .25, roughness: .65 }));
      base.position.set(point.x, .62, point.z);
      base.castShadow = true;
      scene.add(base);
      const visibleFillHeight = Math.max(.08, 1.05 * fill / 100);
      const fillMesh = new THREE.Mesh(new THREE.CylinderGeometry(.48, .56, visibleFillHeight, 16), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .12, roughness: .45 }));
      fillMesh.position.set(point.x, .12 + visibleFillHeight / 2, point.z);
      fillMesh.castShadow = true;
      scene.add(fillMesh);
      const label = labelSprite(`${bin.id} · ${fill}%`, color);
      label.position.set(point.x, 2.1, point.z);
      scene.add(label);
    });

    vehicles.forEach((vehicle) => {
      const point = project(vehicle.longitude, vehicle.latitude);
      const material = new THREE.MeshStandardMaterial({ color: vehicle.available === false ? "#75867c" : "#70b2f6", metalness: .25, roughness: .5 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, .72, 2.5), material);
      body.position.set(point.x, .43, point.z);
      body.castShadow = true;
      scene.add(body);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, .58, .92), new THREE.MeshStandardMaterial({ color: "#b2d5f4", metalness: .2, roughness: .4 }));
      cabin.position.set(point.x, 1.05, point.z - .34);
      cabin.castShadow = true;
      scene.add(cabin);
      const label = labelSprite(`${vehicle.id} · ${vehicle.available === false ? "OFFLINE" : "AVAILABLE"}`, "#87bdff");
      label.position.set(point.x, 1.9, point.z);
      scene.add(label);
    });

    centres.forEach((centre) => {
      const point = project(centre.longitude, centre.latitude);
      const centerBuilding = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.4, 2.5), new THREE.MeshStandardMaterial({ color: "#9381e8", emissive: "#302459", emissiveIntensity: .12 }));
      centerBuilding.position.set(point.x, 1.05, point.z);
      centerBuilding.castShadow = true;
      scene.add(centerBuilding);
      const label = labelSprite(centre.label, "#c1b8ff");
      label.position.set(point.x, 2.8, point.z);
      scene.add(label);
    });

    routes.forEach((route) => {
      const coordinates = route.geometry?.coordinates || [];
      if (coordinates.length < 2) return;
      const points = coordinates.map(([longitude, latitude]) => {
        const point = project(longitude, latitude);
        point.y = .16;
        return point;
      });
      const curve = new THREE.CatmullRomCurve3(points);
      const line = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 6), .08, 6, false), new THREE.MeshStandardMaterial({ color: "#4ed6a0", emissive: "#17744e", emissiveIntensity: .55 }));
      scene.add(line);
    });

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let frame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          object.geometry?.dispose?.();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => {
            if (material instanceof THREE.SpriteMaterial) material.map?.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
    };
  }, [bins, vehicles, centres, routes]);

  return <canvas ref={canvasRef} className="digital-twin-canvas" aria-label="Interactive three dimensional smart city twin. Drag to orbit and use the wheel to zoom." />;
}
