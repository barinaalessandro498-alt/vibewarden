// Unico script del sito: copia del comando, riavvio della demo, anno nel footer. Nessun tracciamento.
document.addEventListener('click', (event) => {
  const copy = event.target.closest('[data-copy]');
  if (copy) {
    const text = document.getElementById(copy.getAttribute('data-copy'))?.textContent ?? '';
    const done = (label) => {
      const original = copy.textContent;
      copy.textContent = label;
      setTimeout(() => { copy.textContent = original; }, 2000);
    };
    navigator.clipboard?.writeText(text).then(() => done('Copiato'), () => done('Premi Ctrl+C'));
  }
  if (event.target.closest('#replay')) {
    const terminal = document.getElementById('terminal');
    if (!terminal) return;
    // Clonare il nodo fa ripartire le animazioni CSS.
    terminal.replaceWith(terminal.cloneNode(true));
  }
});

document.querySelectorAll('[data-year]').forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});
