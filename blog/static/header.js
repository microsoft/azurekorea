const header = document.querySelector('.site-header');

if (header) {
  const updateHeight = () => document.documentElement.style.setProperty('--header-height', `${header.getBoundingClientRect().height}px`);
  updateHeight();
  new ResizeObserver(updateHeight).observe(header, { box: 'border-box' });
}