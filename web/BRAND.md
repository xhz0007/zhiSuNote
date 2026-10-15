# 知序 (Zhisu) 品牌设计规范与白标系统

本文档定义「知序」产品出厂默认视觉品牌规范，以及企业级白标（White-Label）自定义覆盖规则。
所有后续 UI 迭代与功能扩展必须严格遵循本文档规范，保持全站视觉与体验的一致性。

---

## 一、系统级默认品牌（出厂预置）

### 1.1 品牌命名与口号
- **中文名称**：`知序`
- **英文名称**：`Zhisu`
- **大写副标**：`ZHISU`（字距拉开，应用于 Logo 组合标）
- **产品副标题 / 定位**：`企业知识库` (Enterprise Knowledge Base)
- **品牌寓意**：知性致远，井然有序。寓意企业级非结构化知识资产的高效组织、沉淀与协同。

> [!IMPORTANT]
> **合规约束**：终端用户可见的所有 UI 界面、弹框、标题与通知中，**严禁出现** "Antigravity" 或 "Antigravity Notes" 等内部研发代号。

### 1.2 品牌色彩系统
- **主品牌色 (Primary Brand Color)**：
  - 浅色模式 (Light Theme)：`#3B5BDB` (Zhisu Blue)
  - 深色模式 (Dark Theme)：`#5B7CFF` (Zhisu Indigo Light)
- **语义色彩**：
  - 成功 (Success)：`#10B981` (Emerald 500)
  - 警告 (Warning)：`#F59E0B` (Amber 500)
  - 危险 (Danger)：`#EF4444` (Red 500)
  - 信息 (Info)：`#3B82F6` (Blue 500)
- **界面表面色 (Surface Layers - Design System 2.0)**：
  - **Canvas (底层画布)**：浅色 `#F8FAFC` (Slate 50) / 深色 `#09090B` (Zinc 950)
  - **Surface (工作台主表面)**：浅色 `#FFFFFF` / 深色 `#18181B` (Zinc 900)
  - **Elevated (模态与抽屉悬浮层)**：浅色 `#FFFFFF` / 深色 `#27272A` (Zinc 800)

### 1.3 字体栈规范 (Typography)
- **全局 UI 与正文字体**：
  ```css
  font-family: "Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans SC", "Segoe UI", system-ui, sans-serif;
  ```
- **代码与等宽字体 (Code / Pre / Kbd)**：
  ```css
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  ```

### 1.4 官方 Logo 图形规范
- **设计形态**：
  - **错位叠加双册页**：两枚错位叠加的圆角纸张图形，左上为底页，右下为前页，采用透明负空间精准切割分隔。
  - **右上折角 (Dog-Ear)**：前页右上角带有标志性有机折角小折痕，象征翻阅、记录与知识标记。
- **组件实现**：
  - SVG 前端组件：`web/src/components/common/ZhisuLogo.tsx`
  - 图标模式 (`variant="icon"`)：用于浏览器 Favicon、顶栏紧凑模式、移动端收起导航。
  - 横标组合模式 (`variant="full"`)：图形标志 +「知序」半粗标题 + 字距拉开的「ZHISU」副标。
  - 浏览器 Favicon：`web/public/favicon.svg`。

---

## 二、企业级白标系统（组织级自定义覆盖）

为支持私有化部署与大型企业独立品牌诉求，知序提供租户组织级白标自定义能力，企业无需修改任何代码即可自定义企业产品名与 Logo。

### 2.1 覆盖优先级规则 (Resolution Priority)
$$\text{生效品牌} = \text{组织自定义配置} \succ \text{知序出厂默认值}$$

| 配置项 | 组织已配置 | 组织未配置 / 已清空 |
| :--- | :--- | :--- |
| **企业产品名 (Brand Name)** | 显示企业自定义名称（如「星海知识中心」） | 回退并显示默认「知序」 |
| **企业 Logo (Brand Logo)** | 显示企业上传的矢量或光栅 Logo 图像 | 回退并渲染默认「知序」册页 SVG 图标 |
| **浏览器标题 (Document Title)** | `${企业产品名} - 企业知识库` | `知序 - 企业知识库` |
| **品牌主色 (Primary Color)** | 固定为知序蓝（保证无障碍对比度与系统稳定性） | 固定为知序蓝 |

### 2.2 租户数据隔离与安全权限
1. **角色权限**：
   - 仅当前组织的系统管理员（`role = 'admin'` 或 `'owner'`）有权修改本组织白标或上传 Logo。
   - 普通成员（`role = 'member'` / `'guest'`）仅具有只读查看权限。若发起修改，后端强制返回 `403 Forbidden`。
2. **跨租户安全隔离**：
   - 管理员只能查询和更新当前所属组织的白标，严格禁止跨组织访问与越权篡改。
3. **未登录保护机制**：
   - 未登录页面统一展示系统默认品牌「知序」，防止企业未授权暴露内部组织名称。
   - 登录成功并换取凭证后，前端动态拉取本组织生效品牌并即时无感渲染。

### 2.3 白标管理 API 契约
- `GET /api/org/branding`：获取当前上下文生效品牌（合并组织配置与默认知序）。
- `PUT /api/org/branding`：更新品牌名称 `brandName`（传入空字符串或 null 可恢复默认名称「知序」）。
- `POST /api/org/branding/logo`：上传企业 Logo 文件（支持 PNG / JPG / SVG / WebP，单文件上限 2MB）。
- `DELETE /api/org/branding/logo`：删除企业自定义 Logo，一键恢复默认册页 SVG。
- `GET /api/org/branding/logo/:orgId`：公共或受权下载/预览企业上传的 Logo 图像。

### 2.4 管理台 UI 交互规范 (Admin Console)
- 在企业管理台 (`AdminConsoleModal`) 中提供「品牌设置」专属标签页。
- **实时效果预览**：提供双模式（浅色 / 深色）卡片，即时展示当前配置在导航栏中的视觉比例。
- **即时响应生效**：保存配置后通过 React Context 全局状态广播，顶栏、侧栏与窗口标题立即刷新，无需整页重载。
