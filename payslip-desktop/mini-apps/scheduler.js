/* Synthetic recruitment timeline for DBT. No network or storage. */
(function attachScheduler(root) {
  "use strict";
  const DEFAULT_VACANCIES = Object.freeze(["Service Desk","Product Manager","Allround Medewerker Magazine"]);
  const REJECTION_PATTERN = Object.freeze([1,0,2,0]);
  const MAX_MONTHS = 24;
  const ACTION = Object.freeze({
    applied:"Applied", interview:"Interview", hired:"Hired",
    probation:"Failed probation", rejected:"Rejected"
  });

  function dateParts(input) {
    if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
      throw new TypeError("Enter a start date in YYYY-MM-DD format.");
    }
    const millis = Date.parse(input + "T00:00:00.000Z");
    if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0,10) !== input || input < "1900-01-01") {
      throw new RangeError("Enter a valid start date in 1900 or later.");
    }
    const [year,month,day] = input.split("-").map(Number);
    return {year,month,day};
  }

  function shiftedDate(start, offset, fixedDay = start.day) {
    const target = new Date(Date.UTC(start.year, start.month - 1 + offset, 1));
    const year = target.getUTCFullYear();
    const monthIndex = target.getUTCMonth();
    const maxDay = new Date(Date.UTC(year, monthIndex+1, 0)).getUTCDate();
    return new Date(Date.UTC(year, monthIndex, Math.min(fixedDay,maxDay))).toISOString().slice(0,10);
  }

  function normalizedText(value, kind) {
    if (typeof value !== "string") throw new TypeError("Enter each " + kind + " as text.");
    const label = value.trim();
    if (label.length > 200 || /[\u0000-\u001f\u007f]/.test(label)) {
      throw new RangeError("Use up to 200 characters on a single line for each " + kind + ".");
    }
    return label;
  }

  function comparisonKey(value) {
    return value.normalize("NFKC").replace(/\s+/gu," ").toLowerCase();
  }

  function unique(values, kind) {
    const seen = new Set();
    for (const value of values) {
      const key = comparisonKey(value);
      if (seen.has(key)) throw new RangeError("Duplicate " + kind + ": " + value + ".");
      seen.add(key);
    }
    return values;
  }

  function countRequiredNames(months = 12) {
    if (!Number.isInteger(months) || months < 1 || months > MAX_MONTHS) {
      throw new RangeError("Choose between 1 and 24 months.");
    }
    let count = months;
    for (let month=0; month<months; month++) count += REJECTION_PATTERN[month%REJECTION_PATTERN.length];
    return count;
  }

  function generateSchedule({startDate,months=12,names=[],vacancies=DEFAULT_VACANCIES} = {}) {
    const requiredNames = countRequiredNames(months);
    const start = dateParts(startDate);
    if ((start.year * 12 + start.month - 1) + months + 3 >= 10000*12) {
      throw new RangeError("The schedule and its follow-ups must end by 9999-12-31.");
    }
    if (!Array.isArray(vacancies) || vacancies.length !== 3) {
      throw new RangeError("Enter exactly three vacancy titles.");
    }
    const vacancyNames = unique(Array.from(vacancies, value => normalizedText(value, "vacancy")),"vacancy");
    if (vacancyNames.some(title => !title)) throw new TypeError("Give each vacancy a title.");
    if (!Array.isArray(names)) throw new TypeError("Enter a list of candidate names.");
    const candidateNames = unique(Array.from(names, value => normalizedText(value, "candidate name")).filter(Boolean),"candidate name");
    if (candidateNames.length < requiredNames) {
      const error = new RangeError("This schedule needs " + requiredNames + " different names; you entered " + candidateNames.length + ".");
      error.requiredNames = requiredNames;
      error.availableNames = candidateNames.length;
      throw error;
    }

    const events = [];
    let nextName = 0;
    let nextRejectionVacancy = 0;
    const event = (monthIndex, candidateIndex, vacancyIndex, action, effectiveDate="") => {
      const date = shiftedDate(start,monthIndex);
      events.push({
        candidateIndex,
        row:{
          month:date.slice(0,7),
          date,
          candidate:candidateNames[candidateIndex],
          vacancy:vacancyNames[vacancyIndex],
          action,
          effectiveDate,
          followUp:monthIndex >= months
        }
      });
    };

    for (let month=0; month<months; month++) {
      const advancingVacancy = month % vacancyNames.length;
      const advancingCandidate = nextName++;
      event(month,advancingCandidate,advancingVacancy,ACTION.applied);
      event(month+1,advancingCandidate,advancingVacancy,ACTION.interview);
      event(month+2,advancingCandidate,advancingVacancy,ACTION.hired);
      event(month+3,advancingCandidate,advancingVacancy,ACTION.probation,shiftedDate(start,month+4,20));

      const usedVacancies = new Set([advancingVacancy]);
      for (let n=0; n<REJECTION_PATTERN[month%REJECTION_PATTERN.length]; n++) {
        while (usedVacancies.has(nextRejectionVacancy)) nextRejectionVacancy = (nextRejectionVacancy+1)%vacancyNames.length;
        const vacancy = nextRejectionVacancy;
        nextRejectionVacancy = (vacancy+1)%vacancyNames.length;
        usedVacancies.add(vacancy);
        const candidate = nextName++;
        event(month,candidate,vacancy,ACTION.applied);
        event(month+1,candidate,vacancy,ACTION.rejected);
      }
    }

    // On the same calendar date, finish the milestones of earlier applicants first;
    // new applications then retain the order in which the user supplied their names.
    events.sort((left,right) => left.row.date < right.row.date ? -1 : left.row.date > right.row.date ? 1 : left.candidateIndex-right.candidateIndex);
    return {
      rows:events.map(entry => entry.row),
      requiredNames,
      usedNames:nextName,
      unusedNames:candidateNames.length-nextName
    };
  }

  function spreadsheetCell(value) {
    let text = String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g," ");
    // Spreadsheet clipboard parsers can interpret editable labels as formulas.
    if (/^\s*[=+\-@]/u.test(text.normalize("NFKC"))) text = "'" + text;
    return text;
  }

  function taskDetails(row) {
    switch (row?.action) {
      case ACTION.applied:
        return {activity:"Add Candidate",detail:"Create an application for this vacancy. Leave the candidate at Applied."};
      case ACTION.interview:
        return {activity:"Move one step in recruitment",detail:"Move the candidate from Applied to Interview."};
      case ACTION.hired:
        return {activity:"Hire Candidate",detail:"Move the candidate from Interview to Hired."};
      case ACTION.rejected:
        return {activity:"Reject Candidate",detail:"Move the candidate from Applied to Rejected."};
      case ACTION.probation:
        return {activity:"Record Failed Probation",detail:"Record the failed probation on the planned date. Use the Effective Exit Date as the contractual exit date."};
      default:
        throw new RangeError("Unknown recruitment activity.");
    }
  }

  function toTsv(rows) {
    const header = "Month\tPlanned Date\tActivity\tCandidate\tVacancy\tDetails\tEffective Exit Date\tFollow-up\tCompleted\tComments";
    const lines = rows.map(row => {
      const {activity,detail} = taskDetails(row);
      return [
        row.month,row.date,activity,row.candidate,row.vacancy,detail,row.effectiveDate,row.followUp?"Yes":"No","",""
      ].map(spreadsheetCell).join("\t");
    });
    return [header,...lines].join("\r\n");
  }

  const api = Object.freeze({generateSchedule,toTsv,taskDetails,DEFAULT_VACANCIES,countRequiredNames});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.NLRecruitmentScheduler = api;
})(typeof globalThis === "object" ? globalThis : undefined);
