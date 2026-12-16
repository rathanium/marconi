import { evaluate } from './evaluate'

/**
 * A basic offline "AI assistant" used as a disguise. It runs entirely on the device:
 * no API key, no cost, nothing sent anywhere.
 */
const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'I told my phone a joke about Wi-Fi. It didn’t get the connection.',
  'Why did the scarecrow win an award? He was outstanding in his field.',
  'What do you call a fake noodle? An impasta.',
]
const TIPS = [
  'Drinking a glass of water first thing in the morning helps you feel more awake.',
  'Try the 2-minute rule: if a task takes less than two minutes, do it now.',
  'A 10-minute walk after meals can help with energy and digestion.',
  'Writing down three things you’re grateful for each night can improve sleep.',
]
const FALLBACK = [
  'Interesting question! Could you tell me a bit more?',
  'I’m still learning about that. Want a quick tip, a joke, or help with some maths instead?',
  'Hmm, I’m not sure. Try asking me about the time, a calculation, or a word definition.',
  'Good thought. Can you rephrase that so I can help better?',
]
const WORDS: Record<string, string> = {
  serendipity: 'Finding something good without looking for it.',
  ephemeral: 'Lasting for a very short time.',
  resilient: 'Able to recover quickly from difficulties.',
  ubiquitous: 'Present, appearing, or found everywhere.',
  candid: 'Truthful and straightforward; frank.',
}
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

export function botReply(input: string): string {
  const q = input.trim().toLowerCase()
  if (!q) return 'Ask me anything!'
  if (/^(hi|hello|hey|hii+|namaste|yo)\b/.test(q)) return 'Hi there! 👋 How can I help you today?'
  if (/how are you/.test(q)) return 'I’m doing great, thanks for asking! What can I do for you?'
  if (/\b(thank|thanks|thx)\b/.test(q)) return 'You’re welcome! 😊'
  if (/\b(time)\b/.test(q)) return `It’s ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
  if (/\b(date|day|today)\b/.test(q))
    return `Today is ${new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`
  if (/\bjoke\b/.test(q)) return pick(JOKES)
  if (/\b(tip|advice|motivat)/.test(q)) return pick(TIPS)
  if (/who are you|your name|what are you/.test(q)) return 'I’m your personal assistant. I can do maths, tell the time, define words, share tips and jokes.'
  if (/\bhelp\b|what can you do/.test(q))
    return 'Try: “what time is it”, “12 * 7 + 3”, “define resilient”, “tell me a joke”, “give me a tip”, or “convert 5 km to miles”.'
  const def = /define (\w+)|meaning of (\w+)/.exec(q)
  if (def) {
    const w = def[1] ?? def[2]
    return WORDS[w] ? `${w}: ${WORDS[w]}` : `I don’t have a definition for “${w}” offline yet.`
  }
  const conv = /([\d.]+)\s*(km|kilometers?|miles?|kg|kilograms?|lbs?|pounds?|c|celsius|f|fahrenheit)\s*(?:to|in)\s*(\w+)/.exec(q)
  if (conv) {
    const n = parseFloat(conv[1])
    const u = conv[2]
    if (u.startsWith('k') && u !== 'kg' && !u.startsWith('kilog')) return `${n} km is about ${(n * 0.621371).toFixed(2)} miles.`
    if (u.startsWith('mile')) return `${n} miles is about ${(n * 1.60934).toFixed(2)} km.`
    if (u === 'kg' || u.startsWith('kilog')) return `${n} kg is about ${(n * 2.20462).toFixed(2)} lb.`
    if (u.startsWith('lb') || u.startsWith('pound')) return `${n} lb is about ${(n / 2.20462).toFixed(2)} kg.`
    if (u === 'c' || u === 'celsius') return `${n}°C is ${((n * 9) / 5 + 32).toFixed(1)}°F.`
    if (u === 'f' || u === 'fahrenheit') return `${n}°F is ${(((n - 32) * 5) / 9).toFixed(1)}°C.`
  }
  const math = q.replace(/what is|what's|calculate|=|\?/g, '').replace(/\*/g, '×').replace(/\//g, '÷').replace(/x/g, '×').replace(/-/g, '−').replace(/\s/g, '')
  if (/^[\d.()+×÷−]+$/.test(math) && /\d/.test(math)) {
    const r = evaluate(math)
    if (r !== 'Error') return `That’s ${r}.`
  }
  return pick(FALLBACK)
}
