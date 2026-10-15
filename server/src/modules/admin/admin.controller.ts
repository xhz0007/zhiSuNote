import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth';
import * as adminService from './admin.service';

function handleError(err: any, res: Response) {
  if (err.name === 'BadRequestError' || err.status === 400) {
    return res.status(400).json({ error: err.message });
  }
  if (err.name === 'ForbiddenError' || err.status === 403) {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'NotFoundError' || err.status === 404) {
    return res.status(404).json({ error: err.message });
  }
  console.error('[AdminController] Error:', err);
  return res.status(500).json({ error: err.message || 'Internal Server Error' });
}

export async function listMembers(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = req.query.orgId as string | undefined;
    const members = await adminService.listMembers(req.user!.id, orgId);
    return res.status(200).json(members);
  } catch (err) {
    return handleError(err, res);
  }
}

const updateStatusSchema = z.object({
  status: z.enum(['active', 'disabled'], {
    errorMap: () => ({ message: "Status must be either 'active' or 'disabled'" }),
  }),
});

export async function updateMemberStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const targetUserId = String(req.params.id);
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await adminService.updateMemberStatus(
      req.user!.id,
      targetUserId,
      parsed.data.status,
      req.body.orgId
    );
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const updateRoleSchema = z
  .object({
    role: z.enum(['admin', 'member']).optional(),
    roleId: z.string().uuid().optional(),
    orgId: z.string().uuid().optional(),
  })
  .refine((data) => Boolean(data.role || data.roleId), {
    message: "Either 'role' or 'roleId' must be provided",
  });

export async function updateMemberRole(req: AuthenticatedRequest, res: Response) {
  try {
    const targetUserId = String(req.params.id);
    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await adminService.updateMemberRole(
      req.user!.id,
      targetUserId,
      { roleId: parsed.data.roleId, role: parsed.data.role },
      parsed.data.orgId
    );
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'member']).optional(),
  roleId: z.string().uuid().optional(),
  deptId: z.string().uuid().optional(),
  displayName: z.string().optional(),
  orgId: z.string().uuid().optional(),
});

export async function inviteMember(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = inviteMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await adminService.inviteMember(
      req.user!.id,
      parsed.data,
      parsed.data.orgId
    );
    return res.status(201).json(result);
  } catch (err: any) {
    return handleError(err, res);
  }
}

export async function removeMember(req: AuthenticatedRequest, res: Response) {
  try {
    const targetUserId = String(req.params.id);
    const orgId = req.query.orgId as string | undefined;
    const result = await adminService.removeMember(
      req.user!.id,
      targetUserId,
      orgId
    );
    return res.status(200).json(result);
  } catch (err: any) {
    return handleError(err, res);
  }
}

export async function listWorkspaces(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = req.query.orgId as string | undefined;
    const workspaces = await adminService.listWorkspaces(req.user!.id, orgId);
    return res.status(200).json(workspaces);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listAuditLogs(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const logs = await adminService.listAuditLogs(req.user!.id, limit, offset);
    return res.status(200).json(logs);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getStorageUsage(req: AuthenticatedRequest, res: Response) {
  try {
    const usage = await adminService.getStorageUsage(req.user!.id);
    return res.status(200).json(usage);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listDownloadResources(req: AuthenticatedRequest, res: Response) {
  try {
    const orgId = req.query.orgId as string | undefined;
    const resources = await adminService.listDownloadResources(req.user!.id, orgId);
    return res.status(200).json(resources);
  } catch (err) {
    return handleError(err, res);
  }
}

const updateDownloadPolicySchema = z.object({
  allowDownload: z.boolean().optional(),
  maxDownloads: z.number().int().min(0).nullable().optional(),
  resetCount: z.boolean().optional(),
  orgId: z.string().uuid().optional(),
});

export async function updateDownloadPolicy(req: AuthenticatedRequest, res: Response) {
  try {
    const type = req.params.type as 'note' | 'attachment';
    if (type !== 'note' && type !== 'attachment') {
      return res.status(400).json({ error: "Type must be 'note' or 'attachment'" });
    }
    const id = String(req.params.id);
    const parsed = updateDownloadPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const orgId = parsed.data.orgId || (req.query.orgId as string | undefined);
    const result = await adminService.updateDownloadPolicy(
      req.user!.id,
      type,
      id,
      parsed.data,
      orgId
    );
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listDownloadLogs(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const q = req.query.q as string | undefined;
    const status = req.query.status as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    const logs = await adminService.listDownloadLogs(req.user!.id, {
      limit,
      offset,
      q,
      status,
      startDate,
      endDate,
    });
    return res.status(200).json(logs);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listSystemAuditLogs(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const q = req.query.q as string | undefined;
    const action = req.query.action as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    const logs = await adminService.listSystemAuditLogs(req.user!.id, {
      limit,
      offset,
      q,
      action,
      startDate,
      endDate,
    });
    return res.status(200).json(logs);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getGovernanceSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const settings = await adminService.getGovernanceSettings(req.user!.id);
    return res.status(200).json(settings);
  } catch (err) {
    return handleError(err, res);
  }
}

const updateGovernanceSettingsSchema = z.object({
  trashRetentionDays: z.number().int().min(1).max(3650),
});

export async function updateGovernanceSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const parsed = updateGovernanceSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
    }
    const result = await adminService.updateGovernanceSettings(req.user!.id, parsed.data);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function purgeExpiredTrash(req: AuthenticatedRequest, res: Response) {
  try {
    const daysOverride =
      req.body?.days !== undefined && req.body?.days !== null
        ? parseInt(req.body.days, 10)
        : undefined;
    const result = await adminService.purgeExpiredTrash(req.user!.id, daysOverride);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}
