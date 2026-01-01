// 把“自 0 点起的分钟数”换成 HH:MM；负数按 0 点算，超过一天按次日算。
export function clock(minutes) {
  const safe = Math.max(0, Math.floor(minutes));
  const inDay = safe % (24 * 60);
  const hh = String(Math.floor(inDay / 60)).padStart(2, '0');
  const mm = String(inDay % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

// 现在是几点几分（分钟）。页面和测试都从这里取同一个“当前时刻”。
export function nowMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}
