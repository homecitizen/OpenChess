import type { Analysis } from '../analysis/analyze';
import { winPercent } from '../classification/accuracy';
import { escapeHtml } from './dom';
import { CATEGORY } from '../classification/config';

export function renderChart(analysis: Analysis | undefined, selected: number): string {
  const width = 720; const height = 120; const pad = 8;
  if (!analysis) return '<div class="chart-empty"><span>+5</span><div></div><span>−5</span><p>La historia de la partida aparecerá aquí</p></div>';
  const points = analysis.positions.map((p, i) => ({ x: pad + i / Math.max(1, analysis.positions.length - 1) * (width - pad * 2), y: height - pad - winPercent(p.lines[0].score) / 100 * (height - pad * 2) }));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const selectedPoint = points[selected];
  return `<svg class="eval-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="Evaluación por posición: arriba ventaja blanca, abajo negra">
    <path d="${path} L${width - pad},${height} L${pad},${height}Z" fill="#faf9f6"/>
    <line x1="0" x2="${width}" y1="60" y2="60" stroke="#b1aba0" stroke-opacity=".45"/>
    <path d="${path}" fill="none" stroke="#ddd9d2" stroke-width="1.5" stroke-linejoin="round"/>
    ${points.slice(1).map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${CATEGORY[analysis.moves[i].category].color}"/>`).join('')}
    <line x1="${selectedPoint.x}" x2="${selectedPoint.x}" y1="0" y2="${height}" stroke="#81b64c" stroke-width="2"/>
    <circle cx="${selectedPoint.x}" cy="${selectedPoint.y}" r="5" fill="#81b64c"/>
    ${points.map((p, i) => `<g class="chart-point" data-ply="${i}" tabindex="0" role="button" aria-label="Ir a posición ${i}, ${escapeHtml(analysis.positions[i].lines[0].score.type)} ${analysis.positions[i].lines[0].score.value}"><rect x="${p.x - Math.max(3, (width - pad * 2) / points.length / 2)}" y="0" width="${Math.max(6, (width - pad * 2) / points.length)}" height="${height}" fill="transparent"/><title>Posición ${i}</title></g>`).join('')}
  </svg>`;
}
