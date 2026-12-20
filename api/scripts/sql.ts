/** Split a SQL script into statements (one statement per call over HTTPS and in tests). */
export function splitSql(script: string): string[] {
  const out: string[] = []
  let buf = ''
  let quote = false
  for (let i = 0; i < script.length; i++) {
    const ch = script[i]!
    if (!quote && script.startsWith('--', i)) {
      const end = script.indexOf('\n', i)
      i = end === -1 ? script.length : end - 1
      continue
    }
    if (ch === "'") quote = !quote // '' inside a string toggles twice
    if (ch === ';' && !quote) {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
    } else buf += ch
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}
