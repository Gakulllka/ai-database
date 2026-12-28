// No renderer, animation library or network required.
import assert from 'node:assert/strict';
import {Escort, clearance, hall, speed} from '../assets/escort.mjs';

const sim = new Escort(), eps = 1e-7;
const xy = a => [a.x, a.z];
let closest = Infinity, farthest = 0, peak = 0;
function run(right, back, seconds, yaw = 0, rate = 60) {
  const b = sim.leader, g = sim.guard;
  for (let i = 0; i < Math.round(seconds * rate); i++) {
    const [x,z] = xy(g);
    sim.update(1 / rate, right, back, yaw);
    for (const a of [b,g]) {
      assert(Object.values(a).every(Number.isFinite));
      assert(Math.abs(a.x) <= hall.x + eps && Math.abs(a.z) <= hall.z + eps, 'outside hall');
      assert(a.mix >= 0 && a.mix <= 1 && a.walk >= 0 && a.walk < 4.4);
    }
    const distance = Math.hypot(g.x - b.x, g.z - b.z);
    closest = Math.min(closest, distance);
    farthest = Math.max(farthest, distance);
    peak = Math.max(peak, rate * Math.hypot(g.x - x, g.z - z));
    assert(distance >= clearance - eps && distance < 2.1, 'overlap or escort lost');
    assert(peak <= 1.54 + eps, 'escort jumped');
  }
}
function stopped() {
  const {leader, guard} = sim;
  run(0,0,0.4);
  for (const a of [leader,guard]) {
    assert.equal(a.mix, 0);
    assert.equal(a.v, 0);
  }
  const fixed = [xy(leader), xy(guard)];
  run(0,0,0.6,Math.PI);
  assert.deepEqual([xy(leader),xy(guard)], fixed, 'movement during idle');
}
for (const rate of [30,60,120]) {
  sim.reset();
  run(0,-1,4,0,rate);
  assert(sim.leader.z < 0 && sim.guard.z > sim.leader.z);
  assert.equal(sim.guard.mix, 1);
  stopped();
  run(0,1,4,0,rate);
  assert(sim.guard.z < sim.leader.z, 'wrong side after reversal');
  run(1,1,1,0,rate);
  assert(Math.abs(sim.leader.v - speed) < eps, 'diagonal boost');
  stopped();
}
sim.reset();
run(0,-1,3,Math.PI / 2);
assert(sim.leader.x < -2.9, 'wrong camera axis');
run(-1,0,12);
assert.equal(sim.leader.x, -hall.x);
assert.equal(sim.guard.mix, 0, 'wall does not count as a stop');
run(0,1,17);
assert.equal(sim.leader.z, hall.z);
run(1,-1,7);
stopped();

// Adversarial case from the gallery: pass an oncoming escort next to a wall.
sim.reset();
Object.assign(sim.leader,{x:4.197,z:9.242,yaw:1.89});
Object.assign(sim.guard,{x:2.823,z:8.544,yaw:1.89});
run(0,-1,6,Math.atan2(0.981292,-0.192525));
assert(sim.guard.x > sim.leader.x, 'pinned on wrong flank');
stopped();

let seed = 3;
const uniform = () => (seed = seed * 48271 % 2147483647) / 2147483647;
for (let i=0; i<128; i++) {
  run(Math.floor(3*uniform())-1, Math.floor(3*uniform())-1, 0.1+uniform()*8, uniform()*6.28);
  stopped();
}
console.log({closest, farthest, peak});
