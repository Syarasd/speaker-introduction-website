// All tuning values for the simulator, in one place. Units are in the comments.
// Python reads `limits` from this file too (rig.limits), so joint limits exist only here.
export const CFG = {
  // ---------------------------------------------------------------- joint limits, degrees from the brochure drawing pose
  limits: {
    boom: [-12, 34],            // deg, + = up
    stick: [-4, 66],            // deg, + = out
    bucket: [-30, 128],         // deg, + = dump. From the linkage: at -36 the teeth meet the stick, at +130 the rocker meets the stick web
  },

  // ---------------------------------------------------------------- simulation clock
  clock: {
    step: 1 / 60,               // s, fixed physics step, independent of the frame rate
    maxSteps: 4,                // most physics steps per drawn frame; beyond that the simulation slows down instead of freezing
  },

  // ---------------------------------------------------------------- hydraulics
  hydraulics: {
    speed: { swing: 21.6, boom: 7.5, stick: 13, bucket: 34 },     // deg/s at full lever (swing 3.6 rpm is official)
    accel: { swing: 10, boom: 16, stick: 32, bucket: 70 },        // deg/s2
    bucketCylinderSpeed: 0.62,  // m/s, piston speed that sets the bucket's real turning rate through the linkage
    bucketSoftStop: 14,         // deg before either end where the bucket starts to slow down
    bucketCreep: 0.10,          // fraction of full speed left right at the stop
    bucketLoadSlow: 0.38,       // speed lost with a full bucket when curling (dumping is helped by the load)
    bucketJerk: 5.5,            // 1/s, how quickly the lever command eases in and out
    digForce: 1760,             // kN at the teeth from stick (official ISO 6015 value)
    breakoutForce: 1980,        // kN at the teeth from bucket (official ISO 6015 value)
    boomForce: 1500,            // kN at the teeth when the boom pushes down or lifts (estimate)
    swingForce: 620,            // kN sideways at the bucket from the swing motors (estimate)
  },

  // ---------------------------------------------------------------- ground
  ground: {
    cell: 0.125,                // m, size of a terrain cell
    reposeLoose: 37,            // deg, angle of repose of loose gravel
    swell: 0.12,                // loose gravel takes up this much more volume than compacted ground
    packed: 0.02,               // swell left after the tracks have compacted loose gravel
    settleRate: 0.22,           // 0..0.25, share of the excess slope that moves per pass (higher = faster slumping)
    settlePasses: 2,            // slumping passes per physics step
    dryTime: 260,               // s for dark, freshly dug gravel to dry to the surface colour
    slab: [0.25, 0.7],          // m, thickness of the slabs that break off a face that has stood too steep for too long
    // Layers from the original surface downwards. `to` = depth of the lower edge in m (varies +-35 % from place to place).
    // cut = specific cutting resistance in kPa. stand = steepest face right after digging, long = what it slumps to, hold = typical time it stands, s.
    layers: [
      { name: 'loose dry gravel', to: 1.3, cut: 60, stand: 43, long: 37, hold: 3 },
      { name: 'damp gravel', to: 5, cut: 110, stand: 60, long: 43, hold: 25 },
      { name: 'compacted gravel with clay', to: 17, cut: 210, stand: 75, long: 54, hold: 120 },
      { name: 'hard rocky ground', to: Infinity, cut: 360, stand: 81, long: 68, hold: 900 },
    ],
    looseCut: 38,               // kPa, cutting resistance of already loosened gravel
    pushFactor: 2.6,            // the back and sides of the bucket meet this many times the resistance of the teeth
    depthHarder: 0.02,          // extra resistance per metre of cut depth below the local surface (fraction of `cut`)
  },

  // ---------------------------------------------------------------- bucket load
  load: {
    capacity: 47.5,             // m3 heaped (official bucket for 1.8 t/m3)
    density: 1.81,              // t/m3 of loose gravel, so a heaped bucket is 86 t (official payload)
    repose: 37,                 // deg, slope the load can hold inside the bucket
    slip: 3,                    // deg steeper than `repose` before a resting load starts to move
    wallRise: 0.55,             // m the load may stand above the mouth line while it is still being pushed through the ground
    dumpTime: 0.55,             // s, time scale of the stream once the mouth faces down
    gravityBlend: 0.07,         // s, smoothing of the measured bucket acceleration
  },

  // ---------------------------------------------------------------- moving stones
  stones: {
    pool: { low: 1400, medium: 3200, high: 6500 },                // largest number of stones, moving and resting
    parcel: 0.007,              // m3 of ground one ordinary stone carries
    radius: [0.035, 0.42],      // m, smallest and largest visible radius
    bounce: 0.20,               // share of the impact speed kept on landing
    friction: 0.62,             // sliding friction on gravel
    roll: 0.52,                 // rolling resistance on a slope (tan of the angle where stones keep rolling)
    sleepSpeed: 0.28,           // m/s below which a stone settles into the ground
    throwShare: 0.30,           // share of gravel hit by the back or side of the bucket that is scattered as stones
  },
};
