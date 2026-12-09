import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DbService } from '../common/db.service';
import { JwtAuthGuard, Roles, RolesGuard } from '../common/auth.guard';

@Controller('api/v1/rules')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RulesController {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  @Get()
  async list() {
    const { rows } = await this.db.query(
      'SELECT * FROM checklist_rules WHERE is_active = TRUE ORDER BY created_at ASC',
    );
    return rows;
  }

  @Post()
  @Roles('ADMIN')
  async create(@Body() body: any, @Req() req: any) {
    const { name, description = '', requiredPhrase, category = 'General', points = 10, isCriticalFail = false } =
      body || {};
    if (!name || !requiredPhrase) {
      throw new BadRequestException('Rule name and requiredPhrase are required');
    }
    if (Number(points) < 0) {
      throw new BadRequestException('Points must be 0 or greater');
    }

    const { rows } = await this.db.query(
      `INSERT INTO checklist_rules (name, description, required_phrase, category, points, is_critical_fail)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, description, requiredPhrase, category, Number(points), Boolean(isCriticalFail)],
    );

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'RULE_CREATED', 'RULE', $2, $3)`,
      [req.user.id, rows[0].id, `Created rule "${rows[0].name}"`],
    );

    return rows[0];
  }

  @Put(':id')
  @Roles('ADMIN')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const existing = await this.db.query('SELECT * FROM checklist_rules WHERE id = $1', [id]);
    if (existing.rows.length === 0) throw new NotFoundException('Rule not found');

    const cur = existing.rows[0];
    const { name, description, requiredPhrase, category, points, isCriticalFail } = body || {};

    const { rows } = await this.db.query(
      `UPDATE checklist_rules
       SET name = $1, description = $2, required_phrase = $3, category = $4, points = $5, is_critical_fail = $6
       WHERE id = $7
       RETURNING *`,
      [
        name ?? cur.name,
        description ?? cur.description,
        requiredPhrase ?? cur.required_phrase,
        category ?? cur.category,
        points !== undefined ? Number(points) : cur.points,
        isCriticalFail !== undefined ? Boolean(isCriticalFail) : cur.is_critical_fail,
        id,
      ],
    );

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'RULE_UPDATED', 'RULE', $2, $3)`,
      [req.user.id, rows[0].id, `Updated rule "${rows[0].name}"`],
    );

    return rows[0];
  }

  @Delete(':id')
  @Roles('ADMIN')
  async remove(@Param('id') id: string, @Req() req: any) {
    const { rowCount } = await this.db.query('DELETE FROM checklist_rules WHERE id = $1', [id]);
    if (rowCount === 0) throw new NotFoundException('Rule not found');

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'RULE_DELETED', 'RULE', $2, $3)`,
      [req.user.id, id, `Deleted rule ${id}`],
    );

    return { success: true };
  }
}
