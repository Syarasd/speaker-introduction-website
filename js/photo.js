// The camera that took the product photo, recovered by fitting the speaker's
// circles to the picture. Units: 1 = the radius of the speaker.
export const PHOTO = {
  w: 2000, h: 1333,          // picture size in pixels
  f: 4430.78,                // focal length in picture pixels
  x: 1001.86, y: 740.47,     // where the speaker's centre lands in the picture
  az: 28.89, el: 12.40, roll: -0.84, dist: 12.01,
};
// Direction to the sun, recovered from the shadow on the table.
export const SUN = [-0.756, 0.593, 0.276];
export const TABLE_Y = -0.902;
