-- Missing from the repository's permission definitions. Run only after review.
INSERT INTO permissions (name, description)
SELECT 'interview.view', 'View organization interviews or interviews assigned to the interviewer'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name='interview.view');
INSERT INTO permissions (name, description)
SELECT 'interview.manage', 'Schedule, reschedule, and cancel organization interviews'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name='interview.manage');
INSERT INTO permissions (name, description)
SELECT 'interview.feedback', 'Submit feedback for assigned interviews'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name='interview.feedback');

-- Make the permissions available to existing organizations and add the intended
-- least-privilege defaults to their interviewer and recruiter roles.
INSERT IGNORE INTO organization_permissions (organization_id, permission_id)
SELECT o.id, p.id
FROM organizations o
CROSS JOIN permissions p
WHERE p.name IN ('interview.view', 'interview.manage', 'interview.feedback');

INSERT IGNORE INTO organization_role_permissions (organization_id, role_id, permission_id)
SELECT available.organization_id, r.id, p.id
FROM organization_roles available
JOIN roles r ON r.id = available.role_id
JOIN permissions p ON
  (r.name = 'Interviewer' AND p.name IN ('interview.view', 'interview.feedback')) OR
  (r.name = 'Recruiter' AND p.name IN ('interview.view', 'interview.manage'));
