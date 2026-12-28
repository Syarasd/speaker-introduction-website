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
    boomForce: 2100,            // kN at the teeth when the boom lifts (estimate)
    boomDownForce: 1800,        // kN at the teeth when the boom pushes down; more would lift the machine's own front (estimate)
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
    maxChunks: 64,              // most 4 x 4 m patches that slump in one physics step; bigger landslides simply take longer
    dryTime: 260,               // s for dark, freshly dug gravel to dry to the surface colour
    slab: [0.25, 0.7],          // m, thickness of the slabs that break off a face that has stood too steep for too long
    // Layers from the original surface downwards. `to` = depth of the lower edge in m (varies +-35 % from place to place).
    // cut = specific cutting resistance in kPa. stand = steepest face right after digging, long = what it slumps to, hold = typical time it stands, s.
    layers: [
      { name: 'loose dry gravel', to: 1.3, cut: 38, stand: 43, long: 37, hold: 3 },
      { name: 'damp gravel', to: 5, cut: 72, stand: 60, long: 43, hold: 25 },
      { name: 'compacted gravel with clay', to: 17, cut: 100, stand: 75, long: 54, hold: 120 },
      { name: 'hard rocky ground', to: Infinity, cut: 125, stand: 81, long: 68, hold: 900 },
    ],
    looseCut: 18,               // kPa, cutting resistance of already loosened gravel
    pushFactor: 2.0,            // the back and sides of the bucket meet this many times the resistance of the teeth
    rub: 0.022,                 // m the bucket's underside may press into the ground as mere rubbing, without extra resistance
    depthHarder: 0.02,          // extra resistance per metre of cut depth below the local surface (fraction of `cut`)
  },

  // ---------------------------------------------------------------- bucket load
  load: {
    capacity: 47.5,             // m3 heaped (official bucket for 1.8 t/m3)
    density: 1.81,              // t/m3 of loose gravel, so a heaped bucket is 86 t (official payload)
    repose: 37,                 // deg, slope the load can hold inside the bucket
    slip: 3,                    // deg steeper than `repose` before a resting load starts to move
    wallRise: 0.55,             // m the load may stand above the mouth line on a steeply tilted bucket
    pileAhead: 1.5,             // m of gravel the bucket can carry along in front of its mouth while it is in the ground
    dumpTime: 0.55,             // s, time scale of the stream once the mouth faces down
    gravityBlend: 0.07,         // s, smoothing of the measured bucket acceleration
  },

  // ---------------------------------------------------------------- moving stones
  stones: {
    pool: { low: 1400, medium: 3200, high: 6500 },                // largest number of stones, moving and resting
    parcel: 0.007,              // m3 of ground one ordinary stone carries
    radius: [0.035, 0.34],      // m, smallest and largest visible radius
    sizeOne: 0.62,              // visible size of a single stone compared with the volume it carries (the rest is fines between the stones)
    sizeClump: 0.88,            // the same for a clump of seven small stones that falls together
    bounce: 0.20,               // share of the impact speed kept on landing
    friction: 0.80,             // share of the impact that brakes the stone along the slope (gravel swallows most of the energy)
    roll: 0.64,                 // rolling resistance on a slope (tan of the angle where stones keep rolling)
    dribble: 1.6,               // loose stones per second that hop off a heaped, moving bucket even on a gentle swing
    sleepSpeed: 0.28,           // m/s below which a stone settles into the ground
    throwShare: 0.30,           // share of gravel hit by the back or side of the bucket that is scattered as stones
  },

  // ---------------------------------------------------------------- machine on its tracks (rigid body, metric tonnes and metres)
  machine: {
    // mass t, centre of mass [forward, up] in m: undercarriage frame, then swinging upper structure
    under: { mass: 245, at: [0, 1.35] },
    house: { mass: 372, at: [-3.1, 5.4] },
    boom: 84, stick: 36, bucket: 63,      // t, placed at the middle of each part
    gyration: [3.6, 5.0, 5.2],            // m, radii of gyration for roll, yaw, pitch
    sink: 0.05,                 // m the tracks sink under the full, evenly spread weight
    crushAbove: 2.8,            // a track point carrying this many times its even share starts to crush loose gravel under it
    crushRate: 0.35,            // m/s of sinking per extra share of load while loose gravel is squeezed out sideways
    grip: 0.78,                 // friction of the track grousers along the track
    gripSide: 0.66,             // friction sideways; above this slope (about 33 deg) the machine slides
    driveForce: 4400,           // kN, both tracks together (about 55 % grade on good ground)
    speed: 2.6 / 3.6,           // m/s, official top travel speed
    fast: 4,                    // multiplier of the optional fast travel (L3)
    trackGauge: 6.7,            // m between track centres (official)
    reaction: 1450,             // kN, largest push of the ground on the bucket that is passed on to the body (rocks and supports the machine)
    substeps: 4,                // rigid-body steps per physics step
  },

  // ---------------------------------------------------------------- look of the ground (sRGB colours, shared by terrain, stones and bucket load)
  dust: 0.75,                   // overall strength of dust from digging, dumping and the tracks (0 = none)

  look: {
    // dry loose gravel, damp gravel, gravel with clay, then three rock tones that alternate with height
    layers: ['#968c80', '#7b7065', '#8d6f55', '#8f877d', '#786a5d', '#a08a71'],
    sun: 8.6,                   // sun strength at midday
    sky: 1.0,                   // sky light strength
    haze: 0.0021,               // 1/m, density of the light haze
    minSky: 0.10,               // share of sky light that always remains, even at the bottom of a very deep pit
  },

  // ---------------------------------------------------------------- quality presets. gridCell m x gridCells = finest mesh around the working point,
  // shadow = shadow map size in pixels, pixelRatio = most pixels per CSS pixel, samples = antialiasing, shadowEvery = frames between shadow updates
  quality: {
    low: { gridCell: 0.25, gridCells: 96, pebbles: 48, pebbleGap: 0.42, shadow: 2048, pixelRatio: 1, samples: 2, stones: 'low', shadowEvery: 2, hideCab: true },
    medium: { gridCell: 0.125, gridCells: 128, pebbles: 84, pebbleGap: 0.36, shadow: 2048, pixelRatio: 1.25, samples: 4, stones: 'medium', shadowEvery: 1, hideCab: true },
    high: { gridCell: 0.125, gridCells: 192, pebbles: 128, pebbleGap: 0.32, shadow: 4096, pixelRatio: 2, samples: 4, stones: 'high', shadowEvery: 1, hideCab: false },
  },
};
