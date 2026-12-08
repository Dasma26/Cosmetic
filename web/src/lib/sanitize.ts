/**
 * Nettoyage du HTML saisi dans l'administration (descriptions produits, pages, mentions légales…)
 * par liste blanche : seules des balises et des attributs de mise en forme connus sont gardés,
 * tout le reste est retiré ou affiché comme du texte. Aucun script, gestionnaire d'événement
 * (onclick, onerror…), lien « javascript: », iframe ou formulaire ne peut passer.
 * Identique côté serveur et côté navigateur (pas de décalage d'hydratation), sans dépendance.
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'sub', 'sup', 'span', 'div',
  'ul', 'ol', 'li', 'blockquote', 'code', 'pre',
  'a', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
]);
const VOID_TAGS = new Set(['br', 'hr', 'img']);
/** Balises dont le contenu entier disparaît (pas seulement la balise) */
const DROP_WITH_CONTENT = /<\s*(script|style|iframe|object|embed|noscript|template|svg|math|textarea|select|form|frame|frameset)\b[\s\S]*?<\s*\/\s*\1\s*>/gi;

const GLOBAL_ATTRS = new Set(['class', 'title', 'style', 'dir', 'lang']);
const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading']),
  td: new Set(['colspan', 'rowspan', 'align']),
  th: new Set(['colspan', 'rowspan', 'align', 'scope']),
  ol: new Set(['start', 'type']),
};

const escapeText = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => s.replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Décode les entités qui servent à masquer « javascript: » (jav&#x61;script:, &Tab;…) */
function decodeForCheck(v: string): string {
  return v
    .replace(/&#x([\da-f]+);?/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&(tab|newline|colon);/gi, (_, n: string) => ({ tab: '\t', newline: '\n', colon: ':' })[n.toLowerCase()] ?? '')
    .replace(/[\u0000- \u007f-\u009f]/g, '')
    .toLowerCase();
}

function safeUrl(v: string, kind: 'href' | 'src'): string | null {
  const plain = decodeForCheck(v);
  if (/^(https?:|mailto:|tel:|\/|#|\?)/.test(plain) || !/^[a-z][a-z\d+.-]*:/.test(plain)) {
    if (kind === 'src' && /^(mailto:|tel:)/.test(plain)) return null;
    return v.trim();
  }
  // data:image/* autorisé pour les images seulement (jamais data:text/html ni svg)
  if (kind === 'src' && /^data:image\/(png|jpe?g|gif|webp|avif);/.test(plain)) return v.trim();
  return null;
}

function safeStyle(v: string): string | null {
  const plain = decodeForCheck(v);
  if (/(expression|javascript:|url\s*\(|@import|behavior|-moz-binding|\\)/.test(plain)) return null;
  return v.trim();
}

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function cleanAttrs(tag: string, raw: string): string {
  const allowed = TAG_ATTRS[tag];
  const out: string[] = [];
  let hasBlank = false;
  for (const m of raw.matchAll(ATTR_RE)) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    if (!(GLOBAL_ATTRS.has(name) || allowed?.has(name))) continue;
    let v: string | null = value;
    if (name === 'href' || name === 'src') v = safeUrl(value, name);
    else if (name === 'style') v = safeStyle(value);
    else if (name === 'target') v = value === '_blank' ? '_blank' : null;
    else if (['width', 'height', 'colspan', 'rowspan', 'start'].includes(name)) v = /^\d{1,4}%?$/.test(value) ? value : null;
    if (v == null) continue;
    if (name === 'target') hasBlank = true;
    if (name === 'rel') continue; // recalculé plus bas
    out.push(`${name}="${escapeAttr(v)}"`);
  }
  // Lien ouvert dans un nouvel onglet : la page ouverte ne peut pas reprendre la main sur le site
  if (tag === 'a' && hasBlank) out.push('rel="noopener noreferrer"');
  return out.length ? ' ' + out.join(' ') : '';
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  const src = String(html).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(DROP_WITH_CONTENT, '');
  const TAG_RE = /<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?\s*>/g;
  let out = '';
  let last = 0;
  for (const m of src.matchAll(TAG_RE)) {
    out += escapeText(src.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    const closing = !!m[1];
    const tag = m[2].toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) continue; // balise inconnue retirée, son texte reste
    if (closing) {
      if (!VOID_TAGS.has(tag)) out += `</${tag}>`;
    } else {
      out += `<${tag}${cleanAttrs(tag, m[3] ?? '')}>`;
    }
  }
  out += escapeText(src.slice(last));
  return out;
}
