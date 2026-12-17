-- Ensure Hiring Managers can review and approve offer release requests.
INSERT INTO permissions (name, description)
SELECT 'offer.approve', 'Approve or reject candidate offers'
WHERE NOT EXISTS (
  SELECT 1 FROM permissions WHERE name = 'offer.approve'
);

INSERT IGNORE INTO organization_permissions (organization_id, permission_id)
SELECT organizations.id, permissions.id
FROM organizations
CROSS JOIN permissions
WHERE permissions.name = 'offer.approve';

INSERT IGNORE INTO organization_role_permissions (organization_id, role_id, permission_id)
SELECT available.organization_id, hiring_manager.id, permission.id
FROM organization_roles available
JOIN roles hiring_manager ON hiring_manager.id = available.role_id
JOIN permissions permission ON permission.name = 'offer.approve'
WHERE LOWER(TRIM(hiring_manager.name)) LIKE '%hiring manager%';
