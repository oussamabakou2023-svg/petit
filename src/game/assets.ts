import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import knight from '../assets/models/Knight.glb?url&inline';
import barbarian from '../assets/models/Barbarian.glb?url&inline';
import mage from '../assets/models/Mage.glb?url&inline';
import rogue from '../assets/models/Rogue_Hooded.glb?url&inline';
import skMinion from '../assets/models/Skeleton_Minion.glb?url&inline';
import skWarrior from '../assets/models/Skeleton_Warrior.glb?url&inline';
import skRogue from '../assets/models/Skeleton_Rogue.glb?url&inline';
import skMage from '../assets/models/Skeleton_Mage.glb?url&inline';
import dungeon from '../assets/models/dungeon.glb?url&inline';
import weapons from '../assets/models/weapons.glb?url&inline';

const URLS = {
  knight, barbarian, mage, rogue, skMinion, skWarrior, skRogue, skMage, dungeon, weapons,
};
export type ModelKey = keyof typeof URLS;
export type Models = Record<ModelKey, GLTF>;

export function dataToBuffer(url: string): ArrayBuffer {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export async function loadModels(onProgress: (p: number) => void): Promise<Models> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const keys = Object.keys(URLS) as ModelKey[];
  const result = {} as Models;
  let done = 0;
  for (const k of keys) {
    const gltf = await loader.parseAsync(dataToBuffer(URLS[k]), '');
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    result[k] = gltf;
    onProgress(++done / keys.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return result;
}
