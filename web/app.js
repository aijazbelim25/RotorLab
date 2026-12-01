'use strict';
(() => {
  const $ = (id) => document.getElementById(id),
    txt = (id, value) => {
      $(id).textContent = value;
    };
  const { records, bench } = JSON.parse($('payload').textContent);
  const stages = ['Healthy', 'Developing', 'Faulty'],
    names = [
      'RMS amplitude',
      'Crest factor',
      'Pearson kurtosis',
      '0–1 kHz energy',
      '1–4 kHz energy',
      '4–10 kHz energy',
      '10–21 kHz energy',
    ];
  const nice = (x, n = 2) =>
      x.toLocaleString('en-US', { maximumFractionDigits: n }),
    pct = (x) => (100 * x).toFixed(1) + '%';
  const call = (l) => (l === 'flag' ? 'Review' : 'Baseline-like'),
    pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
  const t = (tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
  };
  const bearings = [...new Set(records.map((x) => x.bearing))].sort(
      (a, b) => a - b,
    ),
    cache = new Map();
  for (const b of bearings)
    $('bearing').add(
      new Option('Bearing ' + String(b).padStart(2, '0'), String(b)),
    );
  let live,
    ref,
    pred = null,
    mode = 'time',
    zoom = false,
    external = null;
  function entry(rec) {
    if (!cache.has(rec.id)) {
      const raw = atob(rec.data),
        bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const view = new DataView(bytes.buffer);
      const samples = Float64Array.from({ length: rec.sampleCount }, (_, i) =>
        view.getFloat32(4 * i, true),
      );
      cache.set(rec.id, {
        record: rec,
        samples,
        result: RotorSignal.analyze(samples, rec.rate),
      });
    }
    return cache.get(rec.id);
  }
  function displayNumber(id, value, unit) {
    const el = $(id);
    el.replaceChildren(document.createTextNode(value));
    if (unit) el.append(' ', t('small', unit));
  }
  function syncUrl(hashId) {
    try {
      const target = '#' + hashId;
      if (location.hash !== target) history.replaceState(null, '', target);
    } catch (_) {}
  }
  function choose(b, stage, updateUrl = true) {
    const rec = records.find((r) => r.bearing === b && r.stage === stage);
    if (!rec) return;
    live = entry(rec);
    ref =
      stage === 0
        ? null
        : entry(records.find((r) => r.bearing === b && r.stage === 0));
    pred = RotorModel.predict(bench.folds[String(b)], live.result.features);
    $('bearing').value = String(b);
    zoom = false;
    if (updateUrl && $('bench-view').hidden) syncUrl(rec.id);
    render();
  }
  function draw() {
    if (live && !$('work-view').hidden)
      RotorPlot.draw(
        $('plot'),
        live,
        $('overlay').checked ? ref : null,
        mode,
        zoom,
      );
  }
  function chart() {
    const r = live.result,
      rec = live.record,
      freq = mode === 'freq';
    pressed($('freq-mode'), freq);
    pressed($('time-mode'), !freq);
    $('overlay-label').hidden = !ref;
    txt('chart-title', freq ? 'Power spectrum' : 'Acceleration waveform');
    txt(
      'scale-meta',
      freq
        ? nice(r.binHz, 2) + ' Hz / bin'
        : nice(rec.rate / 1000, 3) + ' kHz sampling',
    );
    txt(
      'chart-note',
      freq
        ? `Welch PSD · ${r.fftSize.toLocaleString('en-US')}-point Hann · ${r.frames} frame${r.frames === 1 ? '' : 's'}`
        : `${nice(rec.sampleCount)} samples · DC removed`,
    );
    txt('span-toggle', zoom ? 'Zoom out −' : 'Zoom in ＋');
    $('plot').setAttribute(
      'aria-label',
      freq
        ? 'Power spectral density against frequency; numerical peak below'
        : 'Mean-centered acceleration against time; numerical summary below',
    );
    draw();
    RotorMotion.acquire();
  }
  function render() {
    const rec = live.record,
      r = live.result,
      own = !pred;
    for (const btn of $('stages').querySelectorAll('button')) {
      btn.disabled = own;
      pressed(btn, !own && Number(btn.dataset.stage) === rec.stage);
    }
    txt('source-name', own ? 'Local CSV file' : 'Ottawa bearing rig');
    document.querySelector('.source-detail').textContent = own
      ? 'External signal. Measurements only.'
      : 'Real recordings. On-device analysis.';
    txt('record-id', rec.id);
    txt(
      'ground-truth',
      own
        ? 'Unknown'
        : rec.stage
          ? `${stages[rec.stage]} · ${rec.family === 'Inner' || rec.family === 'Outer' ? rec.family.toLowerCase() + ' race' : rec.family.toLowerCase()}`
          : 'Healthy reference',
    );
    txt(
      'capture-meta',
      `${nice(rec.rate)} Hz · ${nice(rec.sampleCount / rec.rate, 3)} s`,
    );
    txt(
      'decision',
      own
        ? 'Not scored'
        : pred.label === 'flag'
          ? 'Flag for review'
          : 'Baseline-like',
    );
    $('decision').dataset.label = pred?.label || 'none';
    $('drivers').replaceChildren();
    const rmsRow = own ? null : bench.rows.find((x) => x.id === rec.id);
    const fmtSigned = (v) => (v > 0 ? '+' : '') + v.toFixed(2);
    $('evidence-axis').hidden = own;
    document.querySelector('.evidence-note').hidden = own;
    $('rms-call').hidden = own;
    $('net-margin').hidden = own;
    txt(
      'rms-call',
      own ? '' : `RMS-only call: ${call(rmsRow.baselinePredicted)}`,
    );
    const disagrees = !own && pred.label !== rmsRow.baselinePredicted;
    $('disagreement-badge').hidden = !disagrees;
    if (disagrees) {
      const missedBySeven =
        rmsRow.actual === 'flag' &&
        pred.label === 'baseline' &&
        rmsRow.baselinePredicted === 'flag';
      txt(
        'disagreement-badge',
        missedBySeven
          ? 'Models disagree · RMS-only caught this fault'
          : 'Models disagree · 7-feature vs RMS-only',
      );
    }
    if (own) {
      txt(
        'explanation',
        r.flat
          ? 'Flat signal: there is no measurable AC vibration in this file.'
          : 'Signal measurements only. The model was evaluated on the Ottawa rig, not on this sensor.',
      );
      $('drivers').append(t('li', 'No model evidence for external data.'));
    } else {
      const truth = rec.stage === 0 ? 'baseline' : 'flag';
      const outcome =
        truth === pred.label
          ? 'Matches the source stage.'
          : truth === 'flag'
            ? 'Missed fault: the source stage is ' +
              stages[rec.stage].toLowerCase() +
              '.'
            : 'False alarm: the source stage is healthy.';
      txt(
        'explanation',
        `${outcome} Bearing ${rec.bearing} was excluded from training.`,
      );
      const drivers = pred.contributions
        .map((v, i) => ({ v, i }))
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
      const largest = Math.max(...drivers.map(({ v }) => Math.abs(v)), 1e-12);
      for (const { v, i } of drivers) {
        const row = t('li', '');
        row.append(t('span', names[i]));
        const tag = t('small', fmtSigned(v));
        tag.title =
          'Signed evidence: positive favors review; negative favors baseline';
        row.append(tag);
        const track = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'svg',
        );
        track.setAttribute('class', 'driver-track');
        track.setAttribute('viewBox', '0 0 200 4');
        track.setAttribute('preserveAspectRatio', 'none');
        track.setAttribute('aria-hidden', 'true');
        const fill = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'rect',
        );
        const width = (100 * Math.abs(v)) / largest;
        fill.setAttribute('x', String(v >= 0 ? 100 : 100 - width));
        fill.setAttribute('y', '0');
        fill.setAttribute('width', String(width));
        fill.setAttribute('height', '4');
        fill.setAttribute('fill', v >= 0 ? '#E5A952' : '#2EE59D');
        const zero = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'line',
        );
        for (const [key, value] of Object.entries({
          x1: 100,
          x2: 100,
          y1: 0,
          y2: 4,
          stroke: '#3F3F46',
          'stroke-width': 1,
        }))
          zero.setAttribute(key, String(value));
        track.append(fill, zero);
        row.append(track);
        $('drivers').append(row);
      }
      txt(
        'net-margin',
        `Net 7-feature margin: ${fmtSigned(pred.margin)} · RMS-only margin: ${fmtSigned(rmsRow.baselineMargin)}`,
      );
    }
    displayNumber('rms-value', nice(r.rms), 'm/s²');
    displayNumber('crest-value', r.flat ? '—' : nice(r.crest), '');
    displayNumber('kurt-value', r.flat ? '—' : nice(r.kurtosis), '');
    displayNumber(
      'peak-value',
      r.peakHz === null ? '—' : nice(r.peakHz),
      r.peakHz === null ? '' : 'Hz',
    );
    txt(
      'measurement-note',
      own
        ? 'Acceleration units assume the source CSV is in m/s².'
        : `Measured ${nice(rec.startSample / rec.rate, 3)} s into the source recording. Reported speed: ${nice(rec.rpm)} rpm.`,
    );
    txt('announcement', `Inspecting ${rec.id}. ${$('decision').textContent}.`);
    RotorMotion.setState(own ? 1 : rec.stage);
    chart();
    RotorMotion.refresh();
  }
  function ledger() {
    const filter = $('ledger-filter').value,
      rows = bench.rows.filter(
        (r) =>
          filter === 'all' ||
          (r.actual !== r.predicted &&
            (filter === 'errors' ||
              (filter === 'missed'
                ? r.actual === 'flag'
                : r.actual === 'baseline'))),
      );
    $('ledger').replaceChildren();
    txt('ledger-count', `${rows.length} of ${bench.rows.length} recordings`);
    const frag = document.createDocumentFragment();
    for (const r of rows) {
      const tr = document.createElement('tr'),
        correct = r.actual === r.predicted,
        result = correct
          ? 'Match'
          : r.actual === 'flag'
            ? 'Missed fault'
            : 'False alarm';
      for (const v of [
        r.id,
        String(r.bearing).padStart(2, '0'),
        stages[r.stage],
        call(r.predicted),
        result,
      ])
        tr.append(t('td', v));
      if (!correct) tr.lastChild.className = 'error';
      const td = t('td', ''),
        btn = t('button', 'Inspect ↗');
      btn.setAttribute('aria-label', `Inspect ${r.id}`);
      btn.onclick = () => {
        switchTo(false);
        choose(r.bearing, r.stage);
        $('work-title').focus({ preventScroll: true });
      };
      td.append(btn);
      tr.append(td);
      frag.append(tr);
    }
    $('ledger').append(frag);
  }
  function switchTo(isBench) {
    $('work-view').hidden = isBench;
    $('bench-view').hidden = !isBench;
    pressed($('nav-bench'), isBench);
    pressed($('nav-work'), !isBench);
    if (isBench) {
      syncUrl('bench');
      ledger();
      $('bench-title').focus({ preventScroll: true });
    } else {
      if (live && pred) syncUrl(live.record.id);
      draw();
      $('work-title').focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
    RotorMotion.enter($(isBench ? 'bench-view' : 'work-view'));
  }
  function report() {
    const { record: rec, result: r } = live;
    const { data, ...meta } = rec;
    const out = {
      schema: 1,
      application: 'RotorLab',
      source: pred
        ? 'UORED-VAFCLS v5 | DOI 10.17632/y2px5tg92h.5 | CC BY 4.0 | Mert Sehri & Patrick Dumond; float32 mirror by BrainChip; excerpt by RotorLab'
        : 'Local CSV; units supplied by user',
      recording: meta,
      units: { acceleration: 'm/s²', frequency: 'Hz' },
      measurements: {
        rms: r.rms,
        crest: r.flat ? null : r.crest,
        kurtosis: r.flat ? null : r.kurtosis,
        peakHz: r.peakHz,
        binHz: r.binHz,
        fftSize: r.fftSize,
        frames: r.frames,
        powerFractions: r.bands,
      },
      prediction: pred
        ? {
            ...pred,
            featureNames: bench.featureNames,
            heldOutBearing: rec.bearing,
            method:
              'seven-feature nearest centroid; positive margin favors review, not probability',
          }
        : null,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download =
      'RotorLab-' +
      rec.id.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) +
      '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    txt('announcement', 'JSON report exported.');
  }
  $('work-title').tabIndex = $('bench-title').tabIndex = -1;
  $('bearing').onchange = (e) => {
    if (e.target.value === 'local') {
      if (external) {
        live = external;
        ref = pred = null;
        zoom = false;
        render();
      }
    } else choose(Number(e.target.value), live.record.stage ?? 2);
  };
  for (const btn of $('stages').querySelectorAll('button'))
    btn.onclick = () =>
      choose(Number($('bearing').value), Number(btn.dataset.stage));
  $('time-mode').onclick = () => {
    mode = 'time';
    zoom = false;
    chart();
  };
  $('freq-mode').onclick = () => {
    mode = 'freq';
    zoom = false;
    chart();
  };
  $('span-toggle').onclick = () => {
    zoom = !zoom;
    chart();
  };
  $('overlay').onchange = draw;
  $('scan-toggle').onclick = () => {
    const on = $('scan-toggle').getAttribute('aria-pressed') !== 'true';
    pressed($('scan-toggle'), on);
    RotorPlot.setSweep(on, $('plot'));
  };
  function inspectMissedFault() {
    switchTo(false);
    choose(3, 1);
    const readout = document.querySelector('.readout');
    if (readout) {
      readout.classList.remove('is-highlighted');
      void readout.offsetWidth;
      readout.classList.add('is-highlighted');
    }
    $('work-title').focus({ preventScroll: true });
  }
  $('inspect-missed').onclick = inspectMissedFault;
  $('bench-inspect-missed').onclick = inspectMissedFault;
  $('go-benchmark').onclick = $('nav-bench').onclick = () => switchTo(true);
  $('back-work').onclick = $('nav-work').onclick = () => switchTo(false);
  $('ledger-filter').onchange = ledger;
  $('export-report').onclick = report;
  $('import-open').onclick = () => {
    txt('import-error', '');
    $('import-dialog').showModal();
    RotorMotion.dialog($('import-dialog'));
  };
  $('cancel-import').onclick = () => $('import-dialog').close();
  $('import-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const file = $('csv-file').files[0],
      action = $('load-csv');
    action.disabled = true;
    try {
      if (!file) throw Error('Choose a CSV file first.');
      if (file.size > 2 * 1024 * 1024)
        throw Error('This file exceeds the 2 MiB limit.');
      const data = RotorImport.parseCSV(await file.text(), $('rate').value),
        result = RotorSignal.analyze(data.samples, data.rate);
      if (!$('import-dialog').open) return;
      external = {
        record: {
          id: file.name,
          rate: data.rate,
          sampleCount: data.samples.length,
        },
        samples: data.samples,
        result,
      };
      if (![...$('bearing').options].some((o) => o.value === 'local'))
        $('bearing').add(new Option('Imported CSV', 'local'));
      $('bearing').value = 'local';
      live = external;
      ref = pred = null;
      mode = 'time';
      zoom = false;
      render();
      $('import-dialog').close();
    } catch (e) {
      txt('import-error', e.message);
    } finally {
      action.disabled = false;
    }
  };
  // Real benchmark values. A shared 0–100% axis keeps the weaker model honest.
  function comparisonChart() {
    const svg = $('accuracy-chart');
    const ns = 'http://www.w3.org/2000/svg';
    const add = (tag, attributes, label) => {
      const el = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attributes))
        el.setAttribute(key, String(value));
      if (label !== undefined) el.textContent = label;
      svg.append(el);
      return el;
    };
    svg.replaceChildren();
    add(
      'title',
      {},
      `Balanced accuracy: seven features ${pct(bench.metrics.balancedAccuracy)}, RMS only ${pct(bench.baseline.balancedAccuracy)}. Same held-out bearings.`,
    );
    for (const fraction of [0, 0.5, 1]) {
      const x = 82 + 177 * fraction;
      add('line', {
        x1: x,
        x2: x,
        y1: 18,
        y2: 90,
        class: 'axis-line',
        opacity: fraction === 0 ? 1 : 0.5,
      });
      add(
        'text',
        {
          x,
          y: 113,
          'text-anchor':
            fraction === 0 ? 'start' : fraction === 1 ? 'end' : 'middle',
        },
        `${fraction * 100}%`,
      );
    }
    [
      {
        id: 'features',
        label: '7 features',
        value: bench.metrics.balancedAccuracy,
        color: '#E5A952',
      },
      {
        id: 'rms',
        label: 'RMS only',
        value: bench.baseline.balancedAccuracy,
        color: '#2EE59D',
      },
    ].forEach((row, index) => {
      const y = 29 + index * 39;
      add('text', { x: 0, y: y + 10 }, row.label);
      const rect = add('rect', {
        x: 82,
        y,
        width: row.value * 177,
        height: 12,
        rx: 2,
        fill: row.color,
        'data-model': row.id,
        'data-value': row.value,
      });
      const title = document.createElementNS(ns, 'title');
      title.textContent = row.label + ': ' + pct(row.value);
      rect.append(title);
      add('text', { x: 319, y: y + 10, 'text-anchor': 'end' }, pct(row.value));
    });
  }
  comparisonChart();
  const m = bench.metrics;
  txt('ba', pct(m.balancedAccuracy));
  txt(
    'rms-bench',
    `RMS-only baseline: ${pct(bench.baseline.balancedAccuracy)}`,
  );
  for (const id of ['tn', 'fp', 'fn', 'tp']) txt(id, String(m[id]));
  txt(
    'protocol-text',
    `${bearings.length} physical bearings, ${bench.rows.length} recordings. Each fold trains on the other ${bearings.length - 1} bearings. Healthy is the negative class; both later stages are positive.`,
  );
  txt(
    'quality',
    `Fault sensitivity ${pct(m.sensitivity)} · healthy specificity ${pct(m.specificity)}. The RMS-only baseline scored higher on these same folds.`,
  );
  function parseLink() {
    const params = new URLSearchParams(location.search);
    const hash = location.hash.replace(/^#/, '');
    const hashParams = hash.includes('=') ? new URLSearchParams(hash) : null;
    const view = params.get('view') || hashParams?.get('view') || (hash === 'bench' ? 'bench' : '');
    const specId = (params.get('specimen') || hashParams?.get('specimen') || (!hashParams && hash !== 'bench' ? hash : '')).trim();
    const rec = specId ? records.find((r) => r.id.toLowerCase() === specId.toLowerCase()) : null;
    return { view, rec };
  }
  new ResizeObserver(draw).observe($('plot'));
  const initial = parseLink();
  if (initial.rec) choose(initial.rec.bearing, initial.rec.stage, false);
  else choose(3, 1, false);
  if (initial.view === 'bench') switchTo(true);
  window.addEventListener('hashchange', () => {
    const linked = parseLink();
    if (linked.view === 'bench') switchTo(true);
    else if (linked.rec) {
      if (!$('bench-view').hidden) switchTo(false);
      choose(linked.rec.bearing, linked.rec.stage, false);
    }
  });
  RotorMotion.init();
  RotorCommands.init({
    records,
    selectBearing: (b) => {
      switchTo(false);
      choose(b, live.record.stage ?? 2);
      $('bearing').focus({ preventScroll: true });
    },
    inspectMissed: inspectMissedFault,
    workbench: () => switchTo(false),
    benchmark: () => switchTo(true),
    importFile: () => $('import-open').click(),
    exportReport: report,
  });
})();
