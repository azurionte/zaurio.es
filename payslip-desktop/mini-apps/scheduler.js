/* Synthetic, local-only scheduling for DBT's NL recruitment demo. */
(function attachScheduler(root) {
  "use strict";
  const DAY = 86400000;
  const DEFAULT_STAGES = Object.freeze(["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"]);
  const DEFAULT_VACANCIES = Object.freeze([
    Object.freeze({title:"Service Desk",counts:Object.freeze([4,3,2,1,1,1])}),
    Object.freeze({title:"Product Manager",counts:Object.freeze([3,2,2,1,0,1])}),
    Object.freeze({title:"Allround Medewerker Magazine",counts:Object.freeze([5,3,2,1,1,2])})
  ]);

  function integer(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(label + " must be a whole number between " + min + " and " + max + ".");
    }
    return value;
  }

  function dateNumber(input) {
    if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
      throw new TypeError("Enter a start date in YYYY-MM-DD format.");
    }
    const value = Date.parse(input + "T00:00:00.000Z");
    if (!Number.isFinite(value) || new Date(value).toISOString().slice(0, 10) !== input || input < "1900-01-01") {
      throw new RangeError("Enter a valid start date in 1900 or later.");
    }
    return value;
  }

  function labels(values, kind) {
    if (!Array.isArray(values)) throw new TypeError("Enter the " + kind + ".");
    integer(values.length, 1, 20, "Number of " + kind);
    const result = Array.from(values, value => {
      if (typeof value !== "string") throw new TypeError("Give each entry in " + kind + " a name.");
      const cleaned = value.trim();
      if (!cleaned || cleaned.length > 100 || /[\u0000-\u001f\u007f]/.test(cleaned)) {
        throw new TypeError("Use a name of 1–100 characters without line breaks in " + kind + ".");
      }
      return cleaned;
    });
    if (new Set(result.map(value => value.toLowerCase())).size !== result.length) {
      throw new RangeError("Use different names for " + kind + ".");
    }
    return result;
  }

  // This is a reproducible demo PRNG, not a cryptographic generator.
  function randomFrom(seed) {
    let n = 2166136261;
    for (let i = 0; i < seed.length; i++) n = Math.imul(n ^ seed.charCodeAt(i), 16777619);
    return () => {
      n = (n + 0x6d2b79f5) | 0;
      let t = Math.imul(n ^ (n >>> 15), n | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateSchedule({
    startDate,
    cycleDays,
    cycles,
    seed = "NL demo",
    vacancies = DEFAULT_VACANCIES,
    stages = DEFAULT_STAGES
  } = {}) {
    const start = dateNumber(startDate);
    const length = integer(cycleDays, 1, 366, "Days per cycle");
    const repeat = integer(cycles, 1, 52, "Number of cycles");
    if (start + (length * repeat - 1) * DAY > Date.UTC(9999, 11, 31)) {
      throw new RangeError("The schedule must end by 9999-12-31.");
    }
    const stageNames = labels(stages, "stages");
    if (!Array.isArray(vacancies)) throw new TypeError("Enter the vacancies.");
    const vacancyNames = labels(Array.from(vacancies, v => v?.title), "vacancies");
    if (!["string", "number"].includes(typeof seed) || String(seed).length > 100 || (typeof seed === "number" && !Number.isFinite(seed))) {
      throw new TypeError("Use text or a finite number of up to 100 characters for the seed.");
    }
    let perCycle = 0;
    const counts = vacancies.map(v => {
      if (!Array.isArray(v.counts) || v.counts.length !== stageNames.length) {
        throw new RangeError("Enter a candidate count for every vacancy and stage.");
      }
      // Array.from visits sparse cells, so they cannot silently become missing counts.
      return Array.from(v.counts, value => {
        perCycle += integer(value, 0, 500, "Candidates per vacancy and stage");
        return value;
      });
    });
    if (perCycle * repeat > 10000) throw new RangeError("Use a maximum of 10,000 candidates per schedule.");

    const random = randomFrom(String(seed));
    const between = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
    const isoDay = offset => new Date(start + offset * DAY).toISOString().slice(0, 10);
    const rows = [];
    for (let cycle = 1; cycle <= repeat; cycle++) {
      const firstDay = (cycle - 1) * length;
      vacancyNames.forEach((vacancy, v) => {
        stageNames.forEach((stage, s) => {
          const minLag = Math.min(s === 0 || /^applied$/i.test(stage) ? 0 : /^rejected$/i.test(stage) ? 1 : s, length - 1);
          for (let c = 1; c <= counts[v][s]; c++) {
            const stageDay = between(minLag, length - 1);
            const applicationDay = s === 0 || /^applied$/i.test(stage) ? stageDay : between(0, stageDay - minLag);
            rows.push({
              candidateId: "NL-DEMO-" + cycle + "-" + (v + 1) + "-" + (s + 1) + "-" + c,
              vacancy,
              stage,
              applicationDate: isoDay(firstDay + applicationDay),
              stageDate: isoDay(firstDay + stageDay),
              cycle
            });
          }
        });
      });
    }
    return rows;
  }

  function csvCell(value) {
    let text = String(value ?? "");
    // A configured label must remain text when opened in a spreadsheet.
    if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function toCsv(rows) {
    const fields = ["candidateId","vacancy","stage","applicationDate","stageDate","cycle"];
    const header = "Candidate ID,Vacancy,Stage,Application date,Stage date,Cycle";
    return "\uFEFF" + [header, ...rows.map(row => fields.map(field => csvCell(row[field])).join(","))].join("\r\n") + "\r\n";
  }

  const api = Object.freeze({generateSchedule,toCsv,DEFAULT_VACANCIES,DEFAULT_STAGES});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.NLRecruitmentScheduler = api;
})(typeof globalThis === "object" ? globalThis : undefined);
