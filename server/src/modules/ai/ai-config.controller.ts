import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth';
import {
  getOrgAiConfig,
  updateOrgAiConfig,
  testAiConnection,
} from './ai-config.service';

function resolveOrgId(req: AuthenticatedRequest): string {
  const orgId =
    (req as any).orgId ||
    (req as any).permContext?.orgId ||
    (req.headers['x-org-id'] as string) ||
    (req.user as any)?.orgId ||
    (req.user as any)?.organizationId;

  if (!orgId) {
    throw new Error('无法确定当前企业组织 ID (Missing orgId)');
  }
  return orgId;
}

export async function getAiConfigController(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = resolveOrgId(req);
    const result = await getOrgAiConfig(orgId);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[getAiConfigController]', err);
    return res.status(500).json({ error: err.message || '获取模型配置失败' });
  }
}

export async function updateAiConfigController(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = resolveOrgId(req);
    const userId = req.user!.id;
    const result = await updateOrgAiConfig(orgId, userId, req.body, req.ip);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[updateAiConfigController]', err);
    return res.status(400).json({ error: err.message || '更新模型配置失败' });
  }
}

export async function testAiConnectionController(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = resolveOrgId(req);
    const result = await testAiConnection(orgId, req.body);
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[testAiConnectionController]', err);
    return res.status(500).json({ success: false, error: err.message || '测试连接执行异常' });
  }
}
