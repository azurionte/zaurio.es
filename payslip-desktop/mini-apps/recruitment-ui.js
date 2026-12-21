'use strict';

(() => {
  const get = id => document.getElementById(id);
  const engine = globalThis.NLRecruitmentScheduler;
  const form = get('settings');
  const error = get('error');
  const generate = get('generate');
  const exportButton = get('export');
  const summary = get('summary');
  const previous = get('previous');
  const next = get('next');
  const table = get('table-wrap');
  const pagination = get('pagination');
  const tbody = get('results');

  if (!engine) {
    error.textContent = 'The scheduler did not load. Close this tool and open it again from DBT.';
    return;
  }

  const PAGE_SIZE = 50;
  let rows = [];
  let page = 0;
  let exportDate = '';
  let generated = false;
  const today = new Date();
  get('start-date').value = [today.getFullYear(), String(today.getMonth()+1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');

  function labelWithInput(text, input) {
    const label = document.createElement('label');
    label.append(document.createTextNode(text), input);
    return label;
  }

  const inputs = engine.DEFAULT_VACANCIES.map((vacancy, index) => {
    const field = document.createElement('fieldset');
    field.className = 'vacancy';
    const legend = document.createElement('legend');
    legend.textContent = 'Vacancy ' + (index + 1);
    const name = document.createElement('input');
    name.type = 'text';
    name.required = true;
    name.maxLength = 100;
    name.value = vacancy.title;
    const grid = document.createElement('div');
    grid.className = 'counts';
    const counts = engine.DEFAULT_STAGES.map((stage, stageIndex) => {
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = '500';
      input.step = '1';
      input.required = true;
      input.value = String(vacancy.counts[stageIndex] ?? 0);
      grid.append(labelWithInput(stage, input));
      return input;
    });
    field.append(legend, labelWithInput('Vacancy name', name), grid);
    get('vacancies').append(field);
    return {name, counts};
  });

  function renderPage() {
    const start = page * PAGE_SIZE;
    const fragment = document.createDocumentFragment();
    for (const row of rows.slice(start, start + PAGE_SIZE)) {
      const tr = document.createElement('tr');
      for (const value of [row.cycle, row.candidateId, row.vacancy, row.stage, row.applicationDate, row.stageDate]) {
        const td = document.createElement('td');
        td.textContent = String(value);
        tr.append(td);
      }
      fragment.append(tr);
    }
    tbody.replaceChildren(fragment);
    table.hidden = rows.length === 0;
    pagination.hidden = rows.length <= PAGE_SIZE;
    previous.disabled = page === 0;
    next.disabled = start + PAGE_SIZE >= rows.length;
    get('page').textContent = rows.length ? 'Showing ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE, rows.length) + ' of ' + rows.length : '';
  }

  form.addEventListener('input', () => {
    error.textContent = '';
    if (!generated) return;
    generated = false;
    rows = [];
    page = 0;
    renderPage();
    exportButton.disabled = true;
    summary.textContent = 'Settings changed. Generate a new preview to download the updated schedule.';
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const startDate = get('start-date').value;
      const cycles = get('cycle-count').valueAsNumber;
      const cycleDays = get('cycle-days').valueAsNumber;
      rows = engine.generateSchedule({
        startDate, cycles, cycleDays, seed: get('seed').value.trim(),
        stages: [...engine.DEFAULT_STAGES],
        vacancies: inputs.map(item => ({title: item.name.value.trim(), counts: item.counts.map(input => input.valueAsNumber)}))
      });
      page = 0;
      exportDate = startDate;
      generated = true;
      error.textContent = '';
      summary.textContent = rows.length
        ? rows.length + ' fictional ' + (rows.length === 1 ? 'candidate' : 'candidates') + ' across ' + cycles + (cycles === 1 ? ' cycle.' : ' cycles.')
        : 'No candidates to show. Enter at least one candidate in a stage and generate again.';
      exportButton.disabled = rows.length === 0;
      renderPage();
    } catch (reason) {
      rows = [];
      page = 0;
      generated = false;
      renderPage();
      exportButton.disabled = true;
      summary.textContent = 'No schedule generated.';
      error.textContent = reason instanceof Error ? reason.message : 'The schedule could not be generated. Check your settings.';
    }
  });

  function changePage(delta) {
    const target = page + delta;
    if (target < 0 || target * PAGE_SIZE >= rows.length) return;
    page = target;
    renderPage();
    if (document.activeElement?.disabled) table.focus({preventScroll: true});
  }
  previous.addEventListener('click', () => changePage(-1));
  next.addEventListener('click', () => changePage(1));
  exportButton.addEventListener('click', () => {
    if (!generated || !rows.length) return;
    const url = URL.createObjectURL(new Blob([engine.toCsv(rows)], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nl-recruitment-' + exportDate + '.csv';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  generate.disabled = false;
})();
