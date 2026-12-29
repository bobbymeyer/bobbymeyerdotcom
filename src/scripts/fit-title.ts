/**
 * A project's name set to run the full width of its header.
 *
 * A name that fits on one line at the size the other pages' names take, or
 * larger, is set on one line across the whole header. A longer one keeps that
 * size and wraps between its words, smaller only if a single word would
 * otherwise be wider than the header, so no word is ever broken.
 *
 * Widths are measured once, on one line at a known size, and the result is
 * kept on the element as `--fit-size`, a share of the header's width in cqi,
 * so the name goes on fitting as the window changes without being measured
 * again. Measured after the heading face has loaded, since the fallback's
 * widths are not its widths.
 */
const PROBE = 100;

/** The width of `text` set as the title is, on one line at the probe size. */
function widthOf(title: HTMLElement, text: string): number {
  const probe = title.cloneNode(false) as HTMLElement;
  probe.removeAttribute('data-fit-title');
  probe.removeAttribute('style');
  Object.assign(probe.style, {
    position: 'absolute',
    visibility: 'hidden',
    display: 'inline-block',
    width: 'auto',
    margin: '0',
    whiteSpace: 'nowrap',
    fontSize: `${PROBE}px`,
  });
  probe.textContent = text;
  title.after(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

function fit(title: HTMLElement) {
  // The name alone: the version hangs in the corner and is not measured.
  const name = Array.from(title.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join('')
    .trim();
  const nameWidth = widthOf(title, name);
  const wordWidth = Math.max(...name.split(/\s+/).map((word) => widthOf(title, word)));
  if (!(nameWidth > 0 && wordWidth > 0)) return;

  // Each as cqi of the header: the size at which that width fills it.
  const oneLine = (PROBE / nameWidth) * 100;
  const longestWord = (PROBE / wordWidth) * 100;
  const display = parseFloat(getComputedStyle(title).getPropertyValue('--display-size')) || 20;

  const wraps = oneLine < display;
  const size = wraps ? Math.min(display, longestWord) : oneLine;
  title.style.setProperty('--fit-size', `${size}cqi`);
  title.toggleAttribute('data-fit-one-line', !wraps);
}

export function initFitTitles() {
  const titles = document.querySelectorAll<HTMLElement>('[data-fit-title]');
  if (titles.length === 0) return;
  document.fonts.ready.then(() => titles.forEach(fit));
}
