const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * The button's word rolls over to "Sent" before the page moves on, so the
 * press is answered where it was made: up and out, the way the filter's
 * counts go, and the new word up in from below.
 */
async function rollToSent(label: HTMLElement | null): Promise<void> {
  if (!label) return;
  if (reducedMotion.matches) {
    label.textContent = 'Sent';
    return;
  }

  const out = label.animate(
    { opacity: [1, 0], translate: ['0 0', '0 -0.8em'] },
    { duration: 160, easing: 'ease-in', fill: 'forwards' },
  );
  await out.finished;
  label.textContent = 'Sent';
  out.cancel();
  await label.animate(
    { opacity: [0, 1], translate: ['0 0.8em', '0 0'] },
    { duration: 220, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' },
  ).finished;
  // Long enough to be read before the thank-you page takes its place.
  await new Promise((resolve) => setTimeout(resolve, 350));
}

export function initContactForm() {
  const form = document.querySelector<HTMLFormElement>('.contact-form');
  if (!form) return;

  // The page calls this directly *and* on `astro:page-load`, which the client
  // router fires for the first load as well as for later ones. Without this
  // the form carries two submit handlers, and a single press of Send posts
  // the message twice — two rows in Netlify Forms and two notification
  // emails for every enquiry.
  if (form.dataset.wired) return;
  form.dataset.wired = 'true';

  const error = form.querySelector<HTMLElement>('.contact-form-error');
  const label = form.querySelector<HTMLElement>('[data-contact-label]');
  // The button stays pressable while the word rolls over, and a second
  // press in that moment would post the message again.
  let sending = false;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    sending = true;
    error?.setAttribute('hidden', '');

    // Every browser accepts a FormData here and encodes it, and has for
    // years; TypeScript's DOM library does not say so, because FormData's
    // iterator can in principle yield a File and URLSearchParams takes
    // strings. This form is three text fields, so it cannot. The cast is
    // that, and not a shortcut past a real problem.
    const body = new URLSearchParams(
      new FormData(form) as unknown as Record<string, string>,
    ).toString();

    try {
      const response = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!response.ok) throw new Error('submit failed');
      await rollToSent(label);
      window.location.href = form.getAttribute('action') ?? '/contact/success/';
    } catch {
      error?.removeAttribute('hidden');
      sending = false;
    }
  });
}
