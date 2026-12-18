import { buildAgent } from '../src/player/models/agents.js';
import { layoutAtlas, bakeAtlas } from '../src/player/models/paint.js';
for (const team of ['T', 'CT']) for (const size of [1024, 2048]) {
  const mb = buildAgent(team, 0); layoutAtlas(mb, size);
  const t0 = performance.now(); bakeAtlas(mb, size); console.log(team, size, (performance.now() - t0).toFixed(0) + 'ms', 'verts', mb.pos.length / 3);
}
