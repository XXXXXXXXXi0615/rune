import { useRef, useState } from 'react';

const maxBytes = 256 * 1024;
const tags = new Set('main section article header footer aside div span p h1 h2 h3 h4 h5 h6 strong em small code pre ul ol li dl dt dd blockquote br hr button a figure figcaption time'.split(' '));
const policy = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

function staticDeclarations(declarations: CSSStyleDeclaration) {
  return Array.from(declarations).map(property => {
    const value = declarations.getPropertyValue(property);
    // Drop resource functions and escapes before any declaration reaches a live document.
    if (/\\|(?:url|image(?:-set)?|cross-fade|src|attr|paint|element)\s*\(/i.test(value)) return '';
    const priority = declarations.getPropertyPriority(property);
    return `${property}:${value}${priority ? ' !important' : ''};`;
  }).join('');
}

function staticStyleSheet(source: string) {
  if (typeof CSSStyleSheet === 'undefined' || !CSSStyleSheet.prototype.replaceSync) return '';
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(source);
  function rules(list: CSSRuleList, depth = 0): string {
    if (depth > 8) return '';
    return Array.from(list).map(rule => {
      if (rule instanceof CSSStyleRule) return `${rule.selectorText}{${staticDeclarations(rule.style)}}`;
      if (rule instanceof CSSMediaRule) return `@media ${rule.conditionText}{${rules(rule.cssRules, depth + 1)}}`;
      return '';
    }).join('');
  }
  return rules(sheet.cssRules);
}

function staticDocument(source: string) {
  // Parse into inert template contents, then rebuild only allowlisted HTML.
  const template = document.createElement('template');
  template.innerHTML = source;
  const output = document.createElement('div');
  let count = 0;
  function copy(from: ParentNode, to: HTMLElement, depth: number) {
    if (depth > 28) return;
    for (const child of from.childNodes) {
      if (++count > 2500) return;
      if (child.nodeType === Node.TEXT_NODE) {
        to.append(document.createTextNode(child.textContent ?? ''));
      } else if (child instanceof Element && child.namespaceURI === 'http://www.w3.org/1999/xhtml' && tags.has(child.localName)) {
        const element = document.createElement(child.localName);
        for (const attr of ['class', 'lang', 'dir']) {
          const value = child.getAttribute(attr);
          if (value) element.setAttribute(attr, value);
        }
        element.style.cssText = staticDeclarations((child as HTMLElement).style);
        to.append(element);
        copy(child, element, depth + 1);
      }
    }
  }
  copy(template.content, output, 0);
  if (!output.childElementCount && !output.textContent?.trim()) return '';
  const styles = Array.from(template.content.querySelectorAll('style'))
    .map(node => staticStyleSheet(node.textContent ?? '').replaceAll('<', '\\3c ')).join('\n');
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{font:16px/1.5 system-ui;overflow-wrap:anywhere}${styles}</style><body>${output.innerHTML}</body></html>`;
}

export function BubbleStaticHtmlPreview() {
  const [source, setSource] = useState('');
  const [previewDocument, setPreviewDocument] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef(0);
  const preview = (text: string) => {
    const valid = new TextEncoder().encode(text).length <= maxBytes;
    const result = valid && text.trim() ? staticDocument(text) : '';
    setPreviewDocument(result);
    setNotice(result ? '已準備靜態預覽。' : valid ? '沒有可顯示的靜態內容。' : '請選擇 256 KB 以內的 HTML。');
  };
  return <details className="cts-html-preview">
    <summary tabIndex={0}>隔離預覽 HTML（選用）</summary>
    <p>只預覽靜態版面。程式、外部資源、連結與表單停用。</p>
    <label>選擇 HTML 檔<input type="file" accept=".html,.htm,text/html" onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (!file) return;
      const token = ++request.current;
      setPreviewDocument('');
      if (!/\.html?$/i.test(file.name) || file.size > maxBytes) {
        setNotice('請選擇 256 KB 以內的 HTML。');
        return;
      }
      try {
        const text = await file.text();
        if (token === request.current) preview(text);
      } catch {
        if (token === request.current) setNotice('無法讀取這個 HTML 檔。');
      }
    }} /></label>
    <label>貼上 HTML<textarea value={source} maxLength={maxBytes} onChange={event => {
      request.current++;
      setSource(event.target.value);
      setPreviewDocument('');
      setNotice('');
    }} /></label>
    <button type="button" onClick={() => { request.current++; preview(source); }}>預覽貼上的 HTML</button>
    <p role="status">{notice}</p>
    {previewDocument && <iframe title="隔離 HTML 靜態預覽" sandbox="" tabIndex={-1} referrerPolicy="no-referrer" srcDoc={previewDocument} />}
  </details>;
}
