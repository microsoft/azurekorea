const controls = document.querySelector('.article-share');

if (controls) {
  const share = controls.querySelector('[data-share]');
  const copy = controls.querySelector('[data-copy-link]');
  const status = controls.querySelector('[role="status"]');
  const fallback = controls.querySelector('input');
  const url = document.querySelector('link[rel="canonical"]').href;
  const title = document.querySelector('.article-header h1').textContent;

  async function copyLink() {
    fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = '링크를 복사했습니다.';
    } catch {
      fallback.value = url;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      status.textContent = '링크를 복사할 수 없습니다. 주소를 직접 복사해 주세요.';
    }
  }

  share.addEventListener('click', async () => {
    status.textContent = '';
    fallback.hidden = true;
    if (!navigator.share) {
      await copyLink();
      return;
    }
    share.disabled = true;
    try {
      await navigator.share({ title, url });
    } catch (error) {
      if (error.name !== 'AbortError') await copyLink();
    } finally {
      share.disabled = false;
    }
  });
  copy.addEventListener('click', () => {
    status.textContent = '';
    return copyLink();
  });
  controls.hidden = false;
}