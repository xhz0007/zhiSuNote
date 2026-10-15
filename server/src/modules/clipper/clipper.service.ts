import { createNote, ForbiddenError } from '../notes/notes.service';
import { canAccessNotebook } from '../../middleware/permission';
import { recordSystemAuditLog } from '../admin/audit.service';

export interface ClipperImportInput {
  url: string;
  notebookId: string;
  title?: string;
  contentHtml?: string;
  contentText?: string;
}

export interface ClipperImportResult {
  note: any;
  importedUrl: string;
  title: string;
}

/**
 * Decode basic HTML entities into plain text
 */
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Resolve a potentially relative URL against a base URL
 */
function resolveUrl(relativeOrAbsolute: string, baseUrl: string): string {
  try {
    return new URL(relativeOrAbsolute, baseUrl).toString();
  } catch {
    return relativeOrAbsolute;
  }
}

/**
 * Extract title and clean Markdown content from raw HTML
 */
export function extractArticleFromHtml(
  rawHtml: string,
  pageUrl: string
): { title: string; markdown: string } {
  // 1. Extract title
  let title = '';
  const ogTitleMatch = rawHtml.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const twitterTitleMatch = rawHtml.match(/<meta[^>]*name=["']twitter:title["'][^>]*content=["']([^"']+)["']/i);
  const titleTagMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = rawHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);

  if (ogTitleMatch && ogTitleMatch[1]) {
    title = ogTitleMatch[1].trim();
  } else if (twitterTitleMatch && twitterTitleMatch[1]) {
    title = twitterTitleMatch[1].trim();
  } else if (titleTagMatch && titleTagMatch[1]) {
    title = titleTagMatch[1].replace(/<[^>]+>/g, '').trim();
  } else if (h1Match && h1Match[1]) {
    title = h1Match[1].replace(/<[^>]+>/g, '').trim();
  }
  title = decodeHtmlEntities(title);

  // 2. Remove script, style, navigation, footer and other non-content sections
  let cleanHtml = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '')
    .replace(/<form[\s\S]*?<\/form>/gi, '');

  // 3. Find primary article container if exists
  const articleMatch = cleanHtml.match(/<article[\s\S]*?>([\s\S]*?)<\/article>/i);
  const mainMatch = cleanHtml.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i);
  const contentDivMatch = cleanHtml.match(
    /<div[^>]*class=["'][^"']*(?:content|article-body|post-content|entry-content)[^"']*["'][\s\S]*?>([\s\S]*?)<\/div>/i
  );

  let targetContent = cleanHtml;
  if (articleMatch && articleMatch[1].length > 200) {
    targetContent = articleMatch[1];
  } else if (mainMatch && mainMatch[1].length > 200) {
    targetContent = mainMatch[1];
  } else if (contentDivMatch && contentDivMatch[1].length > 200) {
    targetContent = contentDivMatch[1];
  }

  // 4. Convert HTML elements to Markdown
  let md = targetContent
    // Code blocks
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_, code) => {
      return `\n\`\`\`\n${decodeHtmlEntities(code.replace(/<[^>]+>/g, ''))}\n\`\`\`\n\n`;
    })
    // Inline code
    .replace(/<code[^>]*>(.*?)<\/code>/gi, (_, code) => ` \`${decodeHtmlEntities(code.replace(/<[^>]+>/g, ''))}\` `)
    // Headings
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, text) => `\n# ${decodeHtmlEntities(text.replace(/<[^>]+>/g, ''))}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, text) => `\n## ${decodeHtmlEntities(text.replace(/<[^>]+>/g, ''))}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, text) => `\n### ${decodeHtmlEntities(text.replace(/<[^>]+>/g, ''))}\n\n`)
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, text) => `\n#### ${decodeHtmlEntities(text.replace(/<[^>]+>/g, ''))}\n\n`)
    .replace(/<h[56][^>]*>([\s\S]*?)<\/h[56]>/gi, (_, text) => `\n##### ${decodeHtmlEntities(text.replace(/<[^>]+>/g, ''))}\n\n`)
    // Blockquotes
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, text) => {
      const cleanQuote = decodeHtmlEntities(text.replace(/<[^>]+>/g, '').trim());
      return `\n> ${cleanQuote.replace(/\n+/g, '\n> ')}\n\n`;
    })
    // Images
    .replace(/<img[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*>/gi, (_, src, alt) => {
      return `\n![${decodeHtmlEntities(alt)}](${resolveUrl(src, pageUrl)})\n\n`;
    })
    .replace(/<img[^>]*src=["']([^"']+)["'][^>]*>/gi, (_, src) => {
      return `\n![](${resolveUrl(src, pageUrl)})\n\n`;
    })
    // Links
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
      const linkText = decodeHtmlEntities(text.replace(/<[^>]+>/g, '').trim()) || resolveUrl(href, pageUrl);
      return ` [${linkText}](${resolveUrl(href, pageUrl)}) `;
    })
    // Lists
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, text) => {
      return `\n- ${decodeHtmlEntities(text.replace(/<[^>]+>/g, '').trim())}\n`;
    })
    // Paragraphs and breaks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, text) => `\n\n${decodeHtmlEntities(text.replace(/<[^>]+>/g, '').trim())}\n\n`)
    .replace(/<div[^>]*>/gi, '\n')
    .replace(/<\/div>/gi, '\n');

  // Strip remaining HTML tags
  md = md.replace(/<[^>]+>/g, '');
  md = decodeHtmlEntities(md);

  // Normalize blank lines and spaces
  md = md
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    title: title || '剪藏网页',
    markdown: md,
  };
}

/**
 * Import a web page or submitted content as a Zhisu note
 */
export async function importClippedUrl(
  userId: string,
  input: ClipperImportInput,
  ipAddress?: string
): Promise<ClipperImportResult> {
  const url = (input.url || '').trim();
  const notebookId = (input.notebookId || '').trim();

  if (!url) {
    throw new Error('缺少剪藏网页链接 (Missing url)');
  }

  try {
    const parsedUrl = new URL(url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('仅支持 HTTP/HTTPS 协议的网络链接');
    }
  } catch (err: any) {
    throw new Error(`无效的网页链接格式: ${err.message}`);
  }

  if (!notebookId) {
    throw new Error('未指定归属笔记本 (Missing notebookId)');
  }

  // 1. Check Notebook write access (RBAC)
  const allowed = await canAccessNotebook(userId, notebookId, 'write');
  if (!allowed) {
    throw new ForbiddenError('没有该笔记本的写入权限，无法将剪藏内容保存至此 (Permission Denied)');
  }

  // 2. Resolve content & title
  let finalTitle = (input.title || '').trim();
  let markdownBody = '';

  if (input.contentText && input.contentText.trim()) {
    // Prioritize client/extension-provided plain text / markdown
    markdownBody = input.contentText.trim();
    if (!finalTitle) {
      finalTitle = '剪藏网页内容';
    }
  } else if (input.contentHtml && input.contentHtml.trim()) {
    // Client provided HTML snippet
    const extracted = extractArticleFromHtml(input.contentHtml, url);
    markdownBody = extracted.markdown;
    if (!finalTitle) {
      finalTitle = extracted.title || '剪藏网页';
    }
  } else {
    // Server-side fetch & extract
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 ZhisuNoteClipper/1.0',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`目标网站响应错误 (HTTP ${response.status} ${response.statusText})`);
      }

      const html = await response.text();
      const extracted = extractArticleFromHtml(html, url);
      markdownBody = extracted.markdown;
      if (!finalTitle) {
        finalTitle = extracted.title || '剪藏网页';
      }
    } catch (netErr: any) {
      clearTimeout(timeout);
      if (netErr.name === 'AbortError') {
        throw new Error('网页抓取超时：目标服务器在 12 秒内未响应，请检查链接或稍后重试');
      }
      throw new Error(`无法抓取目标网页: ${netErr.message}`);
    }
  }

  if (!markdownBody) {
    markdownBody = `> 来源页面: [${url}](${url})\n\n（该网页未能自动解析出正文内容，可能是由于该页面依赖复杂动态脚本渲染。您可直接点击上方来源链接访问原文）`;
  }

  // 3. Assemble document content with source metadata banner
  const dateStr = new Date().toLocaleString('zh-CN', { hour12: false });
  const formattedContent = `> 🌐 **网页剪藏来源**：[${url}](${url})  \n> 📅 **剪藏时间**：${dateStr}\n\n---\n\n${markdownBody}`;

  // 4. Create Note with sourceUrl & metadata
  const note = await createNote(userId, {
    notebookId,
    title: finalTitle || '未命名剪藏笔记',
    content: formattedContent,
    contentFormat: 'markdown',
    sourceUrl: url,
    metadata: {
      source: 'web_clipper',
      originalUrl: url,
      clippedAt: new Date().toISOString(),
    },
  });

  // 5. System Audit Log
  await recordSystemAuditLog({
    userId,
    action: 'CLIP_IMPORT',
    targetType: 'note',
    targetId: note.id,
    details: {
      url,
      notebookId,
      title: note.title,
      contentLength: formattedContent.length,
    },
    ipAddress,
  });

  return {
    note,
    importedUrl: url,
    title: note.title,
  };
}
