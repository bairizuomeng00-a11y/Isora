(async () => {
  if (document.title !== 'Local QA') return;
  let value = location.pathname.slice(1);
  if (['A', 'B'].includes(value)) await chrome.storage.local.set({ value });
  document.documentElement.dataset.ext = (await chrome.storage.local.get('value')).value || '-';
})();
