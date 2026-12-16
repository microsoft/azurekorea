const toc = document.querySelector('[data-article-toc]');

if (toc) {
  const header = toc.ownerDocument?.querySelector('.site-header');
  const links = [...toc.querySelectorAll('a[href^="#"]')];
  const sections = links.map(link => ({ link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1))) })).filter(section => section.heading);
  const compact = matchMedia('(max-width: 1000px)');
  let active;
  let scheduled = false;

  function setMode() {
    toc.open = !compact.matches;
  }

  function updateActive() {
    scheduled = false;
    const readingStart = (header?.getBoundingClientRect().bottom ?? 0) + 48;
    const current = sections.findLast(section => section.heading.getBoundingClientRect().top <= readingStart) ?? sections[0];
    if (!current || current === active) return;
    active = current;
    for (const section of sections) {
      if (section === current) section.link.setAttribute('aria-current', 'location');
      else section.link.removeAttribute('aria-current');
    }
    if (!compact.matches && toc.open) {
      const nav = toc.querySelector('nav');
      const bounds = nav.getBoundingClientRect();
      const target = current.link.getBoundingClientRect();
      if (target.top < bounds.top || target.bottom > bounds.bottom) nav.scrollTop += target.top - bounds.top - 20;
    }
  }

  toc.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && compact.matches && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) toc.open = false;
  });
  addEventListener('scroll', () => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(updateActive);
    }
  }, { passive: true });
  addEventListener('hashchange', updateActive);
  compact.addEventListener('change', setMode);
  setMode();
  updateActive();
}