"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  animatePetRig,
  createPetRig,
  type PetAnimationInput,
  type PetRig,
} from "@/lib/pet/pet-3d-models";
import type { PetEmotion, PetSpecies } from "@/lib/pet/pet-engine";

export type Pet3DViewportProps = {
  species: PetSpecies;
  emotion: PetEmotion;
  mode: "studio" | "roaming";
  /** Target yaw in radians when roaming (0 = facing viewer/+Z) */
  targetYaw?: number;
  isWalking?: boolean;
  walkSpeed?: number;
  isDragging?: boolean;
  dragVelocityX?: number;
  interaction?: "none" | "pet" | "feed" | "play" | "tease" | "dizzy";
  headLookX?: number;
  headLookY?: number;
  autoRotate?: boolean;
  className?: string;
};

function createTurntableDisc(): THREE.Group {
  const group = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x222530,
    roughness: 0.45,
    metalness: 0.35,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4052,
    roughness: 0.35,
    metalness: 0.45,
  });

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.0, 0.1, 48),
    baseMat,
  );
  disc.position.y = -0.055;
  disc.receiveShadow = true;
  group.add(disc);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.015, 10, 48),
    rimMat,
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.0;
  group.add(ring);

  // Subtle tick marks like the character turnaround base in the uploaded images
  const tickGeo = new THREE.BoxGeometry(0.012, 0.006, 0.06);
  const tickMat = new THREE.MeshBasicMaterial({ color: 0x62697f });
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const tick = new THREE.Mesh(tickGeo, tickMat);
    tick.position.set(Math.sin(angle) * 0.82, 0.0, Math.cos(angle) * 0.82);
    tick.rotation.y = angle;
    group.add(tick);
  }

  return group;
}

export function Pet3DViewport({
  species,
  emotion,
  mode,
  targetYaw = 0,
  isWalking = false,
  walkSpeed = 0,
  isDragging = false,
  dragVelocityX = 0,
  interaction = "none",
  headLookX = 0,
  headLookY = 0,
  autoRotate = false,
  className = "",
}: Pet3DViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Live animation state kept in ref to avoid tearing down WebGL on every prop tick
  const liveRef = useRef({
    emotion,
    targetYaw,
    isWalking,
    walkSpeed,
    isDragging,
    dragVelocityX,
    interaction,
    headLookX,
    headLookY,
    autoRotate,
    interactionStartedAt: 0,
    prevInteraction: "none" as Pet3DViewportProps["interaction"],
  });

  liveRef.current.emotion = emotion;
  liveRef.current.targetYaw = targetYaw;
  liveRef.current.isWalking = isWalking;
  liveRef.current.walkSpeed = walkSpeed;
  liveRef.current.isDragging = isDragging;
  liveRef.current.dragVelocityX = dragVelocityX;
  liveRef.current.headLookX = headLookX;
  liveRef.current.headLookY = headLookY;
  liveRef.current.autoRotate = autoRotate;

  if (interaction !== liveRef.current.prevInteraction) {
    liveRef.current.prevInteraction = interaction;
    liveRef.current.interaction = interaction;
    liveRef.current.interactionStartedAt = performance.now();
  }

  // Studio orbit rotation state
  const orbitRef = useRef({
    yaw: 0.28,
    pitch: 0.14,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = mode === "studio";
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(100, container.clientWidth);
    const height = Math.max(100, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      mode === "studio" ? 34 : 36,
      width / height,
      0.1,
      50,
    );
    camera.position.set(0, mode === "studio" ? 1.15 : 1.05, mode === "studio" ? 3.55 : 3.25);
    camera.lookAt(0, 0.56, 0);

    // Warm sanctuary 3-point lighting
    const hemi = new THREE.HemisphereLight(0xfff4e8, 0x26293d, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.0);
    keyLight.position.set(2.8, 4.2, 3.2);
    if (mode === "studio") {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcbd8ff, 0.8);
    fillLight.position.set(-3.0, 2.2, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfde68a, 0.7);
    rimLight.position.set(0, 2.4, -3.5);
    scene.add(rimLight);

    let turntable: THREE.Group | null = null;
    if (mode === "studio") {
      turntable = createTurntableDisc();
      scene.add(turntable);
    }

    const rig: PetRig = createPetRig(species);
    scene.add(rig.root);

    let currentYaw = mode === "studio" ? orbitRef.current.yaw : liveRef.current.targetYaw;
    let currentPitch = mode === "studio" ? orbitRef.current.pitch : 0;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(80, Math.round(entry.contentRect.width));
        const h = Math.max(80, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let prevTime = performance.now();
    const startTime = prevTime;

    const renderLoop = (now: number) => {
      rafId = requestAnimationFrame(renderLoop);
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      const elapsed = (now - startTime) / 1000;
      const live = liveRef.current;

      const interactionElapsed = (now - live.interactionStartedAt) / 1000;
      const interactionDuration = 1.6;
      const interactionTime = Math.min(1, interactionElapsed / interactionDuration);

      const animInput: PetAnimationInput = {
        emotion: live.emotion,
        isWalking: live.isWalking,
        walkSpeed: live.walkSpeed,
        time: elapsed,
        isDragging: live.isDragging,
        dragVelocityX: live.dragVelocityX,
        interaction: interactionTime < 1 ? live.interaction : "none",
        interactionTime,
        headLookX: live.headLookX,
        headLookY: live.headLookY,
      };

      animatePetRig(rig, animInput, dt);

      if (mode === "studio") {
        if (live.autoRotate && !orbitRef.current.dragging && animInput.interaction !== "play") {
          orbitRef.current.yaw += dt * 0.42;
        }
        currentYaw = THREE.MathUtils.lerp(currentYaw, orbitRef.current.yaw, Math.min(1, dt * 12));
        currentPitch = THREE.MathUtils.lerp(currentPitch, orbitRef.current.pitch, Math.min(1, dt * 12));
        if (animInput.interaction !== "play") {
          rig.root.rotation.y = currentYaw;
        }
        if (turntable) {
          turntable.rotation.y = currentYaw;
        }
        camera.position.y = 1.05 + currentPitch * 1.15;
        camera.lookAt(0, 0.56, 0);
      } else {
        // Shortest angular path lerp for roaming direction
        let diff = live.targetYaw - currentYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        currentYaw += diff * Math.min(1, dt * 9);
        if (animInput.interaction !== "play") {
          rig.root.rotation.y = currentYaw;
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      rig.dispose();
      if (turntable) {
        turntable.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) m.dispose();
          }
        });
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [species, mode]);

  if (webglFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-2xl bg-white/[0.03] border border-white/[0.08] text-center p-4 ${className}`}
      >
        <span className="text-3xl">
          {species === "panda"
            ? "🐼"
            : species === "kitten"
              ? "🐱"
              : species === "penguin"
                ? "🐧"
                : "🐶"}
        </span>
        <span className="text-[11px] text-zinc-400 mt-1 capitalize">{emotion}</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative select-none ${mode === "studio" ? "cursor-grab active:cursor-grabbing touch-none" : ""} ${className}`}
      onPointerDown={(e) => {
        if (mode !== "studio") return;
        orbitRef.current.dragging = true;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (mode !== "studio" || !orbitRef.current.dragging) return;
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        orbitRef.current.yaw += dx * 0.012;
        orbitRef.current.pitch = THREE.MathUtils.clamp(
          orbitRef.current.pitch + dy * 0.008,
          -0.35,
          0.65,
        );
      }}
      onPointerUp={(e) => {
        if (mode !== "studio") return;
        orbitRef.current.dragging = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }}
      onPointerCancel={() => {
        orbitRef.current.dragging = false;
      }}
    />
  );
}
