// One colour world per chapter, each taken from a material of the speaker. `ink` is the colour of the words on it.
export const WORLDS = {
  room: { plate: 'noon', ink: '#2a1d14', env: 'day', top: '#a08a6c', bot: '#cbb598' },
  cloth: { ink: '#efe5d2', env: 'char', top: '#3b3933', bot: '#1d1c19' },
  inside: { ink: '#f8dfb9', env: 'inside', top: '#0a0807', bot: '#1b120b' },
  balance: { ink: '#f3e9d2', env: 'olive', top: '#56603c', bot: '#404a2c' },
  shape: { ink: '#211a14', env: 'nickel', top: '#c4b299', bot: '#b19d81' },
  touch: { ink: '#f5e6cd', env: 'glass', top: '#0a0908', bot: '#17120f' },
  leather: { ink: '#fdeacb', env: 'cognac', top: '#9f4c1d', bot: '#7a3511' },
  evening: { plate: 'dusk', ink: '#f6deb8', env: 'dusk', top: '#1d2433', bot: '#2a2523' },
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
