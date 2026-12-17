
import pool from "../config/database.js";

export async function getAllPermissions() {
  const [rows] = await pool.execute(
    `SELECT id, name, description
     FROM permissions
     ORDER BY name ASC`
  );

  return rows;
}

// Get permissions for a specific organization's role
export async function getPermissionsByRoleId(
  organizationId,
  roleId
) {
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.description
     FROM permissions p
     INNER JOIN organization_role_permissions orp
       ON orp.permission_id = p.id
     WHERE orp.organization_id = ?
       AND orp.role_id = ?
     UNION ALL
     SELECT NULL AS id, 'offer.approve' AS name, 'Approve or reject candidate offers' AS description
     FROM organization_roles available
     INNER JOIN roles r ON r.id = available.role_id
     WHERE available.organization_id = ? AND available.role_id = ?
       AND LOWER(TRIM(r.name)) LIKE '%hiring manager%'
       AND NOT EXISTS (
         SELECT 1 FROM permissions p
         INNER JOIN organization_role_permissions orp ON orp.permission_id = p.id
         WHERE p.name = 'offer.approve'
           AND orp.organization_id = available.organization_id
           AND orp.role_id = available.role_id
       )
     ORDER BY name ASC`,
    [organizationId, roleId, organizationId, roleId]
  );

  return rows;
}

// Replace permissions for one organization's role
export async function replaceRolePermissions(
  organizationId,
  roleId,
  permissionIds
) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Validate organization
    const [organizations] = await connection.execute(
      "SELECT id FROM organizations WHERE id = ?",
      [organizationId]
    );

    if (organizations.length === 0) {
      const error = new Error("Organization not found");
      error.statusCode = 404;
      throw error;
    }

    // Validate role
    const [roles] = await connection.execute(
      `SELECT r.id, r.name
       FROM organization_roles available
       INNER JOIN roles r ON r.id = available.role_id
       WHERE available.organization_id = ? AND r.id = ?
       LIMIT 1`,
      [organizationId, roleId]
    );

    if (roles.length === 0) {
      const error = new Error("Role is not configured for this organization");
      error.statusCode = 404;
      throw error;
    }

    if (roles[0].name === "Organization Admin") {
      const error = new Error("Organization Admin role permissions cannot be modified");
      error.statusCode = 403;
      throw error;
    }

    // Only globally defined permissions may be granted. Add selected permissions
    // to this organization's availability so newer permissions work for existing orgs.
    if (permissionIds.length > 0) {
      const placeholders = permissionIds.map(() => "?").join(", ");

      const [permissions] = await connection.execute(
        `SELECT id FROM permissions WHERE id IN (${placeholders})`,
        permissionIds
      );

      if (permissions.length !== permissionIds.length) {
        const error = new Error("One or more permissions are invalid or unavailable to this organization");
        error.statusCode = 400;
        throw error;
      }

      await connection.execute(
        `INSERT IGNORE INTO organization_permissions (organization_id, permission_id)
         SELECT ?, id FROM permissions WHERE id IN (${placeholders})`,
        [organizationId, ...permissionIds]
      );
    }

    // Delete only this organization's role permissions
    await connection.execute(
      `DELETE FROM organization_role_permissions
       WHERE organization_id = ?
       AND role_id = ?`,
      [organizationId, roleId]
    );

    // Insert updated permissions
    if (permissionIds.length > 0) {
      const values = permissionIds.map(() => "(?, ?, ?)").join(", ");

      const parameters = permissionIds.flatMap((permissionId) => [
        organizationId,
        roleId,
        permissionId,
      ]);

      await connection.execute(
        `INSERT INTO organization_role_permissions
         (organization_id, role_id, permission_id)
         VALUES ${values}`,
        parameters
      );
    }

    await connection.commit();

    return getPermissionsByRoleId(organizationId, roleId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
