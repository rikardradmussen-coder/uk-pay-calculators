/* UK pay & benefits calculation library — 2026/27 tax year. Sources: gov.uk (checked 18 Dec 2026). */
(function (root) {
  const R = {
    taxYear: "2026/27",
    pa: 12570, paTaperStart: 100000,
    ruk: [[37700, 0.20], [125140, 0.40], [Infinity, 0.45]],
    sco: [[3967, 0.19], [16956, 0.20], [31092, 0.21], [62430, 0.42], [125140, 0.45], [Infinity, 0.48]],
    niPT: 12570, niUEL: 50270, niMain: 0.08, niUpper: 0.02,
    sl: { plan1: 26900, plan2: 29385, plan4: 33795, plan5: 25000 }, slRate: 0.09, pgThreshold: 21000, pgRate: 0.06,
    nmw: { "21+": 12.71, "18-20": 10.85, "under18": 8.00, "apprentice": 8.00 },
    ssp: 123.25, smpFlat: 194.32, lelWeekly: 129,
    uc: { single_u25: 338.58, single_25: 424.90, couple_u25: 528.34, couple_25: 666.97, child: 303.94, firstChildPre2017: 47.94,
          disChildLow: 164.79, disChildHigh: 514.71, lcwraHigh: 429.80, lcwraLow: 217.26, carer: 209.34,
          waHousing: 427, waNoHousing: 710, taper: 0.55, childcare1: 1071.09, childcare2: 1836.16, childcareRate: 0.85,
          capLower: 6000, capUpper: 16000, tariffPer250: 4.35 },
    sdlt: { standard: [[125000, 0], [250000, 0.02], [925000, 0.05], [1500000, 0.10], [Infinity, 0.12]],
            ftb: [[300000, 0], [500000, 0.05]], ftbMax: 500000, additional: 0.05, nonResident: 0.02 },
    vat: 0.20,
    redundancy: { weeklyCap: 751, maxYears: 20, minYears: 2, taxFreeLimit: 30000 }
  };
  const r2 = (x) => Math.round(x * 100) / 100;
  function bands(amount, table) {
    let tax = 0, prev = 0; const parts = [];
    for (const [top, rate] of table) {
      if (amount <= prev) break;
      const slice = Math.min(amount, top) - prev;
      if (slice > 0) { tax += slice * rate; parts.push({ from: prev, to: Math.min(amount, top), rate, tax: slice * rate }); }
      prev = top;
    }
    return { tax, parts };
  }
  function personalAllowance(adjustedIncome) {
    if (adjustedIncome <= R.paTaperStart) return R.pa;
    return Math.max(0, R.pa - Math.floor((adjustedIncome - R.paTaperStart) / 2));
  }
  function incomeTax(income, region) {
    const pa = personalAllowance(income);
    const taxable = Math.max(0, income - pa);
    const b = bands(taxable, region === "scotland" ? R.sco : R.ruk);
    return { pa, taxable, tax: b.tax, parts: b.parts };
  }
  function nationalInsurance(niable) {
    const main = Math.max(0, Math.min(niable, R.niUEL) - R.niPT) * R.niMain;
    const upper = Math.max(0, niable - R.niUEL) * R.niUpper;
    return main + upper;
  }
  function studentLoan(earnings, plan, pg) {
    let sl = 0, pgl = 0;
    if (plan && R.sl[plan]) sl = Math.max(0, earnings - R.sl[plan]) * R.slRate;
    if (pg) pgl = Math.max(0, earnings - R.pgThreshold) * R.pgRate;
    return { sl, pg: pgl };
  }
  /* opts: {gross, region:'ruk'|'scotland', pensionPct, pensionMethod:'sacrifice'|'netpay'|'ras', plan, pg} all annual */
  function takeHome(o) {
    const gross = Math.max(0, +o.gross || 0);
    const pct = Math.max(0, +o.pensionPct || 0) / 100;
    const pension = gross * pct;
    const m = o.pensionMethod || "sacrifice";
    const niable = m === "sacrifice" ? gross - pension : gross;
    const taxableGross = (m === "sacrifice" || m === "netpay") ? gross - pension : gross;
    const it = incomeTax(taxableGross, o.region);
    const ni = nationalInsurance(niable);
    const s = studentLoan(niable, o.plan, o.pg);
    const pensionFromNet = m === "ras" ? pension * 0.8 : pension;
    const net = gross - it.tax - ni - s.sl - s.pg - pensionFromNet;
    return { gross, pension, pensionFromNet, pa: it.pa, taxable: it.taxable, tax: it.tax, taxParts: it.parts, ni, sl: s.sl, pgl: s.pg, net,
             effectiveRate: gross ? (gross - net - pensionFromNet) / gross : 0 };
  }
  /* Universal Credit monthly estimate */
  function universalCredit(o) {
    const u = R.uc;
    const couple = !!o.couple, over25 = !!o.over25;
    let max = couple ? (over25 ? u.couple_25 : u.couple_u25) : (over25 ? u.single_25 : u.single_u25);
    const kids = Math.max(0, Math.floor(+o.children || 0));
    const childEl = kids * u.child + (kids > 0 && o.firstChildPre2017 ? u.firstChildPre2017 : 0);
    const dis = (+o.disChildLow || 0) * u.disChildLow + (+o.disChildHigh || 0) * u.disChildHigh;
    const health = o.health === "high" ? u.lcwraHigh : o.health === "low" ? u.lcwraLow : 0;
    const carer = o.carer && !(o.health === "high" || o.health === "low") ? u.carer : 0;
    const housing = Math.max(0, +o.housing || 0);
    const cc = Math.min(Math.max(0, +o.childcare || 0) * u.childcareRate, kids >= 2 ? u.childcare2 : kids === 1 ? u.childcare1 : 0);
    max += childEl + dis + health + carer + housing + cc;
    const hasWA = kids > 0 || o.health === "high" || o.health === "low" || !!o.lcw;
    const wa = hasWA ? (housing > 0 ? u.waHousing : u.waNoHousing) : 0;
    const earnings = Math.max(0, +o.earnings || 0);
    const earnDed = Math.max(0, earnings - wa) * u.taper;
    const savings = Math.max(0, +o.savings || 0);
    if (savings > u.capUpper) return { eligible: false, reason: "Savings over £16,000", max, wa, earnDed: 0, tariff: 0, other: 0, payment: 0, total: earnings };
    const tariff = savings > u.capLower ? Math.ceil((savings - u.capLower) / 250) * u.tariffPer250 : 0;
    const other = Math.max(0, +o.otherIncome || 0);
    const payment = Math.max(0, max - earnDed - tariff - other);
    return { eligible: payment > 0, max, wa, earnDed, tariff, other, payment, total: earnings + payment, parts: { childEl, dis, health, carer, housing, cc } };
  }
  function ssp(o) { // weekly AWE, qualifying days/week, days off
    const weekly = Math.min(R.ssp, 0.8 * Math.max(0, +o.awe || 0));
    const qd = Math.min(7, Math.max(1, Math.floor(+o.qdays || 5)));
    const days = Math.min(28 * qd, Math.max(0, Math.floor(+o.days || 0)));
    const daily = weekly / qd;
    return { weekly, daily, days, total: daily * days, capped: weekly === R.ssp };
  }
  function smp(awe) {
    awe = Math.max(0, +awe || 0);
    if (awe < R.lelWeekly) return { eligible: false, first6: 0, rest: 0, total: 0 };
    const w1 = awe * 0.9, w2 = Math.min(R.smpFlat, awe * 0.9);
    return { eligible: true, w1, w2, first6: w1 * 6, rest: w2 * 33, total: w1 * 6 + w2 * 33 };
  }
  function sdlt(price, type, nonRes) {
    price = Math.max(0, +price || 0);
    let table = R.sdlt.standard, note = "";
    if (type === "ftb" && price <= R.sdlt.ftbMax) table = R.sdlt.ftb.concat([[Infinity, 0.05]]);
    else if (type === "ftb") note = "Over £500,000, so first-time buyer relief does not apply; standard rates used.";
    let b = bands(price, table);
    let tax = b.tax;
    let surcharge = 0;
    if (type === "additional" && price >= 40000) surcharge += price * R.sdlt.additional;
    if (nonRes && price >= 40000) surcharge += price * R.sdlt.nonResident;
    return { tax: tax + surcharge, base: tax, surcharge, parts: b.parts, note };
  }
  function vat(amount, mode) { amount = +amount || 0; if (mode === "remove") { const net = amount / (1 + R.vat); return { net, vat: amount - net, gross: amount }; } return { net: amount, vat: amount * R.vat, gross: amount * (1 + R.vat) }; }
  function redundancy(o) {
    const r = R.redundancy;
    const age = Math.max(0, Math.floor(+o.age || 0));
    const years = Math.max(0, Math.floor(+o.years || 0));
    const grossWeekly = Math.max(0, +o.weeklyPay || 0);
    const cappedWeekly = Math.min(grossWeekly, r.weeklyCap);
    const capped = grossWeekly > r.weeklyCap;
    if (years < r.minYears) {
      return { eligible: false, reason: "You need at least 2 full years of continuous service to qualify for statutory redundancy pay.", age, years, countedYears: 0, under22: 0, mid: 0, over41: 0, weeks: 0, grossWeekly, cappedWeekly, capped, total: 0, taxFreeLimit: r.taxFreeLimit };
    }
    const countedYears = Math.min(r.maxYears, years);
    let under22 = 0, mid = 0, over41 = 0;
    for (let i = 1; i <= countedYears; i++) {
      const yAge = age - i;
      if (yAge >= 41) over41++;
      else if (yAge >= 22) mid++;
      else under22++;
    }
    const weeks = under22 * 0.5 + mid * 1 + over41 * 1.5;
    const total = r2(weeks * cappedWeekly);
    return { eligible: true, age, years, countedYears, under22, mid, over41, weeks, grossWeekly, cappedWeekly, capped, total, taxFreeLimit: r.taxFreeLimit };
  }
  const api = { R, r2, bands, personalAllowance, incomeTax, nationalInsurance, studentLoan, takeHome, universalCredit, ssp, smp, sdlt, vat, redundancy };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.UKCalc = api;
})(typeof self !== "undefined" ? self : this);
