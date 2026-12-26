import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { AuthController } from './auth.controller';
import { InitiateChapaPaymentDto } from '../storefront/dto/store-orders.dto';

describe('M2 Security Hardening Checks', () => {
  describe('H-02: Staff AuthController keeps refreshToken strictly in HttpOnly cookie', () => {
    const makeRes = () => {
      const headers = new Map<string, string>();
      return {
        setHeader: jest.fn((k: string, v: string) => headers.set(k.toLowerCase(), v)),
        getHeader: (k: string) => headers.get(k.toLowerCase()),
      };
    };

    it('login sets HttpOnly cookie and omits refreshToken from response body', async () => {
      const authService = {
        login: jest.fn().mockResolvedValue({
          accessToken: 'acc-1',
          refreshToken: 'secret-refresh-token',
          user: { id: 'u-1', email: 'a@eims.local' },
        }),
      };
      const ctrl = new AuthController(authService as never);
      const res = makeRes();
      const out = await ctrl.login(
        { email: 'a@eims.local', password: 'Password1!' },
        { ip: '127.0.0.1', headers: { 'x-forwarded-for': '9.9.9.9' } } as never,
        res as never,
      );

      expect(authService.login).toHaveBeenCalledWith(expect.anything(), '127.0.0.1');
      expect(res.getHeader('set-cookie')).toContain('eims_refresh=secret-refresh-token');
      expect(res.getHeader('set-cookie')).toContain('HttpOnly');
      expect(out).not.toHaveProperty('refreshToken');
      expect(out).toHaveProperty('accessToken', 'acc-1');
    });

    it('refresh reads only HttpOnly cookie and omits refreshToken from response body', async () => {
      const authService = {
        refresh: jest.fn().mockResolvedValue({
          accessToken: 'acc-2',
          refreshToken: 'rotated-secret',
          user: { id: 'u-1', email: 'a@eims.local' },
        }),
      };
      const ctrl = new AuthController(authService as never);
      const res = makeRes();
      const out = await ctrl.refresh(
        { ip: '127.0.0.1', headers: { cookie: 'eims_refresh=old-tok', 'x-forwarded-for': '9.9.9.9' } } as never,
        res as never,
      );

      expect(authService.refresh).toHaveBeenCalledWith('old-tok', '127.0.0.1');
      expect(res.getHeader('set-cookie')).toContain('eims_refresh=rotated-secret');
      expect(out).not.toHaveProperty('refreshToken');
      expect(out).toHaveProperty('accessToken', 'acc-2');
    });

    it('keeps strict brute-force limit (10/min) on login/forgot-password and higher limit (60/min) on refresh', () => {
      const loginLimit = Reflect.getMetadata('THROTTLER:LIMITdefault', AuthController.prototype.login);
      const forgotLimit = Reflect.getMetadata('THROTTLER:LIMITdefault', AuthController.prototype.forgotPassword);
      const refreshLimit = Reflect.getMetadata('THROTTLER:LIMITdefault', AuthController.prototype.refresh);
      expect(loginLimit).toBe(10);
      expect(forgotLimit).toBe(10);
      expect(refreshLimit).toBe(60);
    });
  });

  describe('H-03: InitiateChapaPaymentDto validation', () => {
    it('accepts valid orderNumber and trackingCode', async () => {
      const dto = plainToInstance(InitiateChapaPaymentDto, {
        orderNumber: 'ONL-000001',
        trackingCode: 'A1B2C3D4E5F6',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('rejects empty/short orderNumber and trackingCode', async () => {
      const dto = plainToInstance(InitiateChapaPaymentDto, {
        orderNumber: 'x',
        trackingCode: '',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThanOrEqual(2);
    });

    it('rejects non-whitelisted extra fields under strict ValidationPipe rules', async () => {
      const dto = plainToInstance(InitiateChapaPaymentDto, {
        orderNumber: 'ONL-000001',
        trackingCode: 'A1B2C3D4E5F6',
        amount: '0.01',
      });
      const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
      expect(errors.some((e) => e.property === 'amount')).toBe(true);
    });
  });
});
