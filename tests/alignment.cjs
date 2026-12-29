const assert = require('node:assert/strict');
// Check actual CSS pixel bounds in the running renderer, including the compact media queries.
module.exports = async function checkAlignment(run, name) {
  const geometry = await run(
    '(' +
      function measure() {
        const one = (s) => document.querySelector(s),
          list = (s) => [...document.querySelectorAll(s)];
        if (!one('.sidebar')) return null;
        const rect = (el) => el.getBoundingClientRect();
        const cy = (el) => rect(el).y + rect(el).height / 2;
        const range = (els, fn) => (els.length ? Math.max(...els.map(fn)) - Math.min(...els.map(fn)) : 0);
        const h = one('.heading'),
          title = one('.heading h1'),
          pick = one('.workspace-switch'),
          rail = one('[data-nav="dashboard"]');
        const alignments = {
          titleAndFolder: Math.abs(cy(title) - cy(pick)),
          titleAndActions: range([title, ...list('.heading .actions > *')], cy),
          sidebarLabels: range(list('.sidebar .nav > span.fill'), (el) => rect(el).left),
          sidebarIcons: range(
            list('.sidebar .nav > :first-child:is(img,svg,.workspace-mark)'),
            (el) => rect(el).left + rect(el).width / 2,
          ),
          previewAndName: range(list('.space-identity > .field, .mark-preview'), cy),
          pickerRows: range(list('.folder-choice button.fill .workspace-mark'), (el) => rect(el).left),
          pickerLabels: range(
            list('.folder-choice button.fill > span.fill,.popup [data-action="newWorkspace"] > span.fill'),
            (el) => rect(el).left,
          ),
          controlsRight: range(
            list(
              '.heading, .overview .toolbar, .grid,.metric-strip,.charts,.site-tools,.site-rows,.multi,.settings-pane',
            ),
            (el) => rect(el).right,
          ),
          controlsLeft: range(
            list(
              '.heading h1, .overview .toolbar, .grid,.metric-strip,.charts,.site-tools,.site-rows,.multi,.settings-pane',
            ),
            (el) => rect(el).left,
          ),
          navRow: one('.overview .toolbar .searchbox')
            ? Math.abs(cy(one('.overview .toolbar .searchbox')) - cy(rail))
            : 0,
          sideWidth: range(
            list('.side-env, .sidebar > nav .nav,.side-base .nav,.workspace-switch'),
            (el) => rect(el).right,
          ),
          cards: range(list('.space-card.tile .cover,.grid > .add-space'), (el) => rect(el).width),
          footer: Math.abs(
            rect(one('.sidebar')).bottom -
              rect(one('.side-base .nav')).bottom -
              (innerHeight <= 705 ? 8 : 12),
          ),
        };
        const uneven = Object.fromEntries(Object.entries(alignments).filter(([, v]) => v > 1));
        return {
          size: [innerWidth, innerHeight],
          title: cy(title),
          maxOffset: Math.max(...Object.values(alignments)),
          uneven,
          ruleGap: rect(one('.sidebar > .rail-rule')).top - rect(one('[data-nav="more"]')).bottom,
          popupOverhang:
            one('.sidebar .popup') && !one('.sidebar .popup [data-action="moveContainer"]')
              ? rect(one('.sidebar .popup')).right - rect(h).left
              : 0,
        };
      }.toString() +
      ')()',
  );
  if (!geometry) return;
  console.log('alignment', name, geometry.size, 'max', geometry.maxOffset, geometry.uneven);
  assert.deepEqual(geometry.uneven, {}, 'alignment ' + name);
  assert.ok(geometry.ruleGap >= 6 && geometry.ruleGap <= 9);
  assert.ok(geometry.popupOverhang <= 0);
};
