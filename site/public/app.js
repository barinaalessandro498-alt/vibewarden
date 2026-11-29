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

// Lista d'attesa di Pro, senza backend: modulo esterno (es. Tally) in una nuova scheda, oppure email precompilata.
document.addEventListener('submit', (event) => {
  const form = event.target.closest('form[data-pro="waitlist"]');
  if (!form) return;
  event.preventDefault();
  const input = form.querySelector('input[type="email"]');
  const status = form.querySelector('[data-waitlist-status]');
  const email = input.value.trim();
  if (!email || !input.checkValidity()) {
    status.textContent = 'Inserisci un indirizzo email valido.';
    input.focus();
    return;
  }
  const url = form.dataset.waitlistUrl;
  if (url) {
    const target = new URL(url);
    target.searchParams.set('email', email);
    window.open(target.href, '_blank', 'noopener');
    status.textContent = 'Si è aperto il modulo di iscrizione in una nuova scheda.';
    return;
  }
  const subject = encodeURIComponent('Avvisami quando esce VibeWarden Pro');
  const body = encodeURIComponent(`Ciao, avvisatemi quando VibeWarden Pro sarà disponibile.\nLa mia email: ${email}`);
  window.location.href = `mailto:${form.dataset.waitlistEmail}?subject=${subject}&body=${body}`;
  status.textContent = 'Si è aperto il tuo programma di posta: invia il messaggio per iscriverti.';
});

document.querySelectorAll('[data-year]').forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});
