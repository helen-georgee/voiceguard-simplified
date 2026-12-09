import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { DbService } from '../common/db.service';
import { JwtAuthGuard, Roles, RolesGuard } from '../common/auth.guard';

@Controller('api')
export class AdminController {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  @Get('health')
  async health() {
    try {
      await this.db.query('SELECT 1');
      return { status: 'ok', db: 'connected', timestamp: new Date().toISOString() };
    } catch (err: any) {
      throw new ServiceUnavailableException(`Database disconnected: ${err.message}`);
    }
  }

  @Get('v1/users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async listUsers() {
    const { rows } = await this.db.query(
      'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC',
    );
    return rows;
  }

  @Patch('v1/users/:id/role')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async updateRole(@Param('id') id: string, @Body() body: { role?: string }, @Req() req: any) {
    const role = body?.role;
    if (!role || !['ADMIN', 'AUDITOR', 'VIEWER'].includes(role)) {
      throw new BadRequestException('Role must be ADMIN, AUDITOR, or VIEWER');
    }

    const { rows } = await this.db.query(
      'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role, created_at',
      [role, id],
    );
    if (rows.length === 0) throw new NotFoundException('User not found');

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'ROLE_UPDATED', 'USER', $2, $3)`,
      [req.user.id, rows[0].id, `Changed ${rows[0].email} role to ${role}`],
    );

    return rows[0];
  }

  @Delete('v1/users/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async deleteUser(@Param('id') id: string, @Req() req: any) {
    if (id === req.user.id) {
      throw new BadRequestException('Cannot delete your own admin account');
    }
    const { rowCount } = await this.db.query('DELETE FROM users WHERE id = $1', [id]);
    if (rowCount === 0) throw new NotFoundException('User not found');
    return { success: true };
  }

  @Get('v1/logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async listLogs(@Query('page') pageRaw?: string, @Query('limit') limitRaw?: string) {
    const page = Math.max(1, parseInt(pageRaw || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(limitRaw || '20', 10) || 20));
    const offset = (page - 1) * limit;

    const countRes = await this.db.query('SELECT COUNT(*)::int AS total FROM activity_logs');
    const total = countRes.rows[0].total;

    const { rows } = await this.db.query(
      `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.created_at,
              u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
       FROM activity_logs l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );

    return { items: rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
}
