'use strict';

(() => {
  const get = id => document.getElementById(id);
  const engine = globalThis.NLRecruitmentScheduler;
  const form = get('settings');
  const error = get('error');
  const generate = get('generate');
  const start = get('start-date');
  const months = get('months');
  const namesField = get('names');
  const copy = get('copy');
  const copyStatus = get('copy-status');
  const copyDetails = get('copy-details');
  const excelData = get('excel-data');
  const summary = get('summary');
  const previewHelp = get('preview-help');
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
  let revision = 0;
  let copying = false;
  const today = new Date();
  start.value = [today.getFullYear(), String(today.getMonth()+1).padStart(2, '0'), '01'].join('-');

  const titles = engine.DEFAULT_VACANCIES.map((title, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'text';
    input.required = true;
    input.maxLength = 100;
    input.value = title;
    label.append(document.createTextNode('Vacancy ' + (index + 1)), input);
    get('vacancies').append(label);
    return input;
  });

  function enteredNames() {
    return namesField.value.split(/\r\n|\n|\r/).map(line => line.trim()).filter(Boolean);
  }

  function updateNameCount() {
    const total = months.valueAsNumber;
    const entries = enteredNames();
    const available = new Set(entries.map(name => name.normalize('NFC').toLowerCase())).size;
    const noun = available === 1 ? ' unique name' : ' unique names';
    let msg = available + noun + ' entered.';
    if (Number.isInteger(total) && total >= 1 && total <= 24) {
      const needed = typeof engine.countRequiredNames === 'function' ? engine.countRequiredNames(total)
        : Array.from({length: total}, (_, index) => 1 + [1, 0, 2, 0][index % 4]).reduce((sum, n) => sum + n, 0);
      msg = available + ' of ' + needed + ' unique names entered.';
      if (available < needed) msg += ' Add ' + (needed - available) + ' more.';
    }
    if (entries.length > available) msg += ' Remove duplicate names.';
    get('names-count').textContent = msg;
  }

  function cell(tr, value, className = '') {
    const td = document.createElement('td');
    td.textContent = String(value);
    if (className) td.className = className;
    tr.append(td);
    return td;
  }

  function renderPage() {
    const first = page * PAGE_SIZE;
    const fragment = document.createDocumentFragment();
    for (const row of rows.slice(first, first + PAGE_SIZE)) {
      const tr = document.createElement('tr');
      cell(tr, row.month, 'day');
      cell(tr, row.date, 'day');
      const task = engine.taskDetails(row);
      const action = document.createElement('span');
      action.className = 'badge badge-' + row.action.toLowerCase().replace(/[^a-z]+/g, '-');
      action.textContent = task.activity;
      cell(tr, '').append(action);
      cell(tr, row.candidate);
      cell(tr, row.vacancy);
      cell(tr, task.detail);
      cell(tr, row.effectiveDate || '—', row.effectiveDate ? 'day' : 'empty');
      cell(tr, row.followUp ? 'After period' : '—', row.followUp ? 'follow-up' : 'empty');
      cell(tr, '');
      cell(tr, '');
      fragment.append(tr);
    }
    tbody.replaceChildren(fragment);
    table.hidden = rows.length === 0;
    previewHelp.hidden = table.hidden;
    pagination.hidden = rows.length <= PAGE_SIZE;
    previous.disabled = page === 0;
    next.disabled = first + PAGE_SIZE >= rows.length;
    get('page').textContent = rows.length ? 'Showing ' + (first + 1) + '–' + Math.min(first + PAGE_SIZE, rows.length) + ' of ' + rows.length : '';
  }

  function clearResults() {
    revision++;
    rows = [];
    page = 0;
    excelData.value = '';
    copy.disabled = true;
    copyDetails.hidden = true;
    copyDetails.open = false;
    copyStatus.textContent = '';
    renderPage();
  }

  form.addEventListener('input', () => {
    error.textContent = '';
    if (rows.length) {
      clearResults();
      summary.textContent = 'Settings changed. Generate a new schedule before copying.';
    }
    updateNameCount();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    clearResults();
    try {
      if (/\t/.test(namesField.value)) throw new Error('Paste just one Excel column, or put one name on each line.');
      const names = enteredNames();
      if (new Set(names.map(name => name.normalize('NFC').toLowerCase())).size !== names.length) {
        throw new Error('A name appears more than once. Use a different name for each demo candidate.');
      }
      const result = engine.generateSchedule({
        startDate: start.value, months: months.valueAsNumber, names,
        vacancies: titles.map(input => input.value.trim())
      });
      rows = result.rows;
      excelData.value = engine.toTsv(rows);
      const later = rows.filter(row => row.followUp).length;
      summary.textContent = rows.length + ' planned tasks for ' + result.usedNames + (result.usedNames === 1 ? ' candidate.' : ' candidates.')
        + (later ? ' ' + later + (later === 1 ? ' follow-up falls' : ' follow-ups fall') + ' after the selected period.' : '')
        + (result.unusedNames ? ' ' + result.unusedNames + (result.unusedNames === 1 ? ' name was not used.' : ' names were not used.') : '');
      error.textContent = '';
      copy.disabled = copying || rows.length === 0;
      copyDetails.hidden = rows.length === 0;
      renderPage();
    } catch (reason) {
      clearResults();
      summary.textContent = 'No schedule generated.';
      error.textContent = Number.isInteger(reason?.requiredNames) && Number.isInteger(reason?.availableNames)
        ? 'This schedule needs ' + reason.requiredNames + ' unique names. You entered ' + reason.availableNames + '. Add the missing names and try again.'
        : reason instanceof Error ? reason.message : 'The schedule could not be generated. Check your settings.';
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

  function selectAll() {
    copyDetails.open = true;
    excelData.focus();
    excelData.select();
  }
  get('select-data').addEventListener('click', () => {
    selectAll();
    copyStatus.textContent = 'Rows selected. Press Ctrl+C, then paste into cell A1 in Excel.';
  });
  copy.addEventListener('click', async () => {
    if (copying || !rows.length) return;
    const submitted = revision;
    copying = true;
    copy.disabled = true;
    copyStatus.textContent = '';
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error();
      await navigator.clipboard.writeText(excelData.value);
      if (submitted === revision) copyStatus.textContent = 'Copied. Paste into cell A1 in Excel.';
    } catch {
      if (submitted === revision) {
        selectAll();
        copyStatus.textContent = 'Automatic copying is unavailable. The rows are selected: press Ctrl+C, then paste into cell A1 in Excel.';
      }
    } finally {
      copying = false;
      copy.disabled = rows.length === 0;
    }
  });

  updateNameCount();
  generate.disabled = false;
})();
