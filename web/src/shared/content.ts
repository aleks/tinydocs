import DOMPurify from 'dompurify'

// The same allowlist is used for reading, history previews and editor imports.
export function safeHTML(html: string): string {
  const sanitized = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'h1',
      'h2',
      'h3',
      'h4',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'del',
      'code',
      'pre',
      'blockquote',
      'ul',
      'ol',
      'li',
      'a',
      'hr',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'input',
      'label',
      'span',
      'div',
    ],
    ALLOWED_ATTR: [
      'href',
      'target',
      'rel',
      'colspan',
      'rowspan',
      'data-type',
      'data-checked',
      'type',
      'checked',
      'disabled',
    ],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'form'],
  })
  const doc = new DOMParser().parseFromString(sanitized, 'text/html')
  doc.querySelectorAll('pre[data-type="mermaid"]').forEach((pre) => {
    const code = doc.createElement('code')
    code.textContent = pre.textContent || ''
    pre.replaceChildren(code)
  })
  doc.querySelectorAll('input').forEach((input) => {
    input.type = 'checkbox'
    input.disabled = true
  })
  doc.querySelectorAll('a').forEach((link) => link.setAttribute('rel', 'noopener noreferrer'))
  return doc.body.innerHTML
}

export function hasDocumentContent(html: string): boolean {
  const doc = new DOMParser().parseFromString(safeHTML(html), 'text/html')
  return !!doc.body.textContent?.trim() || !!doc.querySelector('hr,table,pre[data-type="mermaid"]')
}
