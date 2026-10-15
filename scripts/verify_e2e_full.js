// Full Comprehensive E2E Regression Verification Suite
// Runs Stages G1 through G5 sequentially, plus system release health checks

import { execSync } from 'child_process';
import path from 'path';

const stages = [
  { name: 'Stage G1: 版本历史与笔记内链 (Version History & Internal Links)', file: 'scripts/verify_stage_g1.js' },
  { name: 'Stage G2: 共享与协作权限 UI (Sharing & Collaboration RBAC)', file: 'scripts/verify_stage_g2.js' },
  { name: 'Stage G3: 模板中心、置顶收藏与快捷操作 (Templates, Favorites & Shortcuts)', file: 'scripts/verify_stage_g3.js' },
  { name: 'Stage G4: 组织管理控制台与治理 (Organization Admin Console & Governance)', file: 'scripts/verify_stage_g4.js' },
  { name: 'Stage G5: 体验与内容增强 (Notebook Hierarchy, Batch Actions & Filters)', file: 'scripts/verify_stage_g5.js' },
  { name: 'Stage G6: 下载权限管控、限额拦截与全审计系统 (Download Governance & System Audit)', file: 'scripts/verify_admin_downloads_audit.js' },
  { name: 'Stage H1: 微软 Entra ID SSO、成员治理与工作区管理 (Identity & Workspaces)', file: 'scripts/verify_stage_h1.js' },
  { name: 'Stage H2: 迁移与内容增强 (ENEX 对账、批量 ZIP 导出与双向链接)', file: 'scripts/verify_stage_h2.js' },
  { name: 'Stage H3: 协同与通知中心 (评论、@成员与事件通知)', file: 'scripts/verify_stage_h3.js' },
  { name: 'Stage H4: 管理合规与留存 (多维审计筛选、存储用量与回收站保留策略)', file: 'scripts/verify_stage_h4.js' },
  { name: 'Branding: 知序品牌与企业白标定制 (Zhisu Branding & Custom Whitelabel)', file: 'scripts/verify_branding.js' },
  { name: 'Stage H5: 端到端质量门禁与生产就绪 (E2E Gate & Production Readiness)', file: 'scripts/verify_e2e_gate.js' },
  { name: 'Stage I: 智能体接入规范 (Agent API, Context Pack & MCP Protocol)', file: 'scripts/verify_agent_api.js' },
  { name: 'Stage P: 权限可见性与协同体验 (RBAC Visibility & Collaboration Experience)', file: 'scripts/verify_rbac_visibility.js' },
  { name: 'Stage R: 企业级可配置角色与权限治理系统 (Custom Roles & Granular Permissions Governance)', file: 'scripts/verify_roles_and_permissions.js' },
  { name: 'Stage M: 移动端单栏切换与响应式体验 (Mobile Browser Adaptability & Governance Safeguards)', file: 'scripts/verify_mobile_adaptability.js' },
  { name: 'Stage AC: 企业大模型提供商配置与网页剪藏 MVP (AI Gateway Config & Web Clipper MVP)', file: 'scripts/verify_ai_and_clipper.js' },
];

function printBanner(text, color = '\x1b[36m') {
  console.log(`${color}${'='.repeat(72)}\x1b[0m`);
  console.log(`${color}  ${text}\x1b[0m`);
  console.log(`${color}${'='.repeat(72)}\x1b[0m\n`);
}

async function main() {
  const startTime = Date.now();
  printBanner('ZHISU (知序) - ENTERPRISE E2E FULL REGRESSION SUITE', '\x1b[35m');

  const results = [];

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    console.log(`\n\x1b[34m[RUNNING ${i + 1}/${stages.length}]\x1b[0m \x1b[1m${stage.name}\x1b[0m`);
    const stageStart = Date.now();

    try {
      const output = execSync(`node ${stage.file}`, {
        encoding: 'utf-8',
        stdio: 'pipe',
      });
      const stageElapsed = ((Date.now() - stageStart) / 1000).toFixed(2);
      console.log(output.trim());
      console.log(`\x1b[32m✔ Completed ${stage.name} in ${stageElapsed}s\x1b[0m\n`);
      results.push({ name: stage.name, status: 'PASS', elapsed: stageElapsed });
    } catch (err) {
      const stageElapsed = ((Date.now() - stageStart) / 1000).toFixed(2);
      console.error(`\x1b[31m✖ Failed ${stage.name} in ${stageElapsed}s\x1b[0m`);
      if (err.stdout) console.log(err.stdout.toString());
      if (err.stderr) console.error(err.stderr.toString());
      results.push({ name: stage.name, status: 'FAIL', elapsed: stageElapsed });
      process.exit(1);
    }
  }

  // System Release Health & Static Asset Verification
  console.log(`\n\x1b[34m[SYSTEM RELEASE CHECK]\x1b[0m Verifying Production Static Assets & Health Check...`);
  try {
    const healthRes = await fetch('http://localhost:3000/api/health');
    const healthData = await healthRes.json();
    if (healthRes.status !== 200 || healthData.status !== 'healthy') {
      throw new Error(`Health check returned status ${healthRes.status}`);
    }

    const indexRes = await fetch('http://localhost:3000/');
    const indexHtml = await indexRes.text();
    if (indexRes.status !== 200 || !indexHtml.toLowerCase().includes('<!doctype html>')) {
      throw new Error('Production frontend index.html not served properly');
    }
    console.log(`  \x1b[32m✔ [PASS]\x1b[0m System health verified: Database latency ${healthData.services.database.latencyMs}ms`);
    console.log(`  \x1b[32m✔ [PASS]\x1b[0m Production frontend static bundle verified (HTTP 200 HTML entrypoint)`);
  } catch (err) {
    console.error(`\x1b[31m✖ System check failed:\x1b[0m`, err);
    process.exit(1);
  }

  const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(2);

  printBanner('E2E FULL REGRESSION SUITE: ALL VERIFICATIONS PASSED', '\x1b[32m');
  console.log('\x1b[1mSummary of Executed Stages:\x1b[0m');
  results.forEach((r, idx) => {
    console.log(`  ${idx + 1}. \x1b[32m[PASS]\x1b[0m ${r.name} (${r.elapsed}s)`);
  });
  console.log(`\nTotal Test Execution Time: ${totalElapsed}s`);
  console.log('Status: \x1b[32mGREEN (Production Ready, Zero Errors, RBAC Intact)\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
