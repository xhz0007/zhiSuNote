import { getToken } from './api';

/**
 * Sanitize Markdown-rendered HTML and make attachment URLs work in <img>/<a>:
 * - removes scripts, styles, iframes and other active content
 * - strips inline event handlers (on*) and javascript:/vbscript:/data:text/html URLs
 * - appends the current access token to same-origin attachment URLs, because
 *   <img src="/api/attachments/..."> cannot send an Authorization header
 * - opens external links in a new tab with rel="noopener noreferrer"
 */

const BLOCKED_TAGS =
  'script,style,iframe,object,embed,form,input,button,textarea,select,link,meta,base,svg,math,source,track';

const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster'];

function withAttachmentToken(rawUrl: string): string {
  try {
    const token = getToken();
    if (!token) return rawUrl;
    const isAbsolute = /^https?:\/\//i.test(rawUrl);
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin !== window.location.origin) return rawUrl;

    const needsToken =
      url.pathname.startsWith('/api/attachments/') ||
      url.pathname.startsWith('/api/notes/') ||
      url.pathname.startsWith('/api/org/branding/');
    if (!needsToken) return rawUrl;

    url.searchParams.set('token', token);
    return isAbsolute ? url.toString() : `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return rawUrl;
  }
}

export function sanitizeRenderedHtml(html: string): string {
  if (typeof document === 'undefined') return html;

  const template = document.createElement('template');
  template.innerHTML = html;

  template.content.querySelectorAll(BLOCKED_TAGS).forEach((node) => node.remove());

  template.content.querySelectorAll('*').forEach((element) => {
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();

      if (name.startsWith('on')) {
        element.removeAttribute(attr.name);
        continue;
      }

      if (name === 'srcset' || name === 'formaction') {
        element.removeAttribute(attr.name);
        continue;
      }

      if (URL_ATTRS.includes(name)) {
        const compact = value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
        if (compact.startsWith('javascript:') || compact.startsWith('vbscript:') || compact.startsWith('data:text/html')) {
          element.removeAttribute(attr.name);
          continue;
        }
        if (name === 'src' || name === 'href' || name === 'poster') {
          const rewritten = withAttachmentToken(value);
          if (rewritten !== value) {
            element.setAttribute(attr.name, rewritten);
          }
        }
      }
    }

    if (element.tagName === 'A') {
      const href = element.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href) && !href.startsWith(window.location.origin)) {
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }

    if (element.tagName === 'IMG') {
      element.setAttribute('loading', 'lazy');
    }
  });

  return template.innerHTML;
}
