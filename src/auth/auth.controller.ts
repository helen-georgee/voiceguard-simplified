import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import bcrypt from 'bcrypt';
import { DbService } from '../common/db.service';
import {
  generateRefreshToken,
  hashToken,
  JwtAuthGuard,
  signAccessToken,
} from '../common/auth.guard';

const REFRESH_DAYS = 7;

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  private async issueTokenPair(user: { id: string; name: string; email: string; role: string }) {
    const accessToken = signAccessToken(user);
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400 * 1000);

    await this.db.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
      [user.id, hashToken(refreshToken), expiresAt],
    );

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  }

  @Post('register')
  async register(@Body() body: { name?: string; email?: string; password?: string }) {
    const { name, email, password } = body || {};
    if (!name || !email || !password || password.length < 6) {
      throw new BadRequestException('Name, valid email, and password (6+ chars) are required');
    }

    const normalizedEmail = email.toLowerCase();
    const existing = await this.db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const inserted = await this.db.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'VIEWER')
       RETURNING id, name, email, role`,
      [name, normalizedEmail, passwordHash],
    );

    const user = inserted.rows[0];
    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'USER_REGISTERED', 'USER', $2, $3)`,
      [user.id, user.id, `${user.email} registered as VIEWER`],
    );

    return this.issueTokenPair(user);
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email?: string; password?: string }) {
    const { email, password } = body || {};
    if (!email || !password) {
      throw new BadRequestException('Email and password are required');
    }

    const result = await this.db.query(
      'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
      [email.toLowerCase()],
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'USER_LOGIN', 'USER', $2, $3)`,
      [user.id, user.id, `${user.email} signed in`],
    );

    return this.issueTokenPair(user);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: { refreshToken?: string }) {
    const { refreshToken } = body || {};
    if (!refreshToken) {
      throw new BadRequestException('Refresh token is required');
    }

    const tokenHash = hashToken(refreshToken);
    const found = await this.db.query(
      `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked, u.name, u.email, u.role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1`,
      [tokenHash],
    );

    const record = found.rows[0];
    if (!record || record.revoked || new Date(record.expires_at) < new Date()) {
      throw new UnauthorizedException('Refresh token is invalid or expired');
    }

    await this.db.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1', [record.id]);
    const user = { id: record.user_id, name: record.name, email: record.email, role: record.role };
    return this.issueTokenPair(user);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Body() body: { refreshToken?: string }) {
    if (body?.refreshToken) {
      await this.db.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [
        hashToken(body.refreshToken),
      ]);
    }
    return { success: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: any) {
    return { user: req.user };
  }
}
