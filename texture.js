(() => {
  const drawMarbling = (root) => {
    root.querySelectorAll('.horse:not([data-marbled])').forEach((horse) => {
      horse.dataset.marbled = 'true';
      horse.insertAdjacentHTML('beforeend', `
        <path class="horse-marble-lines" d="M57 59c19-9 45-8 76 6M56 69c24-7 50-2 81 9M68 81c18-5 33-3 51 5" />
        <path class="horse-marble-lines secondary" d="M64 54c18 1 29 6 48 1M75 91c10-5 23-3 36 2" />
      `);
    });
  };

  const field = document.getElementById('field');
  const observer = new MutationObserver(() => drawMarbling(field));
  observer.observe(field, { childList: true });
  drawMarbling(field);
})();
