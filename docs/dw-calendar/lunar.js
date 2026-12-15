/* dW_Calendar 웹 — 한국 음력 ↔ 양력 (Android LunarCalendar.java v1.0.31 그대로 옮김)
 * 표는 한국천문연구원(KASI) 음양력 자료 1900~2050.
 * 한 해 값 = 하위 4비트 윤달 번호(0=없음) + 그 위 13비트 달 길이(1=30일, 0=29일).
 */
const LUNAR = (() => {
  const MIN_YEAR = 1900, MAX_YEAR = 2050;
  const DATA = [
  0x16d28, 0x07520, 0x0ea50, 0x164a5, 0x064b0, 0x0a9b0, 0x15564, 0x056a0,
  0x0b590, 0x17522, 0x07520, 0x1b256, 0x0b250, 0x0a4b0, 0x129b5, 0x0aad0,
  0x056a0, 0x0b692, 0x0ba90, 0x1b527, 0x0d920, 0x0d250, 0x1a4d5, 0x09560,
  0x02b50, 0x15ad4, 0x06d40, 0x0da90, 0x1d922, 0x0e920, 0x0d266, 0x05270,
  0x0a570, 0x12b65, 0x0ada0, 0x06d40, 0x0ea93, 0x07490, 0x16937, 0x0a930,
  0x052b0, 0x0a5b6, 0x096d0, 0x0b6a0, 0x1b544, 0x0ba40, 0x0b490, 0x1a932,
  0x0a950, 0x152b7, 0x052d0, 0x0aad0, 0x156a5, 0x0db20, 0x0da40, 0x1d493,
  0x0d4a0, 0x1a958, 0x0a960, 0x05560, 0x0ab56, 0x0ad50, 0x06d20, 0x0ea54,
  0x0ea50, 0x0e4a0, 0x0c963, 0x0a9b0, 0x15567, 0x056a0, 0x0b590, 0x17525,
  0x07520, 0x07250, 0x164b4, 0x0a4b0, 0x12ab8, 0x02ad0, 0x056b0, 0x0b696,
  0x0da90, 0x0d920, 0x1b254, 0x0d250, 0x1a4da, 0x0a560, 0x02b60, 0x15ad6,
  0x06d40, 0x0da90, 0x1d925, 0x0e920, 0x0d260, 0x0a563, 0x0a570, 0x12b68,
  0x0b5a0, 0x06d40, 0x0ec95, 0x07490, 0x06930, 0x15274, 0x052b0, 0x0a5b0,
  0x155a2, 0x036a0, 0x1b557, 0x0ba40, 0x0b490, 0x1a935, 0x0a950, 0x052d0,
  0x0a5d3, 0x0aad0, 0x15aa9, 0x05d20, 0x0da50, 0x1d4a5, 0x0d4a0, 0x0a950,
  0x152d4, 0x05560, 0x0ab50, 0x15aa2, 0x06d20, 0x0ea56, 0x0ea50, 0x0e4a0,
  0x0c965, 0x0c9b0, 0x055a0, 0x0ad53, 0x0b690, 0x1752b, 0x07520, 0x0b250,
  0x164b6, 0x0a4b0, 0x04ab0, 0x055b5, 0x056d0, 0x0b690, 0x1b522, 0x0d920,
  0x1d257, 0x0d250, 0x0a4d0, 0x14ad5, 0x02b60, 0x05b50, 0x05a93,
  ];
  const BASE_DAY = Date.UTC(1900, 0, 31) / 86400000; // 1900-01-31
  const dayNum = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
  const fromNum = (n) => { const t = new Date(n * 86400000); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };

  const monthsAt = (i) => ((DATA[i] & 0xF) === 0 ? 12 : 13);
  const monthLengthAt = (i, at) => (((DATA[i] >> (4 + at)) & 1) === 1 ? 30 : 29);
  const yearDays = (i) => { let s = 0; for (let k = 0; k < monthsAt(i); k++) s += monthLengthAt(i, k); return s; };
  const START = [BASE_DAY];
  for (let i = 0; i < DATA.length; i++) START.push(START[i] + yearDays(i));

  const indexOf = (y) => (y >= MIN_YEAR && y <= MAX_YEAR ? y - MIN_YEAR : -1);
  const monthAt = (i, at) => { const leap = DATA[i] & 0xF; return (leap !== 0 && at >= leap) ? at : at + 1; };
  const leapAt = (i, at) => { const leap = DATA[i] & 0xF; return leap !== 0 && at === leap; };
  const monthIndexAt = (i, month, leap) => {
    if (month < 1 || month > 12) return -1;
    for (let k = 0; k < monthsAt(i); k++) if (monthAt(i, k) === month && leapAt(i, k) === leap) return k;
    return -1;
  };

  /** 양력 {y,m,d} → 음력 {y,m,leap,d} · 범위 밖이면 null */
  function of(y, m, d) {
    const epoch = dayNum(y, m, d);
    if (epoch < START[0] || epoch >= START[DATA.length]) return null;
    let lo = 0, hi = DATA.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >>> 1; if (START[mid] <= epoch) lo = mid; else hi = mid - 1; }
    let rem = epoch - START[lo];
    for (let i = 0; i < monthsAt(lo); i++) {
      const len = monthLengthAt(lo, i);
      if (rem < len) return { y: lo + MIN_YEAR, m: monthAt(lo, i), leap: leapAt(lo, i), d: rem + 1 };
      rem -= len;
    }
    return null;
  }

  /** 음력 → 양력 {y,m,d} · 그 달에 없는 날이면 null */
  function solarOf(ly, month, day, leap) {
    const i = indexOf(ly);
    if (i < 0) return null;
    const at = monthIndexAt(i, month, !!leap);
    if (at < 0 || day < 1 || day > monthLengthAt(i, at)) return null;
    let off = 0;
    for (let k = 0; k < at; k++) off += monthLengthAt(i, k);
    return fromNum(START[i] + off + day - 1);
  }

  /** 달력 칸 글자 `10.25` · 윤달이면 `윤4.1` */
  function label(y, m, d) { const L = of(y, m, d); return L ? (L.leap ? '윤' : '') + L.m + '.' + L.d : null; }
  const pad = (n) => String(n).padStart(2, '0');
  return { MIN_YEAR, MAX_YEAR, of, solarOf, label,
    iso: (y, m, d) => `${y}-${pad(m)}-${pad(d)}` };
})();
if (typeof module !== 'undefined') module.exports = LUNAR;
