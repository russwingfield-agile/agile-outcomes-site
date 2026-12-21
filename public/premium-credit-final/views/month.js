export function renderMonth(root, ctx) {
  root.innerHTML = '<section class="screen"><div class="screen-in"><h1 tabindex="-1" class="screen-title">Month view</h1><p>Coming in the next step.</p><button class="btn" data-act="zoom-quarter">Back to the quarter</button></div></section>';
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) ctx.act(b.dataset.act, { ...b.dataset }); };
}
