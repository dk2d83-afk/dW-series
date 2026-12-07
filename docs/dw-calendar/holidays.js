/* dW_Calendar 웹 — 공휴일
 * 2025~2027 은 Android 앱(HolidayData.java)의 내장 표를 그대로 쓰고,
 * 표에 없는 해는 음력 표(LUNAR)로 설날·추석·부처님오신날을 계산해 채운다.
 */
const HOLIDAYS = (() => {
  const KR = 'KR', JP = 'JP';
  const map = {};            // "YYYY-MM-DD" -> [{code,name}]
  const tableYears = new Set();
  const pad = (n) => String(n).padStart(2, '0');

  function push(iso, code, name) {
    const list = map[iso] || (map[iso] = []);
    if (!list.some((h) => h.code === code && h.name === name)) list.push({ code, name });
  }

  const TABLE = (typeof HOLIDAY_TABLE !== 'undefined') ? HOLIDAY_TABLE : {};
  for (const code of Object.keys(TABLE)) {
    for (const line of TABLE[code]) {
      const i = line.indexOf('|');
      if (i <= 0) continue;
      const iso = line.slice(0, i);
      tableYears.add(Number(iso.slice(0, 4)));
      push(iso, code, line.slice(i + 1));
    }
  }

  // 표에 없는 해의 한국 공휴일 — 고정일 + 음력 명절
  function krComputed(year) {
    const fixed = [
      [1, 1, '신정'], [3, 1, '삼일절'], [5, 5, '어린이날'], [6, 6, '현충일'],
      [8, 15, '광복절'], [10, 3, '개천절'], [10, 9, '한글날'], [12, 25, '성탄절'],
    ];
    for (const [m, d, name] of fixed) push(`${year}-${pad(m)}-${pad(d)}`, KR, name);

    const lunar = (lm, ld, leap) => {
      const s = LUNAR.solarOf(year, lm, ld, !!leap);
      return s ? LUNAR.iso(s.y, s.m, s.d) : null;
    };
    const shift = (iso, days) => {
      if (!iso) return null;
      const t = new Date(iso + 'T00:00:00');
      t.setDate(t.getDate() + days);
      return LUNAR.iso(t.getFullYear(), t.getMonth() + 1, t.getDate());
    };
    const seol = lunar(1, 1, false);
    if (seol) {
      push(shift(seol, -1), KR, '설날 연휴');
      push(seol, KR, '설날');
      push(shift(seol, 1), KR, '설날 연휴');
    }
    const buddha = lunar(4, 8, false);
    if (buddha) push(buddha, KR, '부처님오신날');
    const chuseok = lunar(8, 15, false);
    if (chuseok) {
      push(shift(chuseok, -1), KR, '추석 연휴');
      push(chuseok, KR, '추석');
      push(shift(chuseok, 1), KR, '추석 연휴');
    }
  }

  const computed = new Set();
  function ensure(year) {
    if (computed.has(year)) return;
    computed.add(year);
    if (!tableYears.has(year)) krComputed(year);
  }

  /** 그 날의 공휴일 목록 (선택한 나라만) */
  function on(year, month, day, countries) {
    ensure(year);
    const iso = `${year}-${pad(month)}-${pad(day)}`;
    const list = map[iso];
    if (!list) return [];
    return countries && countries.length ? list.filter((h) => countries.includes(h.code)) : list.slice();
  }

  function text(year, month, day, countries) {
    const list = on(year, month, day, countries);
    return list.length ? list.map((h) => h.name).join(' · ') : '';
  }

  return { on, text, KR, JP, tableYears };
})();
