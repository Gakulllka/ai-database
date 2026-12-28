// Leader + escort in an empty rectangular hall. Metres, seconds, +Y up, local +Z forward.
// The constants describe one pair. Refit the clearance, margins and gait to other actors.
const {sin, cos, hypot, atan2, abs, min, max, PI} = Math;
const clamp = (v, limit) => max(-limit, min(limit, v));
const angle = a => atan2(sin(a), cos(a));
export const hall = Object.freeze({x: 6.74, z: 10.74});
export const spacing = 1.55, clearance = 1.175, speed = 0.86;
const clipSpeed = 0.62, period = 4.4;

function actor(x, z, yaw) {
  return {x, z, yaw, mix: 0, walk: 0, v: 0};
}

function animate(a, dx, dz, dt, turnRate, facing = null) {
  a.v = hypot(dx, dz) / dt;
  let turn = 0;
  if (a.v > 0.015) {
    let bearing = atan2(dx, dz);
    if (facing !== null && a.v < 0.44) {
      bearing += angle(facing - bearing) * min(1, (0.44 - a.v) / 0.34);
    }
    turn = clamp(angle(bearing - a.yaw), dt * turnRate);
    a.yaw = angle(a.yaw + turn);
  }
  const moving = a.v > 0.025;
  const weight = moving ? min(1, Math.sqrt((a.v + 0.064 * abs(turn) / dt) / 0.55)) : 0;
  const blend = weight * weight * (3 - 2 * weight);
  // Distance advances a full stride. At low weight the blended stride is shorter.
  const cadence = moving ? min(2.24, 1 / max(0.01, blend)) : 1;
  const travel = moving ? a.v * dt * cadence : 0;
  if (!a.mix && moving) a.walk = 0;
  const coast = moving ? 0 : a.mix * dt * 0.61;
  a.walk = (a.walk + (travel + 0.042 * abs(turn)) / clipSpeed + coast) % period;
  a.mix += clamp(weight - a.mix, dt * (moving ? 6.1 : 5.05));
}

// Project onto the nearest legal part of the safety circle, including wall tangents.
function separate(b, x, z, target) {
  if (hypot(x - b.x, z - b.z) >= clearance) return {x, z};
  let best = Infinity;
  const original = atan2(x - b.x, z - b.z);
  function tryAngle(yaw) {
    const u = b.x + clearance * sin(yaw), v = b.z + clearance * cos(yaw);
    if (abs(u) > hall.x + 1e-9 || abs(v) > hall.z + 1e-9) return;
    const cost = abs(angle(yaw - original)) + 0.004 * abs(angle(yaw - target));
    if (cost < best) { best = cost; x = u; z = v; }
  }
  tryAngle(original);
  for (const sign of [-1, 1]) {
    const u = (sign * hall.x - b.x) / clearance;
    const v = (sign * hall.z - b.z) / clearance;
    if (abs(u) <= 1) { tryAngle(Math.asin(u)); tryAngle(PI - Math.asin(u)); }
    if (abs(v) <= 1) { tryAngle(Math.acos(v)); tryAngle(-Math.acos(v)); }
  }
  return {x, z};
}

export class Escort {
  constructor() { this.reset(); }

  reset() {
    this.leader = actor(-0.535, 3.34, 0.073);
    this.guard = actor(0.65, 2.68, -0.066);
    this.side = 1;
    this.lastTurn = this.pace = this.dx = this.dz = 0;
  }

  // right = D - A, back = S - W. Camera yaw is measured from +Z towards +X.
  update(dt, right, back, camera = 0) {
    if (![dt, right, back, camera].every(Number.isFinite)) throw Error('Expected finite input');
    if (dt <= 0) return;
    const x = right * cos(camera) + back * sin(camera);
    const z = back * cos(camera) - right * sin(camera);
    const elapsed = min(dt, 0.12), n = Math.ceil(elapsed * 120);
    for (let i = 0; i < n; i++) this.step(elapsed / n, x, z, camera);
  }

  step(dt, x, z, camera) {
    const n = hypot(x, z);
    if (n > 1e-4) { this.dx = x / n; this.dz = z / n; }
    this.pace += clamp(speed * min(1, n) - this.pace, dt * (n ? 6.45 : 9.6));
    const b = this.leader, g = this.guard;
    const dx = clamp(b.x + this.dx * dt * this.pace, hall.x) - b.x;
    const dz = clamp(b.z + this.dz * dt * this.pace, hall.z) - b.z;
    b.x += dx;
    b.z += dz;
    animate(b, dx, dz, dt, 11.8);
    if (b.v < 0.001) {
      animate(g, 0, 0, dt, 9.3);
      return;
    }

    const heading = atan2(dx, dz), fx = sin(heading), fz = cos(heading);
    const rx = g.x - b.x, rz = g.z - b.z, current = atan2(rx, rz);
    const front = rx * fx + rz * fz, lateral = rx * fz - rz * fx;
    // Predict the crossing point before trying to pass between the leader and a wall.
    const lane = s => max(0, abs(b.x + fx * (0.35 + front) + fz * s * 1.29) - hall.x)
                    + max(0, abs(b.z + fz * (0.35 + front) - fx * s * 1.29) - hall.z);
    const redirect = front > 0 && abs(lane(1) - lane(-1)) > 0.04 ? (lane(1) < lane(-1) ? 1 : -1) : 0;
    let best = Infinity, target = 0;
    for (let k = -15; k <= 16; k++) {
      const arc = k * PI / 16, yaw = heading + PI - arc;
      const tx = b.x + spacing * sin(yaw), tz = b.z + spacing * cos(yaw);
      const wall = max(0, abs(tx) - hall.x + 0.38) + max(0, abs(tz) - hall.z + 0.38);
      const overlap = max(0, 0.64 - abs(sin(yaw - camera)));
      const cost = overlap * 1.35 + abs(abs(arc) - 0.79) + 0.36 * abs(angle(yaw - current))
        + 0.9 * max(0, -cos(arc)) + (redirect && k * redirect <= 0 ? 4.6 : 0)
        + (k * this.side < 0 ? 0.22 : 0) + 5.8 * wall;
      if (cost < best) { best = cost; target = yaw; }
    }
    if (abs(sin(target - heading)) > 0.25) this.side = Math.sign(sin(target - heading));
    let delta = angle(target - current);
    if (abs(delta) > 3.125) delta = Math.sign(this.lastTurn || this.side) * abs(delta);
    this.lastTurn = delta;
    const next = current + clamp(delta, 1.04);
    let vx = dx / dt + 2.25 * (spacing * sin(next) - rx);
    let vz = dz / dt + 2.25 * (spacing * cos(next) - rz);

    // Yield sideways on reversal instead of charging at the leader to change sides.
    const along = vx * fx + vz * fz;
    if (along < b.v * 0.28) {
      let free = redirect || this.side;
      if (!redirect && abs(lateral) > 0.42 && lateral * free < 0) {
        const alt = Math.sign(lateral);
        if (abs(b.x + fz * 1.275 * alt) < hall.x && abs(b.z - fx * 1.275 * alt) < hall.z) free = alt;
      }
      const room = 1.235 + 0.034 * clamp(front, 1);
      const shift = clamp((room * free - lateral) * 2.65, 1.34);
      const go = b.v * 0.16, mix = min(1, (b.v * 0.28 - along) / 0.49);
      vx += (fx * go + fz * shift - vx) * mix;
      vz += (fz * go - fx * shift - vz) * mix;
    }
    const scale = min(1, (b.v + 0.57) / max(0.001, hypot(vx, vz)));
    const dest = separate(b, clamp(g.x + dt * scale * vx, hall.x),
      clamp(g.z + dt * scale * vz, hall.z), target);
    const cap = 1.54 * dt, distance = hypot(dest.x - g.x, dest.z - g.z);
    if (distance > cap) {
      dest.x = g.x + (dest.x - g.x) * cap / distance;
      dest.z = g.z + (dest.z - g.z) * cap / distance;
      const d = hypot(dest.x - b.x, dest.z - b.z);
      if (d < clearance) {
        b.x = clamp(dest.x + (b.x - dest.x) * clearance / d, hall.x);
        b.z = clamp(dest.z + (b.z - dest.z) * clearance / d, hall.z);
      }
    }
    animate(g, dest.x - g.x, dest.z - g.z, dt, 9.3, heading);
    g.x = dest.x;
    g.z = dest.z;
  }
}
