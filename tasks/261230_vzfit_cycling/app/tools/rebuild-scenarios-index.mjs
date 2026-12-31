// Rebuilds src/scenarios.ts from the baked route files in public/scenarios.
// Usage: node tools/rebuild-scenarios-index.mjs
import fs from 'node:fs';

const dir = 'public/scenarios';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const items = files.map((f) => {
  const j = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  const p = j.properties;
  const id = f.replace(/\.json$/, '');
  return {
    id,
    km: p.km,
    title: p.title,
    startName: p.startName,
    viaNames: p.viaNames,
    endName: p.endName,
    ...(p.roundTrip === true ? { roundTrip: true } : {}),
    description: p.description,
    file: `scenarios/${f}`,
    lengthKm: Number((p.trackLength / 1000).toFixed(2)),
  };
});
items.sort((a, b) => a.km - b.km || a.id.localeCompare(b.id));
const ts =
  '// AUTO-GENERATED from public/scenarios by tools/rebuild-scenarios-index.mjs.\n' +
  'export interface ScenarioDef {\n  id: string;\n  km: number;\n  title: string;\n  startName: string;\n  viaNames: string[];\n  endName: string;\n  /** True for intentional round-trip loops (start === end; keep the loop intact). */\n  roundTrip?: boolean;\n  description: string;\n  /** Path relative to the site root (baked route with via points). */\n  file: string;\n  /** Actual measured route length in km. */\n  lengthKm: number;\n}\n\n' +
  `export const SCENARIOS: ScenarioDef[] = ${JSON.stringify(items, null, 2)};\n\n` +
  'export function scenarioViaText(s: ScenarioDef): string {\n' +
  "  return [s.startName, ...s.viaNames, s.endName].join(' → ');\n" +
  '}\n\n' +
  'export function scenariosForKm(km: number): ScenarioDef[] {\n' +
  '  return SCENARIOS.filter((s) => s.km === km);\n' +
  '}\n';
fs.writeFileSync('src/scenarios.ts', ts);
console.log(`scenarios: ${items.length}`);
for (const km of [5, 10, 20, 30, 40, 50]) {
  const a = items.filter((i) => i.km === km);
  console.log(km, a.length, a.map((x) => x.lengthKm).join(','));
}
