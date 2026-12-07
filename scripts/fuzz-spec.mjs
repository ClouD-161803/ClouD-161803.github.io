import { always, extract, next } from '@antithesishq/bombadil';

export { defaultActions, noConsoleErrors, noHttpErrorCodes, noUncaughtExceptions } from '@antithesishq/bombadil/browser/defaults';

const rejections = extract((state) =>
  state.errors.uncaughtExceptions
    .map((error) => `${error.text} ${error.remote_object?.description ?? ''}`)
    .filter((text) => text.startsWith('Uncaught (in promise)')),
);

export const no_unhandled_rejections_but_skipped_transitions = always(() =>
  rejections.current.every((text) => text.includes('AbortError') && text.includes('Transition was skipped')),
);

const page = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const root = doc.documentElement;
  const rect = (element) => {
    const box = element.getBoundingClientRect();
    return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
  };
  const icons = [...doc.querySelectorAll('.site-nav a')].map(rect).filter((box) => box.width > 0);
  const canvas = doc.querySelector('canvas.plum');
  const signature = doc
    .querySelector('.site-mark')
    ?.getAnimations({ subtree: true })
    .find((animation) => animation instanceof win.CSSAnimation);
  return {
    site: doc.contentType === 'text/html' && doc.querySelector('.site-header') !== null,
    path: win.location.pathname,
    title: doc.title.trim(),
    headings: [...doc.querySelectorAll('h1')].map((h1) => h1.textContent.trim()),
    overflow: root.scrollWidth - root.clientWidth,
    window: { width: win.innerWidth, height: win.innerHeight },
    icons,
    backdrop: canvas ? { ...rect(canvas), position: win.getComputedStyle(canvas).position } : null,
    document: win.performance.timeOrigin,
    signature: signature ? { state: signature.playState, start: signature.startTime } : null,
    swapping: doc.documentElement.hasAttribute('data-astro-transition'),
  };
});

const site = () => page.current.site && !page.current.swapping;

export const no_horizontal_overflow = always(() => !site() || page.current.overflow <= 1);

export const header_icons_do_not_overlap = always(() => {
  if (!site()) return true;
  const { icons } = page.current;
  return icons.every((a, i) =>
    icons.slice(i + 1).every((b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1),
  );
});

export const one_titled_heading_per_page = always(
  () => !site() || (page.current.headings.length === 1 && page.current.headings[0] !== '' && page.current.title !== 'Page not found'),
);

export const backdrop_covers_the_viewport = always(() => {
  if (!site()) return true;
  const box = page.current.backdrop;
  const { width, height } = page.current.window;
  return box !== null && box.position === 'fixed' && box.left === 0 && box.top === 0 && box.width > width - 20 && box.height >= height - 1;
});

export const signature_keeps_its_clock_across_page_swaps = always(() => {
  const { document, signature } = page.current;
  if (!site() || signature?.start == null) return true;
  return next(() => {
    const later = page.current;
    if (later.document !== document || later.swapping || later.signature?.start == null) return true;
    return later.signature.state === 'running' && Math.abs(later.signature.start - signature.start) < 1;
  });
});
