try { const t = localStorage.getItem('pigeon-theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* private mode */ }
