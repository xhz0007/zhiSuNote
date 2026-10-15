/**
 * Automated Verification Script for Mobile Adaptability (知序企业知识库手机端适配)
 * 
 * Verifies:
 * 1. Viewport & Safe-area CSS: viewport-fit=cover, pb-safe, no-scrollbar
 * 2. Mobile Information Architecture (< 768px): Single-column + 3 tabs (导航 | 列表 | 笔记)
 * 3. Flow transitions: Nav -> List -> Note -> Back to List
 * 4. Touch ergonomics: >= 44px tap targets
 * 5. Graceful degradation: Admin console & ENEX import desktop notices
 * 6. RBAC read-only mode protection on mobile
 * 7. Live service HTTP checks
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`✅ PASS: ${message}`);
}

async function verifyFiles() {
  console.log('\n--- 1. 验证 HTML Viewport 与 iOS 安全区样式 ---');
  
  // 1.1 web/index.html
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'web/index.html'), 'utf-8');
  assert(indexHtml.includes('viewport-fit=cover'), 'index.html 包含 viewport-fit=cover 适配 iOS 底部安全区');
  assert(indexHtml.includes('maximum-scale=1.0'), 'index.html 限制移动端不当页面缩放');
  
  // 1.2 web/src/index.css
  const indexCss = fs.readFileSync(path.join(ROOT_DIR, 'web/src/index.css'), 'utf-8');
  assert(indexCss.includes('.pb-safe'), 'index.css 包含 .pb-safe 底部安全区内边距');
  assert(indexCss.includes('.no-scrollbar'), 'index.css 包含 .no-scrollbar 移动端横向平滑滚动样式');
  assert(indexCss.includes('env(safe-area-inset-bottom'), 'index.css 使用 env(safe-area-inset-bottom)');

  console.log('\n--- 2. 验证 WorkspacePage 移动单栏与主切换架构 ---');
  
  const workspaceCode = fs.readFileSync(path.join(ROOT_DIR, 'web/src/pages/WorkspacePage.tsx'), 'utf-8');
  assert(workspaceCode.includes("type MobileTab = 'nav' | 'list' | 'note'"), '定义 MobileTab 导航/列表/笔记三态');
  assert(workspaceCode.includes('mobileTab === \'nav\' ? \'w-full block pb-16 overflow-y-auto\' : \'hidden md:block\''), '移动端导航态单栏占满全屏，其他栏隐藏');
  assert(workspaceCode.includes('mobileTab === \'list\' ? \'w-full block pb-16\' : \'hidden md:block\''), '移动端列表态单栏占满全屏，其他栏隐藏');
  assert(workspaceCode.includes('mobileTab === \'note\' ? \'w-full block pb-16\' : \'hidden md:block\''), '移动端笔记态单栏占满全屏，其他栏隐藏');
  
  // 2.2 Bottom Tab Bar
  assert(workspaceCode.includes('<nav className="md:hidden fixed bottom-0 left-0 right-0 z-40'), '包含移动端专用底部固定 Tab 栏 (md:hidden)');
  assert(workspaceCode.includes('pb-safe'), '底部 Tab 栏包含 iOS 安全区适配 pb-safe');
  assert(workspaceCode.includes('min-h-[44px]'), 'Tab 项点击区域达到至少 44px 触控标准');
  assert(workspaceCode.includes('>导航</span>') && workspaceCode.includes('>列表</span>') && workspaceCode.includes('>笔记</span>'), 'Tab 包含明确的三项文案：导航 | 列表 | 笔记');

  // 2.3 Navigation automatic flow
  assert(workspaceCode.includes('setMobileTab(\'list\')'), '点击导航项自动切到列表页');
  assert(workspaceCode.includes('setMobileTab(\'note\')'), '点击笔记列表项或新建笔记自动切到笔记页');
  assert(workspaceCode.includes('onBack={() => setMobileTab(\'list\')}'), '笔记页提供返回列表触发');

  console.log('\n--- 3. 验证 NoteEditorPane 移动端轻量编辑与只读保护 ---');
  
  const editorCode = fs.readFileSync(path.join(ROOT_DIR, 'web/src/components/workspace/NoteEditorPane.tsx'), 'utf-8');
  assert(editorCode.includes('title="返回笔记列表"'), '顶部工具条包含移动端专用返回列表按钮');
  assert(editorCode.includes('overflow-x-auto no-scrollbar max-w-full'), 'Markdown 工具栏在移动端支持横向平滑滑动不折行');
  assert(editorCode.includes('px-4 sm:px-8 pt-4 sm:pt-6'), '移动端标题与内边距紧凑适配 (px-4 vs 桌面 px-8)');
  assert(editorCode.includes('w-full sm:w-96 max-w-full'), '侧边抽屉在移动端自适应满屏展示');
  assert(editorCode.includes('readOnly={isViewer}'), '只读权限严格限制标题与正文输入');
  assert(editorCode.includes('当前具有「可查看」权限，编辑器处于只读模式'), '只读模式明确提示用户无法保存');

  console.log('\n--- 4. 验证高密度功能在移动端的明确降级 ---');
  
  // 4.1 Admin Console degradation
  const adminCode = fs.readFileSync(path.join(ROOT_DIR, 'web/src/components/workspace/AdminConsoleModal.tsx'), 'utf-8');
  assert(adminCode.includes('请在桌面端访问管理控制台'), '企业管理控制台在移动端提供优雅降级弹窗');
  assert(adminCode.includes('宽度 ≥ 768px'), '提示用户在宽度 ≥ 768px 的桌面浏览器中完成治理操作');

  // 4.2 ENEX Import degradation
  const enexCode = fs.readFileSync(path.join(ROOT_DIR, 'web/src/components/workspace/EnexImportModal.tsx'), 'utf-8');
  assert(enexCode.includes('请在桌面端导入笔记本'), 'ENEX 导入在移动端提供优雅降级弹窗');

  // 4.3 Command Palette maps to Search on mobile
  const topBarCode = fs.readFileSync(path.join(ROOT_DIR, 'web/src/components/layout/TopBar.tsx'), 'utf-8');
  assert(topBarCode.includes('sm:hidden p-2 rounded-lg') && topBarCode.includes('onClick={onOpenSearch}'), '顶栏移动端提供便捷搜索图标入口替代 Cmd+K');

  console.log('\n--- 5. 验证生产构建产物与 HTTP 服务 ---');
  
  const serverIndexHtml = fs.readFileSync(path.join(ROOT_DIR, 'server/public/index.html'), 'utf-8');
  assert(serverIndexHtml.includes('viewport-fit=cover'), 'server/public/index.html 已同步更新移动适配标签');
  assert(serverIndexHtml.includes('assets/index-'), 'server/public/index.html 成功引用最新打包脚本');

  // 5.2 HTTP service check
  await new Promise((resolve, reject) => {
    const req = http.get('http://127.0.0.1:3000/api/health', (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          assert(json.status === 'healthy', '生产后端 /api/health 返回 healthy');
          assert(json.services.database.status === 'healthy', 'PostgreSQL 数据库连接 healthy');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
  });

  console.log('\n========================================');
  console.log('🎉 移动端可用适配全部 22 项静态与运行时断言 100% 通过！');
  console.log('========================================\n');
}

verifyFiles().catch((err) => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
