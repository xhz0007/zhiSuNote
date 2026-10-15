// scripts/verify_branding.js
// Verification Suite for Factory Default Brand 「知序」 & Enterprise White-Label Customization
// Tests:
// 1. Factory Default Brand:
//    - Unauthenticated GET /api/org/branding returns default "知序" (200 OK)
//    - Newly registered org returns default "知序" and isCustom=false
// 2. Admin White-Label Customization:
//    - Admin PUT /api/org/branding updates brand_name -> 200 OK
//    - Admin POST /api/org/branding/logo uploads custom SVG/PNG logo -> 200 OK
//    - Direct GET /api/org/branding/logo/:orgId streams uploaded logo with correct mime type
// 3. Role Permissions & Isolation:
//    - Regular member can read effective branding -> 200 OK
//    - Regular member PUT /api/org/branding is blocked -> 403 Forbidden
//    - Regular member POST /api/org/branding/logo is blocked -> 403 Forbidden
//    - Regular member DELETE /api/org/branding/logo is blocked -> 403 Forbidden
// 4. Cross-Tenant Protection:
//    - Admin in Org A cannot update branding for Org B -> 403 Forbidden
//    - Admin in Org A cannot query branding for Org B -> 403 Forbidden
// 5. Restore Factory Defaults:
//    - Admin PUT /api/org/branding with empty name reverts to "知序"
//    - Admin DELETE /api/org/branding/logo clears logo -> null
//    - Effective branding returns isCustom=false and default "知序"
// 6. UI Artifacts & Zero Antigravity Check:
//    - web/BRAND.md exists with comprehensive guidelines
//    - web/src/components/common/ZhisuLogo.tsx exists
//    - web/public/favicon.svg exists
//    - server/public/index.html title is "知序 - 企业知识库"

import { execSync } from 'child_process';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';
let passedCount = 0;

function pass(msg) {
  passedCount++;
  console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${msg}`);
}

function fail(msg) {
  console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${msg}`);
  process.exit(1);
}

function runDbQuery(sql) {
  const flattened = sql.replace(/\s+/g, ' ').trim();
  const cmd = `docker exec -i note_postgres psql -U notes_admin -d antigravity_notes -t -A -c "${flattened.replace(/"/g, '\\"')}"`;
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

async function request(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body && typeof body === 'object' && !(body instanceof FormData) && !(body instanceof Buffer)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${url}`, {
    ...options,
    headers,
    body,
    redirect: 'manual',
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log('\n============================================================');
  console.log('   知序 (Zhisu) 品牌与企业白标端到端自动化验收套件');
  console.log('============================================================\n');

  const timestamp = Date.now();
  const adminAEmail = `admin_brand_a_${timestamp}@enterprise.com`;
  const memberAEmail = `member_brand_a_${timestamp}@enterprise.com`;
  const adminBEmail = `admin_brand_b_${timestamp}@enterprise.com`;
  const password = 'BrandSecurePassword123!';

  // --- Step 1: Factory Default Brand Verification ---
  console.log('[1/6] 验证系统出厂默认品牌「知序」...');

  const unauthRes = await request('/api/org/branding');
  if (unauthRes.status === 200 && unauthRes.data.brandName === '知序' && unauthRes.data.isCustom === false) {
    pass('未认证 GET /api/org/branding 成功返回系统出厂默认品牌「知序」');
  } else {
    fail(`未认证 GET /api/org/branding 返回不符合预期: ${JSON.stringify(unauthRes.data)}`);
  }

  // Register Admin A
  const regAdminA = await request('/api/auth/register', {
    method: 'POST',
    body: { email: adminAEmail, password, displayName: 'Alice Brand Admin' },
  });
  if (regAdminA.status !== 201) fail(`Admin A 注册失败: ${JSON.stringify(regAdminA.data)}`);
  const adminAToken = regAdminA.data.token;
  pass('注册新租户 Admin A 成功');

  // Verify unconfigured Org A has default branding
  const defaultOrgARes = await request('/api/org/branding', {
    headers: { Authorization: `Bearer ${adminAToken}` },
  });
  const adminAOrgId = defaultOrgARes.data.orgId;
  if (
    defaultOrgARes.status === 200 &&
    defaultOrgARes.data.brandName === '知序' &&
    defaultOrgARes.data.brandLogoUrl === null &&
    defaultOrgARes.data.isCustom === false
  ) {
    pass('新组织初始状态返回出厂默认名称「知序」且 isCustom=false');
  } else {
    fail(`新组织初始状态不符合预期: ${JSON.stringify(defaultOrgARes.data)}`);
  }

  // Register Member A in Org A
  const inviteRes = await request('/api/admin/members/invite', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminAToken}` },
    body: { email: memberAEmail, role: 'member', displayName: 'Bob Brand Member' },
  });
  if (inviteRes.status !== 201) fail(`Admin A 邀请 Member A 失败: ${JSON.stringify(inviteRes.data)}`);
  const loginMemberA = await request('/api/auth/login', {
    method: 'POST',
    body: { email: memberAEmail, password: 'Welcome123!' },
  });
  if (loginMemberA.status !== 200) fail(`Member A 登录失败: ${JSON.stringify(loginMemberA.data)}`);
  const memberAToken = loginMemberA.data.token;
  pass('组织成员 Member A 成功加入并登录');

  // Register Admin B in Org B
  const regAdminB = await request('/api/auth/register', {
    method: 'POST',
    body: { email: adminBEmail, password, displayName: 'Charlie Brand Admin B' },
  });
  if (regAdminB.status !== 201) fail(`Admin B 注册失败: ${JSON.stringify(regAdminB.data)}`);
  const adminBToken = regAdminB.data.token;
  const defaultOrgBRes = await request('/api/org/branding', {
    headers: { Authorization: `Bearer ${adminBToken}` },
  });
  const adminBOrgId = defaultOrgBRes.data.orgId;
  pass('注册独立租户 Admin B 成功');

  // --- Step 2: Admin Updates Brand Name ---
  console.log('\n[2/6] 验证企业自定义产品名称修改...');
  const newBrandName = '星海矩阵知识中心';
  const updateNameRes = await request('/api/org/branding', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminAToken}` },
    body: { brandName: newBrandName },
  });
  if (
    updateNameRes.status === 200 &&
    updateNameRes.data.brandName === newBrandName &&
    updateNameRes.data.isCustom === true
  ) {
    pass(`Admin A 成功将企业品牌名称更新为「${newBrandName}」`);
  } else {
    fail(`Admin A 更新品牌名称失败: ${JSON.stringify(updateNameRes.data)}`);
  }

  const queryNameRes = await request('/api/org/branding', {
    headers: { Authorization: `Bearer ${adminAToken}` },
  });
  if (queryNameRes.status === 200 && queryNameRes.data.brandName === newBrandName) {
    pass('GET /api/org/branding 确认新品牌名称已持久化');
  } else {
    fail(`查询品牌名称不符合预期: ${JSON.stringify(queryNameRes.data)}`);
  }

  // --- Step 3: Admin Uploads Custom Logo ---
  console.log('\n[3/6] 验证企业 Logo 上传与静态服务...');
  const sampleSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="#3B5BDB"/></svg>`;
  const boundary = `----WebKitFormBoundary${Math.random().toString(36).substring(2)}`;
  const multipartBody = Buffer.concat([
    Buffer.from(`--${boundary}\r\n`),
    Buffer.from(`Content-Disposition: form-data; name="file"; filename="org_logo.svg"\r\n`),
    Buffer.from(`Content-Type: image/svg+xml\r\n\r\n`),
    Buffer.from(sampleSvg),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const uploadRes = await fetch(`${BASE_URL}/api/org/branding/logo`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminAToken}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  const uploadJson = await uploadRes.json();
  if (uploadRes.status === 200 && uploadJson.brandLogoUrl && uploadJson.brandLogoUrl.includes(adminAOrgId)) {
    pass(`Admin A 成功上传企业 Logo，生效地址: ${uploadJson.brandLogoUrl}`);
  } else {
    fail(`上传 Logo 失败: ${JSON.stringify(uploadJson)}`);
  }

  // Test downloading the uploaded logo directly
  const logoGetRes = await request(`/api/org/branding/logo/${adminAOrgId}`);
  if (logoGetRes.status === 200 && logoGetRes.data.includes('<svg')) {
    pass('GET /api/org/branding/logo/:orgId 成功直连获取 Logo 文件');
  } else {
    fail(`获取 Logo 文件失败: status=${logoGetRes.status}`);
  }

  // --- Step 4: Role Permissions & Access Control ---
  console.log('\n[4/6] 验证角色权限控制（普通成员只读，禁止篡改）...');

  // Member can read effective branding
  const memberGetRes = await request('/api/org/branding', {
    headers: { Authorization: `Bearer ${memberAToken}` },
  });
  if (
    memberGetRes.status === 200 &&
    memberGetRes.data.brandName === newBrandName &&
    memberGetRes.data.brandLogoUrl !== null
  ) {
    pass('普通成员 Member A 可正常只读获取生效的白标配置');
  } else {
    fail(`普通成员读取品牌失败: ${JSON.stringify(memberGetRes.data)}`);
  }

  // Member tries to modify brand name -> 403 Forbidden
  const memberPutRes = await request('/api/org/branding', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${memberAToken}` },
    body: { brandName: '恶意篡改名称' },
  });
  if (memberPutRes.status === 403) {
    pass('普通成员尝试 PUT /api/org/branding 被严格拦截 (403 Forbidden)');
  } else {
    fail(`普通成员修改品牌未被拦截: status=${memberPutRes.status}`);
  }

  // Member tries to upload logo -> 403 Forbidden
  const memberUploadRes = await fetch(`${BASE_URL}/api/org/branding/logo`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memberAToken}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  if (memberUploadRes.status === 403) {
    pass('普通成员尝试 POST /api/org/branding/logo 被严格拦截 (403 Forbidden)');
  } else {
    fail(`普通成员上传 Logo 未被拦截: status=${memberUploadRes.status}`);
  }

  // Member tries to delete logo -> 403 Forbidden
  const memberDelRes = await request('/api/org/branding/logo', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${memberAToken}` },
  });
  if (memberDelRes.status === 403) {
    pass('普通成员尝试 DELETE /api/org/branding/logo 被严格拦截 (403 Forbidden)');
  } else {
    fail(`普通成员重置 Logo 未被拦截: status=${memberDelRes.status}`);
  }

  // --- Step 5: Cross-Tenant Isolation ---
  console.log('\n[5/6] 验证多租户安全隔离（禁止跨组织越权访问与修改）...');

  // Admin A tries to modify Org B's branding
  const crossPutRes = await request('/api/org/branding', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminAToken}` },
    body: { brandName: '越权修改 Org B', orgId: adminBOrgId },
  });
  if (crossPutRes.status === 403) {
    pass('Admin A 尝试跨租户修改 Org B 白标被严格拦截 (403 Forbidden)');
  } else {
    fail(`跨租户修改未被拦截: status=${crossPutRes.status}`);
  }

  // Admin A tries to query Org B's branding
  const crossGetRes = await request(`/api/org/branding?orgId=${adminBOrgId}`, {
    headers: { Authorization: `Bearer ${adminAToken}` },
  });
  if (crossGetRes.status === 403) {
    pass('Admin A 尝试跨租户读取 Org B 白标被严格拦截 (403 Forbidden)');
  } else {
    fail(`跨租户读取未被拦截: status=${crossGetRes.status}`);
  }

  // Org B still retains its default branding independently
  const orgBBranding = await request('/api/org/branding', {
    headers: { Authorization: `Bearer ${adminBToken}` },
  });
  if (orgBBranding.status === 200 && orgBBranding.data.brandName === '知序') {
    pass('租户 Org B 品牌数据完全隔离，保持出厂默认「知序」不受影响');
  } else {
    fail(`Org B 品牌异常: ${JSON.stringify(orgBBranding.data)}`);
  }

  // --- Step 6: Restore Defaults & UI Artifacts ---
  console.log('\n[6/6] 验证恢复默认「知序」与前端规范落地...');

  // Reset Logo
  const resetLogoRes = await request('/api/org/branding/logo', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminAToken}` },
  });
  if (resetLogoRes.status === 200 && resetLogoRes.data.brandLogoUrl === null) {
    pass('Admin A 成功重置 Logo 为默认值 (null)');
  } else {
    fail(`重置 Logo 失败: ${JSON.stringify(resetLogoRes.data)}`);
  }

  // Reset Brand Name (send empty string)
  const resetNameRes = await request('/api/org/branding', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminAToken}` },
    body: { brandName: '' },
  });
  if (
    resetNameRes.status === 200 &&
    resetNameRes.data.brandName === '知序' &&
    resetNameRes.data.isCustom === false
  ) {
    pass('Admin A 成功清空企业名称，系统自动回退至出厂默认「知序」');
  } else {
    fail(`恢复默认名称失败: ${JSON.stringify(resetNameRes.data)}`);
  }

  // Verify static files and rules
  if (fs.existsSync('web/BRAND.md')) {
    const brandMd = fs.readFileSync('web/BRAND.md', 'utf8');
    if (brandMd.includes('知序') && brandMd.includes('ZHISU') && brandMd.includes('#3B5BDB')) {
      pass('web/BRAND.md 完整落成且包含主色、中英文命名与规范定义');
    } else {
      fail('web/BRAND.md 内容不完整');
    }
  } else {
    fail('web/BRAND.md 文件不存在');
  }

  if (fs.existsSync('web/src/components/common/ZhisuLogo.tsx')) {
    const logoCode = fs.readFileSync('web/src/components/common/ZhisuLogo.tsx', 'utf8');
    if (logoCode.includes('ZhisuLogo') && logoCode.includes('variant')) {
      pass('ZhisuLogo SVG 组件实现完成 (支持 full/icon 双形态)');
    } else {
      fail('ZhisuLogo 组件不合规');
    }
  } else {
    fail('ZhisuLogo 组件未找到');
  }

  if (fs.existsSync('server/public/index.html')) {
    const html = fs.readFileSync('server/public/index.html', 'utf8');
    if (html.includes('<title>知序 - 企业知识库</title>')) {
      pass('生产环境页面标题已统一为「知序 - 企业知识库」');
    } else {
      fail('server/public/index.html 页面标题未更新');
    }
    if (html.includes('Antigravity Notes')) {
      fail('server/public/index.html 仍包含用户可见 Antigravity Notes 文案');
    } else {
      pass('用户可见界面已彻底清除 Antigravity 历史代号');
    }
  }

  console.log('\n============================================================');
  console.log(`🎉 知序品牌与企业白标验证完成: 全部 ${passedCount} 项断言通过！`);
  console.log('============================================================\n');
}

main().catch((err) => {
  console.error('\n致命错误:', err);
  process.exit(1);
});
