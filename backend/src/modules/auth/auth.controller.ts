import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { ClientIp, CurrentUser, Public } from '../../common/decorators';
import type { AppRequest, AuthUser } from '../../common/types';
import { AuthResult, AuthService, toPublicUser } from './auth.service';
import { PasskeyService } from './passkey.service';
import {
  AppleLoginDto,
  ChangePasswordDto,
  EmailDto,
  GoogleLoginDto,
  LoginDto,
  PasskeyLoginDto,
  PasskeyRegisterDto,
  PasskeyRenameDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
  TwoFactorChallengeDto,
  TwoFactorCodeDto,
} from './auth.dto';

const REFRESH_COOKIE = 'dasma_rt';

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passkeys: PasskeyService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  async register(@Req() req: AppRequest, @Body() dto: RegisterDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(req.tenant!, dto, { ip, userAgent: req.headers['user-agent'] });
    return this.respond(req, res, result);
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  async login(@Req() req: AppRequest, @Body() dto: LoginDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(req.tenant, dto.email, dto.password, { ip, userAgent: req.headers['user-agent'] }, dto.cartToken);
    if ('twoFactorRequired' in result) return result;
    return this.respond(req, res, result);
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @HttpCode(200)
  @Post('2fa/verify')
  async verifyTwoFactor(@Req() req: AppRequest, @Body() dto: TwoFactorChallengeDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.verifyTwoFactorChallenge(dto.challengeToken, dto.code, { ip, userAgent: req.headers['user-agent'] });
    return this.respond(req, res, result);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('apple')
  async apple(@Req() req: AppRequest, @Body() dto: AppleLoginDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.loginWithApple(req.tenant!, dto.idToken, { ip, userAgent: req.headers['user-agent'] }, dto);
    if ('twoFactorRequired' in result) return result;
    return this.respond(req, res, result);
  }

  // ─── Clés d'accès (passkeys : Face ID, empreinte) ─────────────────────────

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('passkey/login/options')
  passkeyLoginOptions(@Req() req: AppRequest) {
    return this.passkeys.loginOptions(req);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('passkey/login')
  async passkeyLogin(@Req() req: AppRequest, @Body() dto: PasskeyLoginDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.passkeys.login(req.tenant, dto.challengeToken, dto.response, { ip, userAgent: req.headers['user-agent'] }, dto.cartToken);
    return this.respond(req, res, result);
  }

  @HttpCode(200)
  @Post('passkey/register/options')
  passkeyRegisterOptions(@Req() req: AppRequest, @CurrentUser() user: AuthUser) {
    return this.passkeys.registrationOptions(req, user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('passkey/register')
  passkeyRegister(@Req() req: AppRequest, @CurrentUser() user: AuthUser, @Body() dto: PasskeyRegisterDto) {
    return this.passkeys.register(req, user.id, dto.challengeToken, dto.response, dto.name);
  }

  @Get('passkeys')
  listPasskeys(@CurrentUser() user: AuthUser) {
    return this.passkeys.list(user.id);
  }

  @Patch('passkeys/:id')
  renamePasskey(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PasskeyRenameDto) {
    return this.passkeys.rename(user.id, id, dto.name);
  }

  @Delete('passkeys/:id')
  removePasskey(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.passkeys.remove(user.id, id);
  }

  // ───────────────────────────────────────────────────────────────────────────

  @Public()
  @HttpCode(200)
  @Post('google')
  async google(@Req() req: AppRequest, @Body() dto: GoogleLoginDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.loginWithGoogle(req.tenant!, dto.idToken, { ip, userAgent: req.headers['user-agent'] }, dto);
    if ('twoFactorRequired' in result) return result;
    return this.respond(req, res, result);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: AppRequest, @Body() dto: RefreshDto, @ClientIp() ip: string, @Res({ passthrough: true }) res: Response) {
    const token = dto.refreshToken ?? req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException('Session expirée');
    const result = await this.auth.refresh(token, { ip, userAgent: req.headers['user-agent'] });
    return this.respond(req, res, result);
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(@Req() req: AppRequest, @Body() dto: RefreshDto, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(dto.refreshToken ?? req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { loggedOut: true };
  }

  @HttpCode(200)
  @Post('logout-all')
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logoutAll(user.id);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { loggedOut: true };
  }

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return toPublicUser(row);
  }

  @Public()
  @HttpCode(200)
  @Post('verify-email')
  verifyEmail(@Body() dto: TokenDto) {
    return this.auth.verifyEmail(dto.token);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('resend-verification')
  async resendVerification(@CurrentUser() user: AuthUser) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await this.auth.sendVerification(row);
    return { sent: true };
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('forgot-password')
  forgot(@Req() req: AppRequest, @Body() dto: EmailDto) {
    return this.auth.forgotPassword(req.tenant?.id, dto.email);
  }

  @Public()
  @HttpCode(200)
  @Post('reset-password')
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @HttpCode(200)
  @Post('change-password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }

  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser() user: AuthUser) {
    return this.auth.setupTwoFactor(user.id);
  }

  @HttpCode(200)
  @Post('2fa/enable')
  enableTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: TwoFactorCodeDto) {
    return this.auth.enableTwoFactor(user.id, dto.code);
  }

  @HttpCode(200)
  @Post('2fa/disable')
  disableTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: TwoFactorCodeDto) {
    return this.auth.disableTwoFactor(user.id, dto.code);
  }

  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Web : refresh token en cookie httpOnly (inaccessible au JavaScript).
   * Application mobile (en-tête X-Client: mobile) : refresh token renvoyé dans le corps.
   */
  private respond(req: AppRequest, res: Response, result: AuthResult) {
    res.cookie(REFRESH_COOKIE, result.refreshToken, { ...this.cookieOptions(), expires: result.refreshExpiresAt });
    const isMobile = req.headers['x-client'] === 'mobile';
    return {
      user: result.user,
      accessToken: result.accessToken,
      ...(isMobile ? { refreshToken: result.refreshToken, refreshExpiresAt: result.refreshExpiresAt } : {}),
    };
  }

  private cookieOptions() {
    // Tolère une valeur saisie avec des guillemets ou des espaces (ex. "" collé dans Render) : un domaine invalide ferait échouer la connexion
    const domain = (this.config.get<string>('COOKIE_DOMAIN') ?? '').replace(/["'\s]/g, '') || undefined;
    return {
      httpOnly: true,
      // HTTPS obligatoire pour le cookie de session en production (sauf COOKIE_SECURE=false explicite)
      secure: this.config.get<boolean | undefined>('COOKIE_SECURE') ?? this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax' as const,
      path: '/',
      domain,
    };
  }
}
