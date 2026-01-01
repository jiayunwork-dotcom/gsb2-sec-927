// 押金和时长的文字写法。页面不引用这个模块，只有测试拿它拼期望值。
export function depositText(yuan) {
  return `${yuan} 元`;
}

export function durationText(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} 分钟`;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}
