export function renderSprint(root, ctx) { renderStub(root, ctx); }
function renderStub(root, ctx) {
  root.innerHTML = '<section class="screen"><div class="screen-in"><h1 tabindex="-1" class="screen-title">Sprint view</h1><p>Coming in a later step.</p><button class="btn" data-act="zoom-month">Back to the month</button></div></section>';
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) ctx.act(b.dataset.act, { ...b.dataset }); };
}
