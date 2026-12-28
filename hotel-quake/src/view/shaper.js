// Works out the broken surfaces of columns, beams and joints beside the page, so that no picture has to wait for one.
import { work } from './rcfield.js';
self.onmessage = ({ data }) => { const d = work(data.job).map(({ pos, tri, nor, raw, vol }) => ({ pos, tri, nor, raw, vol })), T = []; for (const s of d) T.push(s.pos.buffer, s.tri.buffer, s.nor.buffer, s.raw.buffer); postMessage({ id: data.id, d }, T); };
