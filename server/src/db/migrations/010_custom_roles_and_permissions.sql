-- 010_custom_roles_and_permissions.sql: Enterprise Configurable Roles & Permissions System

-- 1. Roles table
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT DEFAULT '',
    is_system BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, name)
);

CREATE INDEX IF NOT EXISTS idx_roles_org_id ON roles(org_id);

-- 2. Role Permissions table
CREATE TABLE IF NOT EXISTS role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_key VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(role_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON role_permissions(role_id);

-- 3. Add role_id to org_members
ALTER TABLE org_members ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_org_members_role_id ON org_members(role_id);

-- 4. Seed system preset roles and migrate existing org_members
DO $$
DECLARE
    org_record RECORD;
    admin_role_id UUID;
    member_role_id UUID;
    readonly_role_id UUID;
    perm_key TEXT;
    admin_perms TEXT[] := ARRAY[
        'members.manage',
        'roles.manage',
        'branding.manage',
        'notebooks.create',
        'notes.create',
        'sharing.manage',
        'ai.use',
        'export.use',
        'audit.read',
        'download_policy.manage',
        'storage.manage',
        'agent.manage'
    ];
    member_perms TEXT[] := ARRAY[
        'notebooks.create',
        'notes.create',
        'sharing.manage',
        'ai.use',
        'export.use'
    ];
    readonly_perms TEXT[] := ARRAY[
        'export.use'
    ];
BEGIN
    FOR org_record IN SELECT id FROM organizations LOOP
        -- 1. Create or get '管理员'
        SELECT id INTO admin_role_id FROM roles WHERE org_id = org_record.id AND name = '管理员';
        IF admin_role_id IS NULL THEN
            INSERT INTO roles (org_id, name, description, is_system)
            VALUES (org_record.id, '管理员', '系统管理员，拥有组织全量治理与配置权限', true)
            RETURNING id INTO admin_role_id;
        END IF;

        -- Insert admin permissions
        FOREACH perm_key IN ARRAY admin_perms LOOP
            INSERT INTO role_permissions (role_id, permission_key)
            VALUES (admin_role_id, perm_key)
            ON CONFLICT (role_id, permission_key) DO NOTHING;
        END LOOP;

        -- 2. Create or get '标准成员'
        SELECT id INTO member_role_id FROM roles WHERE org_id = org_record.id AND name = '标准成员';
        IF member_role_id IS NULL THEN
            INSERT INTO roles (org_id, name, description, is_system)
            VALUES (org_record.id, '标准成员', '标准知识库成员，具有笔记与笔记本协作创作能力，无后台治理权限', true)
            RETURNING id INTO member_role_id;
        END IF;

        -- Insert member permissions
        FOREACH perm_key IN ARRAY member_perms LOOP
            INSERT INTO role_permissions (role_id, permission_key)
            VALUES (member_role_id, perm_key)
            ON CONFLICT (role_id, permission_key) DO NOTHING;
        END LOOP;

        -- 3. Create or get '只读成员'
        SELECT id INTO readonly_role_id FROM roles WHERE org_id = org_record.id AND name = '只读成员';
        IF readonly_role_id IS NULL THEN
            INSERT INTO roles (org_id, name, description, is_system)
            VALUES (org_record.id, '只读成员', '只读查阅成员，仅具有知识库阅读与导出权限，无法进行创作或管理', true)
            RETURNING id INTO readonly_role_id;
        END IF;

        -- Insert readonly permissions
        FOREACH perm_key IN ARRAY readonly_perms LOOP
            INSERT INTO role_permissions (role_id, permission_key)
            VALUES (readonly_role_id, perm_key)
            ON CONFLICT (role_id, permission_key) DO NOTHING;
        END LOOP;

        -- 4. Migrate existing org_members
        -- If member role is 'owner' or 'admin', bind to admin_role_id
        UPDATE org_members
        SET role_id = admin_role_id
        WHERE org_id = org_record.id AND role IN ('owner', 'admin');

        -- If member role is 'member' or role_id is null, bind to member_role_id
        UPDATE org_members
        SET role_id = member_role_id
        WHERE org_id = org_record.id AND (role_id IS NULL OR role NOT IN ('owner', 'admin'));
    END LOOP;
END $$;
