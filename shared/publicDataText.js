export function publicDataText(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/https?:\/\/[^\s<>)]+|\b(?:Social\s*Club(?:\s*Plus)?|sc-cache(?:\.com)?|WordPress|BattlEye)\b/gi,
    match => /^https?:\/\//i.test(match) ? match : 'servicio de datos');
}
