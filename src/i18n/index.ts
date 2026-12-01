import { create } from 'zustand'
import { AR, AR_PATTERNS } from './ar'
import { AR_EXT, AR_PATTERNS_EXT } from './ar-ext'
import { FR, FR_PATTERNS } from './fr'
import { PRES_AR, PRES_AR_PATTERNS, PRES_FR, PRES_FR_PATTERNS } from './presentation'

Object.assign(AR, AR_EXT)
AR_PATTERNS.unshift(...AR_PATTERNS_EXT)
Object.assign(AR, PRES_AR)
AR_PATTERNS.unshift(...PRES_AR_PATTERNS)
Object.assign(FR, PRES_FR)
FR_PATTERNS.unshift(...PRES_FR_PATTERNS)

export type Lang = 'en' | 'fr' | 'ar'
const KEY = 'cevital-lang'

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'ar' || saved === 'en' || saved === 'fr') return saved
  } catch {
    // ignore
  }
  return navigator.language?.startsWith('ar') ? 'ar' : navigator.language?.startsWith('fr') ? 'fr' : 'en'
}

export const useLang = create<{ lang: Lang }>(() => ({ lang: initial() }))

export function getLang(): Lang {
  return useLang.getState().lang
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // ignore
  }
  applyDocument(lang)
  useLang.setState({ lang })
}

function applyDocument(lang: Lang) {
  const html = document.documentElement
  html.lang = lang
  html.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = lang === 'ar' ? 'محاكي توزيع سيفيتال · المنظومة اللوجستية' : lang === 'fr' ? 'Simulateur de distribution Cevital' : 'Cevital Distribution Simulator'
}

const cache = new Map<string, string | null>()
let cacheLang: Lang = 'en'

/** Translation of an English string in the active language, or null when none is known. */
function lookup(source: string): string | null {
  const lang = getLang()
  if (lang === 'en') return null
  if (cacheLang !== lang) {
    cache.clear()
    cacheLang = lang
  }
  const s = source.trim()
  if (!s) return null
  if (s === '→' && lang === 'ar') return '←'
  if (!/[A-Za-z]/.test(s)) return null
  if (cache.has(s)) return cache.get(s)!
  const dict = lang === 'ar' ? AR : FR
  const patterns = lang === 'ar' ? AR_PATTERNS : FR_PATTERNS
  let out: string | null = dict[s] ?? null
  if (out === null) {
    for (const [re, fn] of patterns) {
      const m = s.match(re)
      if (m) {
        const r = fn(m, part)
        // A pattern that returns its input unchanged means "not mine": keep looking.
        if (r !== s) {
          out = r
          break
        }
      }
    }
  }
  if (out === null) out = compound(s)
  if (cache.size > 8000) cache.clear()
  cache.set(s, out)
  return out
}

/** Translate a fragment, keeping it unchanged when unknown (names, codes). */
function part(s: string): string {
  return lookup(s) ?? s
}

function compound(s: string): string | null {
  // "A · B · C": translate the known parts
  if (s.includes(' · ')) {
    const parts = s.split(' · ')
    const tr = parts.map((p) => lookup(p))
    if (tr.some((x) => x !== null)) return parts.map((p, i) => tr[i] ?? p).join(' · ')
  }
  // "Label (12)"
  let m = s.match(/^(.+?) \(([\d,.]+)\)$/)
  if (m && lookup(m[1])) return `${lookup(m[1])} (${m[2]})`
  // "12 things" and "things 12"
  m = s.match(/^([−+\-]?[\d,.]+[%k]?)\s+(.+)$/)
  if (m && lookup(m[2])) return `${m[1]} ${lookup(m[2])}`
  m = s.match(/^(.+?)\s+([\d,.]+[%]?)$/)
  if (m && lookup(m[1])) return `${lookup(m[1])} ${m[2]}`
  // "Label:"
  m = s.match(/^(.+?):$/)
  if (m && lookup(m[1])) return `${lookup(m[1])}:`
  // "A, B" lists of known terms
  if (s.includes(', ')) {
    const parts = s.split(', ')
    const tr = parts.map((p) => lookup(p))
    if (tr.every((x) => x !== null)) return tr.join(getLang() === 'ar' ? '، ' : ', ')
  }
  return null
}

/** Translate for code that draws text itself (canvas labels on the globe and in 3D). */
export function t(s: string): string {
  if (getLang() === 'en') return s
  return lookup(s) ?? s
}

// ---------------------------------------------------------------- DOM translation

const ATTRS = ['placeholder', 'title', 'aria-label']
const lastText = new WeakMap<Text, string>()
const lastAttr = new WeakMap<Element, Record<string, string>>()

function skip(el: Element | null) {
  while (el) {
    if (el.getAttribute?.('translate') === 'no' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return true
    el = el.parentElement
  }
  return false
}

function translateText(node: Text) {
  const v = node.nodeValue
  if (!v || lastText.get(node) === v) return
  if (skip(node.parentElement)) return
  const out = lookup(v)
  if (out === null) return
  const lead = v.match(/^\s*/)![0]
  const trail = v.match(/\s*$/)![0]
  const next = lead + out + trail
  lastText.set(node, next)
  if (next !== v) node.nodeValue = next
}

function translateAttrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (!v) continue
    const record = lastAttr.get(el) ?? {}
    if (record[a] === v) continue
    const out = lookup(v)
    if (out === null) continue
    record[a] = out
    lastAttr.set(el, record)
    if (out !== v) el.setAttribute(a, out)
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root as Text)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  const el = root as Element
  if (skip(el)) return
  translateAttrs(el)
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let n = tw.nextNode()
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) translateText(n as Text)
    else translateAttrs(n as Element)
    n = tw.nextNode()
  }
}

let observer: MutationObserver | null = null

/**
 * Translates every rendered string in place while Arabic is active. React keeps ownership of the
 * nodes; only their text changes, so updates from React are translated again as they arrive.
 * Switching back to English remounts the interface (see App) so the original strings return.
 */
export function installDomTranslator() {
  applyDocument(getLang())
  const start = () => {
    if (observer) return
    observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'characterData') translateText(r.target as Text)
        else if (r.type === 'attributes') translateAttrs(r.target as Element)
        else r.addedNodes.forEach(walk)
      }
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
    walk(document.body)
  }
  const stop = () => {
    observer?.disconnect()
    observer = null
  }
  if (getLang() !== 'en') start()
  useLang.subscribe((s) => (s.lang !== 'en' ? start() : stop()))
}
