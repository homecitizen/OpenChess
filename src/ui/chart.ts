import { t } from '../i18n';
import type { Analysis } from '../analysis/analyze';
import { winPercent } from '../classification/accuracy';
import { escapeHtml } from './dom';
import { CATEGORY, type Category } from '../classification/config';

const MARKED: Category[] = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function renderChart(analysis: Analysis | undefined, selected: number): string {
  const width = 720; const height = 150; const mid = height / 2;
  if (!analysis) return `<svg class="eval-chart" viewBox="0 0 ${width} ${height}" aria-hidden="true"><rect width="${width}" height="${height}" fill="#403d39"/><rect y="${mid}" width="${width}" height="${mid}" fill="#fff"/></svg>`;
  const step = width / Math.max(1, analysis.positions.length - 1);
  const points = analysis.positions.map((p, i) => ({ x: i * step, y: height - winPercent(p.lines[0].score) / 100 * height }));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const selectedPoint = points[selected];
  return `<svg class="eval-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${t('chart.aria')}">
    <rect width="${width}" height="${height}" fill="#403d39"/>
    <path d="${path} L${width},${height} L0,${height}Z" fill="#fff"/>
    <line x1="0" x2="${width}" y1="${mid}" y2="${mid}" stroke="#8b8987" stroke-opacity=".6" stroke-width="1" vector-effect="non-scaling-stroke"/>
    <line x1="${selectedPoint.x}" x2="${selectedPoint.x}" y1="0" y2="${height}" stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke"/>
    ${points.slice(1).map((p, i) => MARKED.includes(analysis.moves[i].category) ? `<circle cx="${p.x}" cy="${p.y}" r="7" fill="${CATEGORY[analysis.moves[i].category].color}" stroke="#262421" stroke-width="1.5" vector-effect="non-scaling-stroke"/>` : '').join('')}
    ${points.map((p, i) => `<g class="chart-point" data-ply="${i}" tabindex="0" role="button" aria-label="${escapeHtml(t('chart.goTo', { ply: i, type: analysis.positions[i].lines[0].score.type, value: analysis.positions[i].lines[0].score.value }))}"><rect x="${p.x - step / 2}" y="0" width="${Math.max(6, step)}" height="${height}" fill="transparent"/><title>${t('chart.position', { ply: i })}</title></g>`).join('')}
  </svg>`;
}
