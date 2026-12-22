// The opening and closing screens: calm, large type, no bullet walls.
import { esc } from '../lib/format.js';
import { data } from '../lib/store.js';

export function renderIntro(root, ctx) {
  root.innerHTML = `<section class="screen intro" aria-labelledby="ih">
    <div class="screen-in">
      <h1 id="ih" tabindex="-1" class="screen-title">A quarter in the new world</h1>
      <div class="blocks">
        <section class="block" aria-labelledby="b1">
          <h2 id="b1">This is not day one.</h2>
          <p>It is within my first six months, and the rhythm is being established. What you will see is a typical quarter once it is running.</p>
          <p class="soft">First I will learn how you work today. What I find may change the shape of this, but not the principle.</p>
        </section>
        <section class="block" aria-labelledby="b2">
          <h2 id="b2">Discovery, alongside.</h2>
          <p>A week or two to understand your world, while the first changes start inside the team.</p>
          <ul class="lines">
            <li>Talk to people across Product, Engineering, Experience, partners and risk</li>
            <li>Look at the delivery data that already exists</li>
            <li>Look at the workflow tools and how work is structured in Azure DevOps</li>
          </ul>
        </section>
        <section class="block team" aria-labelledby="b3">
          <h2 id="b3">The team.</h2>
          <div class="org" role="group" aria-label="Three roles, joined, with the squads around them">
            <svg class="orgsvg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path d="M50 30 L22 62 M50 30 L78 62 M30 70 L70 70" />
            </svg>
            <div class="role r-head"><b>Head of Agile Delivery</b><span>Sets the rhythm and the way outcomes are measured</span></div>
            <div class="role r-mgr"><b>Agile Delivery Manager</b><span>Coaches squads, resolves dependencies and uses delivery measures to improve flow</span></div>
            <div class="role r-ana"><b>Agile Data and Tooling Analyst</b><span>Builds trusted delivery insight and improves data quality at source</span></div>
          </div>
          <div class="around" role="group" aria-label="The five journey squads, and the people we work with">
            <p class="alabel">Five journey squads</p>
            <ul class="achips">${data.squads.map((q) => `<li>${esc(q.short)}</li>`).join('')}</ul>
            <p class="awith">Product, Engineering, Experience and technology partners work alongside them.</p>
          </div>
        </section>
      </div>
      <div class="actions"><button type="button" class="btn primary huge" data-act="open" data-focus-first>Open the quarter <span aria-hidden="true">\u2192</span></button><span class="hint">Enter or 1</span></div>
    </div>
  </section>`;
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) ctx.act(b.dataset.act, { ...b.dataset }); };
}

export function renderOutro(root, ctx) {
  root.innerHTML = `<section class="screen outro" aria-labelledby="oh">
    <div class="screen-in">
      <h1 id="oh" tabindex="-1" class="screen-title">What I would focus on</h1>
      <div class="panels">
        <section class="panel3" aria-labelledby="p1">
          <h2 id="p1">Outcomes</h2>
          <p>Every piece of work traces to a key result, and we measure what moved after release instead of assuming it.</p>
          <p class="diff"><span>Different</span> Decisions rest on evidence, and carry-forward is honest.</p>
        </section>
        <section class="panel3" aria-labelledby="p2">
          <h2 id="p2">Delivery and cadence</h2>
          <p>One shared weekly rhythm across the squads, with a release decision at the end of every sprint, so shipping more often is a choice the squads can make.</p>
          <p class="diff"><span>Different</span> Smaller slices, dependencies seen early, calmer releases.</p>
        </section>
        <section class="panel3" aria-labelledby="p3">
          <h2 id="p3">Data</h2>
          <p>A trusted view of capacity, dependencies and delivery health, read from the work itself in Azure DevOps, with each squad compared to its own trend.</p>
          <p class="diff"><span>Different</span> Fewer status reports, and attention goes where the data says it is needed.</p>
        </section>
      </div>
      <p class="ailine">AI-enabled development: the practice stays the same (small slices, human judgement, clear ownership) while we measure rework, defects and flow for AI-assisted work, to learn where it really helps.</p>
      <p class="loopline">The same loop repeats each quarter, so evidence from one shapes the next.</p>
      <div class="actions"><button type="button" class="btn" data-act="back-close">\u2190 Back to the close-out</button><button type="button" class="btn" data-act="restart">Start again</button></div>
    </div>
  </section>`;
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) ctx.act(b.dataset.act, { ...b.dataset }); };
}
