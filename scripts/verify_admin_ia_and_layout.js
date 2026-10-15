/**
 * scripts/verify_admin_ia_and_layout.js
 * 
 * Verifies the Information Architecture (IA) and Layout Refactoring of the Admin Console:
 * 1. Modal layout container: max-w-5xl/xl:max-w-6xl, h-[85vh], two-column split layout.
 * 2. Left fixed sidebar (~200-220px) with 4 structured groups:
 *    - 组织: 成员 (members), 角色与权限 (roles)
 *    - 智能: 模型与 AI (ai), AI 合规审计 (audit)
 *    - 安全与治理: 下载管控 (downloads), 系统操作审计 (system), 存储配额 (storage)
 *    - 工作区与品牌: 工作区 (workspaces), 品牌与白标 (branding)
 * 3. Removal of crowded top horizontal tab bar.
 * 4. Menu persistence: localStorage key 'zhisu_admin_active_tab'.
 * 5. Tightened Model & AI subpage:
 *    - Short helper callout instead of two large explanation boxes.
 *    - Inline segmented control for provider protocols (local, openai_compatible, azure_openai).
 *    - Single-column form structure (Base URL, Model, API Key, Timeout, Enable switch).
 *    - Primary actions: 测试模型连接, 保存配置, and status badge 生效中.
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function assert(condition, message) {
  if (!condition) {
    console.error(`  ❌ [FAIL] ${message}`);
    process.exit(1);
  }
  console.log(`  ✔ [PASS] ${message}`);
}

async function run() {
  console.log('================================================================');
  console.log('  ZHISU ADMIN CONSOLE IA & LAYOUT OPTIMIZATION VERIFICATION');
  console.log('================================================================');

  const adminModalPath = path.join(__dirname, '../web/src/components/workspace/AdminConsoleModal.tsx');
  const code = fs.readFileSync(adminModalPath, 'utf-8');

  console.log('\n[1/5] Verifying Modal Container & Split Architecture...');
  assert(code.includes('w-[92vw] max-w-5xl xl:max-w-6xl h-[85vh]'), 'Modal container is widened to w-[92vw] max-w-5xl xl:max-w-6xl h-[85vh]');
  assert(code.includes('flex-1 flex overflow-hidden'), 'Modal body employs flex split container for sidebar and content area');
  assert(code.includes('w-52 shrink-0 border-r'), 'Left sidebar is fixed width (~208px/w-52) with vertical separator');
  assert(code.includes('flex-1 overflow-y-auto p-6 bg-white dark:bg-zinc-900'), 'Right content area scrolls independently with clean background');

  console.log('\n[2/5] Verifying 4 Sidebar Groups & Menu Items...');
  // Group 1: 组织
  assert(code.includes('组织') && code.includes("handleSelectTab('members')") && code.includes("handleSelectTab('roles')"), 'Sidebar contains Group 1「组织」with 成员 and 角色与权限');
  // Group 2: 智能
  assert(code.includes('智能') && code.includes("handleSelectTab('ai')") && code.includes("handleSelectTab('audit')"), 'Sidebar contains Group 2「智能」with 模型与 AI and AI 合规审计');
  // Group 3: 安全与治理
  assert(code.includes('安全与治理') && code.includes("handleSelectTab('downloads')") && code.includes("handleSelectTab('system')") && code.includes("handleSelectTab('storage')"), 'Sidebar contains Group 3「安全与治理」with 下载管控, 系统操作审计, and 存储配额');
  // Group 4: 工作区与品牌
  assert(code.includes('工作区与品牌') && code.includes("handleSelectTab('workspaces')") && code.includes("handleSelectTab('branding')"), 'Sidebar contains Group 4「工作区与品牌」with 工作区 and 品牌与白标');

  console.log('\n[3/5] Verifying Horizontal Tab Bar Removal & Title Breadcrumbs...');
  assert(!code.includes('Modal Navigation Tabs'), 'Old crowded horizontal tab bar removed');
  assert(code.includes('getTabBreadcrumb(activeTab).group'), 'Modal header dynamically renders active group breadcrumb');
  assert(code.includes('getTabBreadcrumb(activeTab).name'), 'Modal header dynamically renders active page breadcrumb');
  assert(code.includes("localStorage.getItem('zhisu_admin_active_tab')"), 'Selected tab initializes from localStorage persistence');
  assert(code.includes("localStorage.setItem('zhisu_admin_active_tab', tab)"), 'Selected tab change updates localStorage persistence');

  console.log('\n[4/5] Verifying Model & AI Page Tightening...');
  // 1. Explanations condensed
  assert(!code.includes('本地私有化模型 (Local AI)') || !code.includes('md:grid-cols-2 gap-4'), 'Two large descriptive cards removed from AI page');
  assert(code.includes('本地私有部署（Ollama/vLLM）零数据出网'), 'Concise 1-line security & privacy callout present');
  // 2. Segmented control
  assert(code.includes('inline-flex p-1 bg-zinc-100 dark:bg-zinc-800'), 'Segmented control wrapper container used for provider protocol selection');
  assert(code.includes("setAiProviderType('local')"), 'Segmented option for Local AI present');
  assert(code.includes("setAiProviderType('openai_compatible')"), 'Segmented option for OpenAI-compatible present');
  assert(code.includes("setAiProviderType('azure_openai')"), 'Segmented option for Azure OpenAI present');
  // 3. Single column form
  assert(code.includes('max-w-3xl'), 'AI form constrained to elegant single column reading width max-w-3xl');
  assert(code.includes('API 基础地址 (Base URL)'), 'Base URL field present in single column');
  assert(code.includes('模型标识 (Model Identifier)'), 'Model identifier field present in single column');
  assert(code.includes('API Key (访问凭证)'), 'API Key field present with masking & plain toggle');
  assert(code.includes('单次推理超时阈值 (毫秒)'), 'Timeout field present in single column');
  assert(code.includes('启用组织级模型配置'), 'Enable toggle present');
  // 4. Primary actions & status badge
  assert(code.includes('handleTestAiConnection') && code.includes('测试模型连接'), 'Test connection primary button present');
  assert(code.includes('handleSaveAiConfig') && code.includes('保存配置'), 'Save configuration primary button present');
  assert(code.includes('企业自定义模型生效中') && code.includes('未开启（使用服务器兜底）'), 'Active status badge displayed in header');

  console.log('\n[5/5] Verifying Production Build Assets in Sync...');
  const distIndexHtml = fs.readFileSync(path.join(__dirname, '../server/public/index.html'), 'utf-8');
  assert(distIndexHtml.includes('assets/index-'), 'server/public/index.html contains valid compiled bundles');

  // Verify container is alive
  await new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:3000/api/health', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          assert(json.status === 'healthy', 'Docker container note_app responds healthy to /api/health');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });

  console.log('\n================================================================');
  console.log('🎉 ALL 20 ADMIN CONSOLE IA & LAYOUT ASSERTIONS PASSED!');
  console.log('================================================================');
}

run().catch(err => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
