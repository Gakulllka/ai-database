// Run from a project with Three.js. Input is a trusted, self-contained GLB.
// No renderer, texture downloads, edits to the source file or writes to disk.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const options = Object.fromEntries(
  ['mesh','hand','clip','speed','hz','floor','band','tolerance'].map(k => [k, {type:'string'}]));
options.stance = {type:'string', multiple:true};
const {values:opt, positionals} = parseArgs({options, allowPositionals:true});
if (positionals.length !== 1 || !opt.stance?.length) {
  throw Error('Usage: node check_support.mjs clip.glb --stance 0.02:0.56 [--speed 0.62] [--mesh Cane] [--hand mixamorigRightHand]');
}
const speed = Number(opt.speed ?? 0), hz = Number(opt.hz ?? 120);
const floor = Number(opt.floor ?? 0), band = Number(opt.band ?? 0.001);
const limit = Number(opt.tolerance ?? 0.002);
if (![speed,hz,floor,band,limit].every(Number.isFinite) || hz < 1 || band < 0 || limit < 0) {
  throw Error('Check speed, sample rate, floor, band and tolerance');
}
const fromProject = createRequire(resolve('package.json'));
const T = await import(pathToFileURL(fromProject.resolve('three').replace(/three\.cjs$/, 'three.module.js')));
const {GLTFLoader} = await import(pathToFileURL(fromProject.resolve('three/addons/loaders/GLTFLoader.js')));

async function geometryOnly(file) {
  const b = await readFile(file);
  if (b.toString('ascii',0,4) !== 'glTF' || b.readUInt32LE(4) !== 2 ||
      b.readUInt32LE(8) !== b.length || b.toString('ascii',16,20) !== 'JSON') throw Error('Expected GLB 2');
  const end = 20 + b.readUInt32LE(12);
  const doc = JSON.parse(b.subarray(20,end));
  if (doc.buffers?.length !== 1 || doc.buffers[0].uri || doc.extensionsRequired?.length) {
    throw Error('Use an uncompressed GLB with one embedded buffer and no required extensions');
  }
  for (const key of ['images','textures','materials','samplers']) delete doc[key];
  for (const mesh of doc.meshes) for (const part of mesh.primitives) delete part.material;
  const json = Buffer.from(JSON.stringify(doc));
  const pad = Buffer.alloc((4-json.length%4)%4,32);
  const bytes = Buffer.concat([b.subarray(0,20),json,pad,b.subarray(end)]);
  bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(json.length+pad.length,12);
  return new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
}

const {scene,animations} = await geometryOnly(positionals[0]);
const clip = opt.clip ? animations.find(a=>a.name===opt.clip) : animations[0];
if (!clip) throw Error('Animation not found');
const mixer = new T.AnimationMixer(scene);
const action = mixer.clipAction(clip).setLoop(T.LoopOnce,1);
action.clampWhenFinished = true;
action.play();
const cane = scene.getObjectByName(opt.mesh ?? 'Cane');
const hand = scene.getObjectByName(opt.hand ?? 'mixamorigRightHand');
if (!cane?.isMesh || !hand?.isBone) throw Error('Specify the Three.js mesh and hand bone names');
if (hand.getWorldScale(new T.Vector3()).distanceTo(new T.Vector3(1,1,1)) > .0001) {
  throw Error('Apply scale to the rig before measuring distances in metres');
}
// Use one representative of each split position at the bottom and top of the shaft.
const attr = cane.geometry.attributes.position;
const unique = new Map();
for (let i=0; i<attr.count; i++) {
  const p = new T.Vector3().fromBufferAttribute(attr,i);
  unique.set(p.toArray().join(','), {i,y:p.y});
}
const list = Array.from(unique.values()).sort((a,b)=>a.y-b.y);
const bottom = list.filter(p=>p.y<=list[0].y+band);
const top = list.filter(p=>p.y>=list.at(-1).y-band);
if (top.length+bottom.length>list.length) throw Error('Top and bottom bands overlap');
function measure(points) {
  const center = new T.Vector3(), p = new T.Vector3();
  let low = Infinity;
  for (const {i} of points) {
    cane.getVertexPosition(i,p).applyMatrix4(cane.matrixWorld);
    center.add(p);
    low = Math.min(low,p.y);
  }
  return {center:center.divideScalar(points.length), low};
}
function sample(t) {
  // LoopOnce with clampWhenFinished pauses after the closing key.
  // Resume before seeking back to a contact window, or every pose will look stationary.
  action.paused = false;
  mixer.setTime(t);
  scene.updateMatrixWorld(true);
  const {center,low} = measure(bottom);
  center.z += speed*t;
  const grip = hand.worldToLocal(measure(top).center);
  if (![...center.toArray(),...grip.toArray(),low].every(Number.isFinite)) throw Error('Invalid pose');
  return {x:center.x,z:center.z,clearance:low-floor,grip};
}
const ref = sample(0).grip;
let gripError = 0, penetration = 0, lift = 0;
const count = Math.ceil(clip.duration*hz);
for (let i=0; i<=count; i++) {
  const s = sample(clip.duration*i/count);
  gripError = Math.max(gripError,s.grip.distanceTo(ref));
  penetration = Math.max(penetration,-s.clearance);
  lift = Math.max(lift,s.clearance);
}
const stance = opt.stance.map(range=>{
  const parts=range.split(':'), [start,end]=parts.map(Number);
  if (parts.length!==2 || parts.some(p=>!p.trim()) ||
      !(start>=0 && end>start && end<=clip.duration+1e-6)) throw Error('Invalid stance window '+range);
  const a = sample(start), n = Math.max(2,Math.ceil((end-start)*hz));
  let drift = 0, heightError = 0;
  for (let i=0; i<=n; i++) {
    const s = sample(start+(end-start)*i/n);
    drift = Math.max(drift,Math.hypot(s.x-a.x,s.z-a.z));
    heightError = Math.max(heightError,Math.abs(s.clearance));
  }
  return {range,drift,heightError};
});
const ok = Math.max(gripError,penetration,...stance.flatMap(s=>[s.drift,s.heightError])) <= limit;
console.log(JSON.stringify({clip:clip.name,units:'metres',speed,hz,limit,tip:bottom.length,
  handle:top.length,gripError,penetration,lift,stance,ok},null,2));
if (!ok) process.exitCode = 1;
