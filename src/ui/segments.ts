/** The chosen option of a segmented control, whichever ARIA attribute it uses. */
const CHOSEN = '[aria-selected="true"], [aria-checked="true"], [aria-pressed="true"]';

/**
 * Adds a thumb that slides to the chosen option of a `.segments` group. It follows the ARIA state, so callers
 * only set `aria-selected` or `aria-pressed`. It jumps, without animating, when the group appears or changes size.
 */
export function slideThumb(group: HTMLElement) {
  const thumb = document.createElement('i'); thumb.className = 'thumb'; thumb.setAttribute('aria-hidden', 'true');
  group.prepend(thumb);
  const move = () => {
    const chosen = group.querySelector<HTMLElement>(CHOSEN); const width = chosen?.offsetWidth ?? 0;
    group.style.setProperty('--x', `${chosen?.offsetLeft ?? 0}px`); group.style.setProperty('--w', `${width}px`);
    if (width) requestAnimationFrame(() => group.classList.add('ready'));
  };
  new MutationObserver(move).observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'aria-pressed'] });
  const resize = new ResizeObserver(() => { group.classList.remove('ready'); move(); }); resize.observe(group); for (const button of group.querySelectorAll('button')) resize.observe(button);
  move();
}
