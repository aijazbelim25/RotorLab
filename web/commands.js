'use strict';
globalThis.RotorCommands = (() => {
  function init({
    records,
    selectBearing,
    inspectMissed,
    workbench,
    benchmark,
    importFile,
    exportReport,
  }) {
    const $ = (id) => document.getElementById(id);
    const dialog = $('command-dialog');
    const input = $('command-query');
    const results = $('command-results');
    const bearings = [
      ...new Map(records.map((record) => [record.bearing, record])).values(),
    ].sort((a, b) => a.bearing - b.bearing);
    const commands = [
      ...bearings.map((record) => ({
        label: 'Bearing ' + String(record.bearing).padStart(2, '0'),
        detail: record.family + ' · 3 recording stages',
        kind: 'SPECIMEN',
        search: `${record.bearing} ${String(record.bearing).padStart(2, '0')} ${record.family} bearing specimen`,
        run: () => selectBearing(record.bearing),
      })),
      {
        label: 'Inspect a missed fault (I-3-1)',
        detail: 'RMS-only caught it; 7-feature missed it',
        kind: 'ACTION',
        search: 'missed fault i-3-1 disagreement rms',
        run: inspectMissed,
      },
      {
        label: 'Open benchmark',
        detail: 'Audit all held-out predictions',
        kind: 'ACTION',
        search: 'benchmark audit errors',
        run: benchmark,
      },
      {
        label: 'Import CSV',
        detail: 'Inspect a local signal',
        kind: 'ACTION',
        search: 'upload import csv local',
        run: importFile,
      },
      {
        label: 'Export report',
        detail: 'Download the current measurements',
        kind: 'ACTION',
        search: 'save export report json',
        run: exportReport,
      },
    ];
    let visible = [];
    function run(command) {
      dialog.close();
      command.run();
    }
    function render() {
      const query = input.value.toLowerCase().trim();
      visible = commands.filter((command) =>
        (command.label + ' ' + command.search).toLowerCase().includes(query),
      );
      results.replaceChildren();
      $('command-empty').hidden = visible.length > 0;
      $('command-count').textContent =
        visible.length + ' result' + (visible.length === 1 ? '' : 's');
      for (const command of visible) {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        const content = document.createElement('span');
        const label = document.createElement('strong');
        label.textContent = command.label;
        const detail = document.createElement('small');
        detail.textContent = command.detail;
        const kind = document.createElement('span');
        kind.className = 'command-kind';
        kind.textContent = command.kind;
        content.append(label, detail);
        button.append(content, kind);
        button.onclick = () => run(command);
        li.append(button);
        results.append(li);
      }
    }
    function open() {
      if (document.querySelector('dialog[open]')) return;
      input.value = '';
      render();
      dialog.showModal();
      RotorMotion.dialog(dialog);
      input.focus();
    }
    $('command-open').onclick = open;
    $('command-close').onclick = () => dialog.close();
    // Search inputs consume Escape to clear their value in Chrome. A palette
    // must dismiss on the first Escape, including when the query is nonempty.
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
    input.addEventListener('input', render);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && visible.length) {
        event.preventDefault();
        run(visible[0]);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        results.querySelector('button')?.focus();
      }
    });
    results.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const buttons = [...results.querySelectorAll('button')];
      const index =
        buttons.indexOf(document.activeElement) +
        (event.key === 'ArrowDown' ? 1 : -1);
      if (index < 0) input.focus();
      else buttons[Math.min(index, buttons.length - 1)]?.focus();
    });
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (dialog.open) dialog.close();
        else open();
        return;
      }
      const target = event.target;
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open]') ||
        target.closest('input,select,textarea,[contenteditable="true"]')
      )
        return;
      if (event.key === '1' || event.key === '2') {
        event.preventDefault();
        (event.key === '1' ? workbench : benchmark)();
      }
    });
  }
  return { init };
})();
