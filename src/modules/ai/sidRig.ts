import * as THREE from 'three'

/**
 * Procedural rig for the Sid assistant model.
 *
 * The GLB ships as a single static mesh (no skeleton, no morph targets), so we derive
 * per-vertex joint weights from the geometry once at load time and bend the mesh in the
 * vertex shader. Joints rotate around fixed pivots in the mesh's local space; each vertex
 * receives the joint's rotation scaled by its weight, which gives smooth bends without
 * the collapse of linear blending.
 */

export type AvatarMode = 'greet' | 'idle' | 'think' | 'talk'

// Joint indices
const SHOULDER_L = 0
const ELBOW_L = 1
const SHOULDER_R = 2
const ELBOW_R = 3
const HEAD = 4
const JAW = 5
const JOINT_COUNT = 6

// Pivots in mesh-local units (model is ~111 units tall, Y up, facing +Z).
const PIVOTS: [number, number, number][] = [
  [-12, 63, 2], // left shoulder
  [-23, 45, 9], // left elbow
  [10, 63, 2], // right shoulder
  [25, 45, 8], // right elbow
  [-1.5, 78, 9], // neck
  [3, 97, 15], // jaw hinge
]

// Below this height the arms are topologically separate from the torso.
const ARM_CUT_Y = 58

// Eyeballs: centre and radius in mesh-local units (left = -X side).
const EYES: [number, number, number, number][] = [
  [-8.2, 106.4, 20.5, 3.4],
  [15.8, 103.55, 19, 2.7],
]

interface VertexSource {
  count: number
  getX(i: number): number
  getY(i: number): number
  getZ(i: number): number
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Largest jaw opening in radians; the mouth cavity tint is normalised against it.
const JAW_MAX = 0.8

/** Computes limb weights (armL, foreL, armR, foreR) and face weights (head, jaw, mouth gap). */
export function computeRigWeights(
  pos: VertexSource,
  index: ArrayLike<number> | null,
  isTooth: (i: number) => boolean = () => false,
  isSkin: (i: number) => boolean = () => false,
) {
  const n = pos.count

  // Weld duplicated seam vertices so connectivity follows the visible surface.
  const weld = new Int32Array(n)
  const keys = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 200)},${Math.round(pos.getY(i) * 200)},${Math.round(pos.getZ(i) * 200)}`
    let id = keys.get(k)
    if (id === undefined) {
      id = keys.size
      keys.set(k, id)
    }
    weld[i] = id
  }

  // Union-find over edges whose endpoints both sit below the shoulder cut.
  const parent = new Int32Array(keys.size)
  for (let i = 0; i < parent.length; i++) parent[i] = i
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  const low = (i: number) => pos.getY(i) < ARM_CUT_Y
  const join = (a: number, b: number) => {
    if (!low(a) || !low(b)) return
    const ra = find(weld[a])
    const rb = find(weld[b])
    if (ra !== rb) parent[rb] = ra
  }
  const triCount = index ? index.length / 3 : n / 3
  for (let t = 0; t < triCount; t++) {
    const a = index ? index[t * 3] : t * 3
    const b = index ? index[t * 3 + 1] : t * 3 + 1
    const c = index ? index[t * 3 + 2] : t * 3 + 2
    join(a, b)
    join(b, c)
    join(c, a)
  }

  // Seed each arm from its outermost hand vertex.
  const seed = (side: number) => {
    let best = -1
    let score = -Infinity
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i)
      if (y < 26 || y > 42) continue
      const s = pos.getX(i) * side
      if (s > score) {
        score = s
        best = i
      }
    }
    return best < 0 ? -1 : find(weld[best])
  }
  let rootL = seed(-1)
  let rootR = seed(1)
  if (rootL === rootR) {
    // Unexpected topology: fall back to a purely geometric split.
    rootL = -2
    rootR = -3
  }

  const limbs = new Float32Array(n * 4)
  const face = new Float32Array(n * 3)
  const eyes = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const root = y < ARM_CUT_Y ? find(weld[i]) : -1
    const inL = root === rootL || (rootL === -2 && y < ARM_CUT_Y && x < -15)
    const inR = root === rootR || (rootR === -3 && y < ARM_CUT_Y && x > 13)
    const arm = smooth(ARM_CUT_Y, ARM_CUT_Y - 8, y)
    const fore = smooth(49, 41, y)
    if (inL) {
      limbs[i * 4] = arm
      limbs[i * 4 + 1] = fore
    } else if (inR) {
      limbs[i * 4 + 2] = arm
      limbs[i * 4 + 3] = fore
    }

    face[i * 3] = smooth(76, 84, y)
    if (!isTooth(i)) {
      const lateral = Math.abs(x - 3)
      // Lower jaw: everything under the upper lip line, fading out toward the throat.
      const jaw = smooth(97, 95.4, y) * smooth(84, 89, y) * smooth(14, 20, z) * (1 - smooth(9, 13, lateral))
      face[i * 3 + 1] = jaw
      // Lip seam: the band that stretches open between the lips; tinted as the mouth cavity.
      const seam = 4 * jaw * (1 - jaw)
      // Skin hugging the teeth also stretches open, so it joins the cavity.
      const underTeeth = (1 - smooth(4.5, 6.5, lateral)) * smooth(91.5, 93, y) * smooth(21, 24, z) * jaw
      face[i * 3 + 2] =
        Math.max(Math.min(1, seam * 1.4) * (1 - smooth(6, 10, lateral)) * smooth(18, 23, z), underTeeth)
    }

    // Eyeball vertices (white, iris, pupil) inside each eye sphere; skin around them stays put.
    if (y > 99 && !isSkin(i)) {
      for (let e = 0; e < 2; e++) {
        const [cx, cy, cz, r] = EYES[e]
        const d = Math.hypot(x - cx, y - cy, z - cz)
        eyes[i * 2 + e] = 1 - smooth(r * 1.0, r * 1.15, d)
      }
    }
  }
  return { limbs, face, eyes }
}

const q = (x: number, y: number, z: number, angle: number) =>
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z).normalize(), angle)
const _euler = new THREE.Euler()
const setEuler = (out: THREE.Quaternion, x: number, y: number, z: number) => out.setFromEuler(_euler.set(x, y, z))

// Key poses (solved offline against the mesh proportions).
const WAVE_SHOULDER_R = q(-0.843, 0.07, 0.533, 1.43)
const WAVE_ELBOW_R = q(0.255, -0.655, 0.712, 2.04)
const THINK_SHOULDER_L = q(-0.913, 0.352, 0.205, 1.66)
const THINK_ELBOW_L = q(-0.487, 0.624, -0.611, 1.51)

type E3 = [number, number, number]
// Conversational gestures: [shoulderL, elbowL, shoulderR, elbowR] as Euler XYZ.
const GESTURES: E3[][] = [
  // Open palms, both forearms forward
  [[-0.45, 0, -0.15], [-0.95, 0, 0.15], [-0.45, 0, 0.15], [-0.95, 0, -0.15]],
  // Right-hand emphasis
  [[-0.15, 0, -0.05], [-0.35, 0, 0], [-0.75, 0.1, 0.35], [-1.35, 0, -0.25]],
  // Left-hand emphasis
  [[-0.75, -0.1, -0.35], [-1.35, 0, 0.25], [-0.15, 0, 0.05], [-0.35, 0, 0]],
  // Wide "explaining" arms
  [[-0.35, 0, -0.55], [-0.75, 0, 0.35], [-0.35, 0, 0.55], [-0.75, 0, -0.35]],
  // Forearms up, elbows tucked
  [[-0.25, 0, -0.25], [-1.5, 0, 0.2], [-0.25, 0, 0.25], [-1.5, 0, -0.2]],
]

const _dq = new THREE.Quaternion()
const _inv = new THREE.Quaternion()
const _e = new THREE.Vector3()

/** Under-damped rotational spring: gives overshoot and follow-through like hand-keyed animation. */
class QuatSpring {
  q = new THREE.Quaternion()
  v = new THREE.Vector3()
  k: number
  c: number
  constructor(k: number, c: number) {
    this.k = k
    this.c = c
  }
  step(target: THREE.Quaternion, dt: number) {
    _dq.copy(target).multiply(_inv.copy(this.q).invert())
    if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w)
    const s = Math.sqrt(Math.max(0, 1 - _dq.w * _dq.w))
    const angle = 2 * Math.acos(Math.min(1, _dq.w))
    if (s > 1e-6) _e.set((_dq.x / s) * angle, (_dq.y / s) * angle, (_dq.z / s) * angle)
    else _e.set(0, 0, 0)
    this.v.addScaledVector(_e, this.k * dt).addScaledVector(this.v, -this.c * dt)
    const w = this.v.length()
    if (w > 1e-8) {
      _dq.setFromAxisAngle(_e.copy(this.v).divideScalar(w), w * dt)
      this.q.premultiply(_dq).normalize()
    }
  }
  writeAxisAngle(out: THREE.Vector4) {
    const c = this.q
    const sign = c.w < 0 ? -1 : 1
    const w = c.w * sign
    const s = Math.sqrt(Math.max(0, 1 - w * w))
    if (s < 1e-5) out.set(1, 0, 0, 0)
    else out.set((c.x * sign) / s, (c.y * sign) / s, (c.z * sign) / s, 2 * Math.acos(Math.min(1, w)))
  }
}

class Spring {
  x: number
  v = 0
  k: number
  c: number
  constructor(k: number, c: number, initial = 0) {
    this.k = k
    this.c = c
    this.x = initial
  }
  step(target: number, dt: number) {
    this.v += (this.k * (target - this.x) - this.c * this.v) * dt
    this.x += this.v * dt
  }
}

const spring = (k: number, zeta: number) => [k, 2 * zeta * Math.sqrt(k)] as const

export class SidRig {
  private uAxisAngle = Array.from({ length: JOINT_COUNT }, () => new THREE.Vector4(1, 0, 0, 0))
  private uPivot = PIVOTS.map((p) => new THREE.Vector3(...p))
  private uMouth = { value: 0 }
  private uEyeC = EYES.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  private uEyeAA = { value: new THREE.Vector4(1, 0, 0, 0) }
  private uBlink = { value: 0 }
  private uEyeScale = { value: 1 }

  private joints = Array.from({ length: JOINT_COUNT }, (_, i) =>
    i === HEAD ? new QuatSpring(...spring(70, 0.55)) : new QuatSpring(...spring(110, 0.48)),
  )
  private eyeSpring = new QuatSpring(...spring(420, 0.85))
  private targets = Array.from({ length: JOINT_COUNT }, () => new THREE.Quaternion())
  private eyeTarget = new THREE.Quaternion()
  private jaw = 0

  private bodySy = new Spring(...spring(260, 0.32), 1)
  private bodyLean = new Spring(...spring(40, 0.7))
  private bodyRoll = new Spring(...spring(40, 0.6))
  private bodyYaw = new Spring(...spring(25, 0.8))
  private eyeScale = new Spring(...spring(200, 0.4), 1)

  private pointer = { x: 0, y: 0 }
  private look = { x: 0, y: 0 }
  private saccade = { x: 0, y: 0, next: 0 }
  private blinkStart = -10
  private nextBlink = 1.5
  private gesture = 0
  private nextBeat = 0
  private pokePending = false
  private pokeStart = -10
  private lastMode: AvatarMode = 'idle'

  /** Adds rig attributes to the mesh and patches its material. */
  attach(mesh: THREE.Mesh) {
    const geo = mesh.geometry
    const pos = geo.getAttribute('position')
    const color = geo.getAttribute('color')
    const isTooth = color
      ? // Skin is brown (blue channel near 0); teeth and their blended edges are light.
        (i: number) => Math.min(color.getX(i), color.getY(i), color.getZ(i)) > 0.18
      : undefined
    const isSkin = color
      ? (i: number) => color.getZ(i) < 0.1 && color.getX(i) > 0.1 && color.getY(i) < color.getX(i) * 1.4
      : undefined
    const { limbs, face, eyes } = computeRigWeights(pos, geo.index ? geo.index.array : null, isTooth, isSkin)
    geo.setAttribute('rigLimbs', new THREE.BufferAttribute(limbs, 4))
    geo.setAttribute('rigFace', new THREE.BufferAttribute(face, 3))
    geo.setAttribute('rigEye', new THREE.BufferAttribute(eyes, 2))
    mesh.frustumCulled = false

    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of materials) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uRigAxisAngle = { value: this.uAxisAngle }
        shader.uniforms.uRigPivot = { value: this.uPivot }
        shader.uniforms.uRigMouth = this.uMouth
        shader.uniforms.uRigEyeC = { value: this.uEyeC }
        shader.uniforms.uRigEyeAA = this.uEyeAA
        shader.uniforms.uRigBlink = this.uBlink
        shader.uniforms.uRigEyeScale = this.uEyeScale
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
uniform vec4 uRigAxisAngle[${JOINT_COUNT}];
uniform vec3 uRigPivot[${JOINT_COUNT}];
uniform vec3 uRigEyeC[2];
uniform vec4 uRigEyeAA;
uniform float uRigBlink;
uniform float uRigEyeScale;
uniform float uRigMouth;
attribute vec4 rigLimbs;
attribute vec3 rigFace;
attribute vec2 rigEye;
varying float vRigMouth;
varying float vRigLid;
vec3 rigRot(vec3 v, vec4 aa, float w) {
  float a = aa.w * w;
  float c = cos(a), s = sin(a);
  return v * c + cross(aa.xyz, v) * s + aa.xyz * dot(aa.xyz, v) * (1.0 - c);
}
void rigApply(int j, float w, inout vec3 p, inout vec3 n) {
  if (w <= 0.0) return;
  p = rigRot(p - uRigPivot[j], uRigAxisAngle[j], w) + uRigPivot[j];
  n = rigRot(n, uRigAxisAngle[j], w);
}
void rigEyes(inout vec3 p, inout vec3 n) {
  float ew = max(rigEye.x, rigEye.y);
  vRigLid = 0.0;
  if (ew <= 0.0) return;
  vec3 c = rigEye.x >= rigEye.y ? uRigEyeC[0] : uRigEyeC[1];
  // Eyeballs roll to look around, and squash shut to blink.
  vec3 d = rigRot(p - c, uRigEyeAA, 1.0);
  vec3 sc = vec3(uRigEyeScale, uRigEyeScale * (1.0 - 0.9 * uRigBlink), uRigEyeScale);
  p = mix(p, c + d * sc, ew);
  n = normalize(mix(n, rigRot(n, uRigEyeAA, 1.0), ew));
  vRigLid = ew * smoothstep(0.35, 0.9, uRigBlink);
}
void rigPose(inout vec3 p, inout vec3 n) {
  rigEyes(p, n);
  rigApply(${ELBOW_L}, rigLimbs.y, p, n);
  rigApply(${SHOULDER_L}, rigLimbs.x, p, n);
  rigApply(${ELBOW_R}, rigLimbs.w, p, n);
  rigApply(${SHOULDER_R}, rigLimbs.z, p, n);
  rigApply(${JAW}, rigFace.y, p, n);
  rigApply(${HEAD}, rigFace.x, p, n);
}`,
          )
          .replace(
            '#include <beginnormal_vertex>',
            `vec3 objectNormal = vec3( normal );
vec3 rigP = vec3( position );
rigPose(rigP, objectNormal);
vRigMouth = clamp(rigFace.z * uRigMouth * 1.8, 0.0, 1.0);
#ifdef USE_TANGENT
  vec3 objectTangent = vec3( tangent.xyz );
#endif`,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = rigP;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vRigMouth;\nvarying float vRigLid;')
          .replace(
            '#include <color_fragment>',
            // Open mouth reads as a dark cavity; closed eyes take the skin tone like eyelids.
            `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.015, 0.025), vRigMouth);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.16, 0.03), vRigLid);`,
          )
      }
      mat.needsUpdate = true
    }
  }

  /** Pointer position relative to the character, roughly -1..1 on each axis (+y is up). */
  setPointer(x: number, y: number) {
    this.pointer.x = Math.max(-1.5, Math.min(1.5, x))
    this.pointer.y = Math.max(-1.5, Math.min(1.5, y))
  }

  /** The user clicked the character: startled jump and a giggle (only while idle). */
  poke() {
    this.pokePending = true
  }

  /**
   * Advances the rig. `modeTime` is seconds since the mode began, `voice` is the current
   * speech level (0..1) or -1 when no audio analysis is available. `body` receives the
   * whole-body squash, stretch, hop and lean; `footY` is the body's local foot height.
   */
  update(
    dt: number,
    mode: AvatarMode,
    modeTime: number,
    time: number,
    voice: number,
    body?: THREE.Object3D,
    footY = 0,
  ) {
    dt = Math.min(dt, 0.1)
    const t = modeTime
    const g = time
    const tg = this.targets

    if (mode !== this.lastMode) {
      // Small anticipation kick whenever the character changes what it is doing.
      this.bodySy.v -= mode === 'think' ? 0.5 : 0.9
      this.lastMode = mode
    }
    if (this.pokePending) {
      this.pokePending = false
      if (mode === 'idle') {
        this.pokeStart = g
        this.blinkStart = g
        this.bodySy.v -= 2.2
      }
    }
    const pokeT = g - this.pokeStart
    const poking = mode === 'idle' && pokeT < 1.5

    // Smoothly follow the pointer; add tiny saccades so the eyes never look frozen.
    const lk = 1 - Math.exp(-dt * 4)
    this.look.x += (this.pointer.x - this.look.x) * lk
    this.look.y += (this.pointer.y - this.look.y) * lk
    if (g > this.saccade.next) {
      this.saccade.x = (Math.random() - 0.5) * 0.22
      this.saccade.y = (Math.random() - 0.5) * 0.12
      this.saccade.next = g + 0.6 + Math.random() * 2.2
    }
    const lx = Math.max(-1.1, Math.min(1.1, this.look.x))
    const ly = Math.max(-1, Math.min(1, this.look.y))

    // ---- Targets -------------------------------------------------------------
    const swing = Math.sin(g * 1.1) * 0.04
    setEuler(tg[SHOULDER_L], -swing, 0, -0.03)
    setEuler(tg[ELBOW_L], -0.1, 0, 0)
    setEuler(tg[SHOULDER_R], swing, 0, 0.03)
    setEuler(tg[ELBOW_R], -0.1, 0, 0)
    setEuler(tg[HEAD], -ly * 0.2 + Math.sin(g * 0.7) * 0.02, lx * 0.45 + Math.sin(g * 0.45) * 0.05, -lx * 0.06)
    setEuler(this.eyeTarget, -ly * 0.3 + this.saccade.y, lx * 0.4 + this.saccade.x, 0)
    let jaw = 0
    let sy = 1 + Math.sin(g * 2.1) * 0.012
    let hop = 0
    let lean = 0
    let roll = Math.sin(g * 0.8) * 0.015
    let yaw = lx * 0.12
    let eyeScale = 1

    if (mode === 'greet') {
      // Anticipation crouch, hop, squash on landing, then a big wave.
      if (t < 0.3) sy -= 0.1 * Math.sin((t / 0.3) * Math.PI * 0.5)
      if (t > 0.3 && t < 0.72) {
        const u = (t - 0.3) / 0.42
        hop = 4 * u * (1 - u) * 0.16
        sy += 0.07 * Math.sin(u * Math.PI)
      }
      if (t > 0.72 && t < 0.92) sy -= 0.09 * Math.sin(((t - 0.72) / 0.2) * Math.PI)
      if (t > 0.35 && t < 2.9) {
        tg[SHOULDER_R].copy(WAVE_SHOULDER_R)
        tg[ELBOW_R].copy(WAVE_ELBOW_R).multiply(setEuler(_dq, 0, 0, Math.sin((t - 0.35) * 11) * 0.5))
      }
      setEuler(tg[HEAD], 0.05 + Math.sin(t * 5) * 0.04 - ly * 0.15, 0.1 + lx * 0.3, -0.16)
      jaw = t > 0.8 && t < 1.7 ? Math.max(0, Math.sin((t - 0.8) * Math.PI * 2.2)) * JAW_MAX * 0.85 : 0.04
      eyeScale = 1.08
      roll = -0.03
    } else if (mode === 'think') {
      // Hand to chin, gaze up and away, slow "hmm" sway with a finger tap.
      tg[SHOULDER_L].copy(THINK_SHOULDER_L)
      tg[ELBOW_L].copy(THINK_ELBOW_L).multiply(setEuler(_dq, Math.sin(g * 6) * 0.05, 0, 0))
      setEuler(tg[HEAD], -0.17 + Math.sin(g * 1.3) * 0.03, -0.12 + Math.sin(g * 0.55) * 0.15, 0.15)
      setEuler(this.eyeTarget, -0.34 + this.saccade.y * 0.5, -0.32 + Math.sin(g * 0.7) * 0.12, 0)
      jaw = 0.015 + Math.max(0, Math.sin(g * 1.1)) * 0.03
      lean = -0.035
      roll = 0.035 + Math.sin(g * 0.6) * 0.02
      yaw = -0.08
      eyeScale = 0.96
    } else if (mode === 'talk') {
      // Pick a new gesture on each beat; springs blend between them with natural overshoot.
      if (g > this.nextBeat) {
        let next = Math.floor(Math.random() * GESTURES.length)
        if (next === this.gesture) next = (next + 1) % GESTURES.length
        this.gesture = next
        this.nextBeat = g + 0.65 + Math.random() * 0.75
        this.joints[HEAD].v.x += 0.9 // nod on the beat
      }
      const ge = GESTURES[this.gesture]
      const lift = Math.max(0, voice) * 0.5
      const a = Math.sin(g * 2.3) * 0.08
      const b = Math.sin(g * 1.9 + 1.7) * 0.08
      setEuler(tg[SHOULDER_L], ge[0][0] + a, ge[0][1], ge[0][2])
      setEuler(tg[ELBOW_L], ge[1][0] - lift + b, ge[1][1], ge[1][2])
      setEuler(tg[SHOULDER_R], ge[2][0] + b, ge[2][1], ge[2][2])
      setEuler(tg[ELBOW_R], ge[3][0] - lift + a, ge[3][1], ge[3][2])
      setEuler(
        tg[HEAD],
        Math.sin(g * 3.1) * 0.04 - ly * 0.12,
        lx * 0.3 + Math.sin(g * 0.9) * 0.1,
        Math.sin(g * 1.7) * 0.05,
      )
      setEuler(this.eyeTarget, -ly * 0.25 + this.saccade.y * 0.5, lx * 0.35 + this.saccade.x * 0.5, 0)
      // Lip movement: follow the voice level when available, otherwise a syllable rhythm.
      const rhythm = Math.max(0, Math.sin(g * 13) * 0.6 + Math.sin(g * 7.3) * 0.4)
      jaw = voice >= 0 ? Math.min(JAW_MAX, 0.08 + voice * 2.8) : (0.12 + rhythm * 0.88) * JAW_MAX
      const level = voice >= 0 ? voice : rhythm * 0.15
      sy += level * 0.05
      hop = level * 0.02
      lean = 0.04
      eyeScale = 1.04
    }

    if (poking) {
      // Startle: arms flinch out, eyes pop, "Oh!", then a giggly shake.
      const startle = Math.exp(-pokeT * 3)
      setEuler(tg[SHOULDER_L], -0.3 * startle, 0, -0.5 * startle)
      setEuler(tg[ELBOW_L], -0.9 * startle, 0, 0)
      setEuler(tg[SHOULDER_R], -0.3 * startle, 0, 0.5 * startle)
      setEuler(tg[ELBOW_R], -0.9 * startle, 0, 0)
      setEuler(tg[HEAD], -0.22 * startle, lx * 0.3, Math.sin(pokeT * 28) * 0.06 * Math.min(1, pokeT * 2))
      jaw = pokeT > 0.08 && pokeT < 0.7 ? JAW_MAX * 0.75 : 0.03
      if (pokeT > 0.15 && pokeT < 0.3) hop = Math.sin(((pokeT - 0.15) / 0.15) * Math.PI) * 0.06
      roll += Math.sin(pokeT * 30) * 0.035 * Math.max(0, 1 - pokeT / 1.5) * Math.min(1, pokeT * 2)
      eyeScale = 1 + 0.22 * startle
    }

    // ---- Simulate ------------------------------------------------------------
    const steps = Math.max(1, Math.ceil(dt * 120))
    const h = dt / steps
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < JOINT_COUNT; i++) if (i !== JAW) this.joints[i].step(tg[i], h)
      this.eyeSpring.step(this.eyeTarget, h)
      this.bodySy.step(sy, h)
      this.bodyLean.step(lean, h)
      this.bodyRoll.step(roll, h)
      this.bodyYaw.step(yaw, h)
      this.eyeScale.step(eyeScale, h)
    }
    for (let i = 0; i < JOINT_COUNT; i++) if (i !== JAW) this.joints[i].writeAxisAngle(this.uAxisAngle[i])
    this.eyeSpring.writeAxisAngle(this.uEyeAA.value)

    this.jaw += (jaw - this.jaw) * (1 - Math.exp(-dt * 22))
    this.uAxisAngle[JAW].set(1, 0, 0, this.jaw)
    this.uMouth.value = Math.max(0, this.jaw) / JAW_MAX
    this.uEyeScale.value = this.eyeScale.x

    // Blinks every few seconds, occasionally doubled.
    if (g > this.nextBlink) {
      this.blinkStart = g
      this.nextBlink = g + (Math.random() < 0.25 ? 0.4 : 1.6 + Math.random() * 2.4)
    }
    // Fast close, brief hold, slower open — reads clearly even at small sizes.
    const bt = g - this.blinkStart
    this.uBlink.value =
      bt < 0 ? 0 : bt < 0.07 ? bt / 0.07 : bt < 0.13 ? 1 : bt < 0.28 ? 1 - smooth(0.13, 0.28, bt) : 0

    if (body) {
      const bsy = this.bodySy.x
      const bsx = 1 / Math.sqrt(Math.max(0.5, bsy)) // preserve volume
      body.scale.set(bsx, bsy, bsx)
      // Scale about the feet so squash and stretch stay grounded.
      body.position.y = footY * (1 - bsy) + hop + Math.sin(g * 1.8) * 0.012
      body.rotation.set(this.bodyLean.x, this.bodyYaw.x + Math.sin(g * 0.5) * 0.06, this.bodyRoll.x)
    }
  }
}
