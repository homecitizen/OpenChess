import type { Analysis } from '../analysis/analyze';
import { winPercent } from '../classification/accuracy';
import { escapeHtml } from './dom';

export function renderChart(analysis: Analysis | undefined, selected: number): string {
  const width = 720; const height = 120; const pad = 8;
  if (!analysis) return '<div class="chart-empty"><span>+5</span><div></div><span>−5</span><p>La historia de la partida aparecerá aquí</p></div>';
  const points = analysis.positions.map((p, i) => ({ x: pad + i / Math.max(1, analysis.positions.length - 1) * (width - pad * 2), y: height - pad - winPercent(p.lines[0].score) / 100 * (height - pad * 2) }));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const selectedPoint = points[selected];
  return `<svg class="eval-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="Evaluación por posición: arriba ventaja blanca, abajo negra">
    <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b9ec91" stop-opacity=".2"/><stop offset="100%" stop-color="#b9ec91" stop-opacity="0"/></linearGradient></defs>
    <path d="${path} L${width - pad},${height} L${pad},${height}Z" fill="url(#chart-fill)"/>
    <line x1="0" x2="${width}" y1="60" y2="60" stroke="#35413e" stroke-dasharray="3 5"/>
    <path d="${path}" fill="none" stroke="#b9ec91" stroke-width="2" stroke-linejoin="round"/>
    <line x1="${selectedPoint.x}" x2="${selectedPoint.x}" y1="0" y2="${height}" stroke="#dde5d8" stroke-opacity=".4"/>
    <circle cx="${selectedPoint.x}" cy="${selectedPoint.y}" r="4" fill="#b9ec91"/>
    ${points.map((p, i) => `<g class="chart-point" data-ply="${i}" tabindex="0" role="button" aria-label="Ir a posición ${i}, ${escapeHtml(analysis.positions[i].lines[0].score.type)} ${analysis.positions[i].lines[0].score.value}"><rect x="${p.x - Math.max(3, (width - pad * 2) / points.length / 2)}" y="0" width="${Math.max(6, (width - pad * 2) / points.length)}" height="${height}" fill="transparent"/><title>Posición ${i}</title></g>`).join('')}
  </svg>`;
}
