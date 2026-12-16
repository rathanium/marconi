/** Tiny safe arithmetic evaluator (no eval): + − × ÷ and parentheses. */
export function evaluate(src: string): string {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  let i = 0
  const peek = () => s[i]
  const num = (): number => {
    if (peek() === '(') {
      i++
      const v = expr()
      i++
      return v
    }
    if (peek() === '-') {
      i++
      return -num()
    }
    const m = /^\d*\.?\d+/.exec(s.slice(i))
    if (!m) throw new Error('bad')
    i += m[0].length
    return parseFloat(m[0])
  }
  const term = (): number => {
    let v = num()
    while (peek() === '*' || peek() === '/') v = s[i++] === '*' ? v * num() : v / num()
    return v
  }
  const expr = (): number => {
    let v = term()
    while (peek() === '+' || peek() === '-') v = s[i++] === '+' ? v + term() : v - term()
    return v
  }
  try {
    if (!s) return '0'
    const v = expr()
    if (i !== s.length || !isFinite(v)) return 'Error'
    return String(+v.toFixed(10))
  } catch {
    return 'Error'
  }
}
