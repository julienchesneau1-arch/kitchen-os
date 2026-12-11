/**
 * Calques d'annotation du plan Studio (P3a1) : cotation extérieure et symboles génériques. Rendu SEULEMENT :
 * les chaînes et les primitives viennent de `@kitchenos/layout` (même source que la W0 SVG et le PDF).
 * Repère SVG à y inversé, comme le reste du plan.
 */
import type { ExteriorDimensions, ModuleSymbol } from '@kitchenos/layout';
import { PLAN } from '../lib/plan-colors';

export function ExteriorDimsLayer({ ext, fontMm }: { ext: ExteriorDimensions; fontMm: number }) {
  const sw = fontMm * 0.07;
  return (
    <g data-testid="ext-dims" pointerEvents="none" fill="none" stroke={PLAN.label} strokeWidth={sw}>
      {ext.chains.map((ch) => {
        const [a, b] = ch.line;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        const t = { x: ((d.x - d.y) / Math.SQRT2) * fontMm * 0.4, y: ((d.x + d.y) / Math.SQRT2) * fontMm * 0.4 };
        const cuts = [ch.segments[0]?.p0 ?? a, ...ch.segments.map((s) => s.p1)];
        return (
          <g key={`${ch.wallId}:${ch.role}`} data-testid={`ext-chain-${ch.wallId}-${ch.role}`} data-wall-id={ch.wallId} data-chain-role={ch.role} data-total-mm={ch.totalMm}>
            {ch.strokes.map(([p, q], i) => <line key={`l${i}`} data-testid="ext-stroke" x1={p.x} y1={-p.y} x2={q.x} y2={-q.y} />)}
            {ch.extensions.map(([p, q], i) => <line key={`e${i}`} x1={p.x} y1={-p.y} x2={q.x} y2={-q.y} strokeWidth={fontMm * 0.04} stroke={PLAN.moduleStroke} />)}
            {cuts.map((c, i) => <line key={`t${i}`} x1={c.x - t.x} y1={-(c.y - t.y)} x2={c.x + t.x} y2={-(c.y + t.y)} strokeWidth={fontMm * 0.12} />)}
            {ch.segments.map((s, i) => (
              <g key={`s${i}`}>
                {s.label.leader && <line x1={s.label.leader[0].x} y1={-s.label.leader[0].y} x2={s.label.leader[1].x} y2={-s.label.leader[1].y} strokeWidth={fontMm * 0.04} stroke={PLAN.moduleStroke} />}
                <text data-testid="ext-dim" data-value={s.valueMm} data-kind={s.kind} data-approx={s.label.approx ? 'true' : undefined} data-deported={s.label.deported ? 'true' : undefined}
                  transform={`translate(${s.label.at.x} ${-s.label.at.y}) rotate(${-s.label.angleDeg})`} fontSize={fontMm} textAnchor="middle" dominantBaseline="middle"
                  fill={PLAN.label} stroke={PLAN.background} strokeWidth={fontMm * 0.2} paintOrder="stroke" className="ko-dimension">
                  <title>{s.label.title}</title>{s.label.text}
                </text>
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}

/** Symbole générique d'un module (traits fins, couleur atténuée) ; le titre nomme la fonction (jamais une marque). */
export function ModuleSymbolLayer({ sym, unit }: { sym: ModuleSymbol; unit: number }) {
  if (!sym.primitives.length) return null;
  const dash = `${unit / 5} ${unit / 7}`;
  return (
    <g data-testid={`symbol-${sym.moduleId}`} data-symbols={sym.names.join(', ')} pointerEvents="none" fill="none" stroke={PLAN.moduleStroke} strokeWidth={unit * 0.06}>
      <title>{sym.names.join(', ')}</title>
      {sym.primitives.map((p, i) => {
        switch (p.kind) {
          case 'line': return <line key={i} x1={p.a.x} y1={-p.a.y} x2={p.b.x} y2={-p.b.y} strokeDasharray={p.dashed ? dash : undefined} />;
          case 'poly': return <polygon key={i} points={p.pts.map((q) => `${q.x},${-q.y}`).join(' ')} strokeDasharray={p.dashed ? dash : undefined} />;
          case 'circle': return <circle key={i} cx={p.c.x} cy={-p.c.y} r={p.r} />;
          case 'text': return <text key={i} transform={`translate(${p.at.x} ${-p.at.y}) rotate(${-p.angleDeg})`} fontSize={p.sizeMm} textAnchor="middle" dominantBaseline="middle" fill={PLAN.moduleStroke} stroke="none">{p.text}</text>;
        }
      })}
    </g>
  );
}
