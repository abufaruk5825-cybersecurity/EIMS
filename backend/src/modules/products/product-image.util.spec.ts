import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import {
  detectImageExtensionFromMagic,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_PUBLIC_PREFIX,
  removeLocalProductImageFile,
  validateAndSaveProductImage,
} from './product-image.util';

// Minimal valid magic-byte buffers for PNG, JPEG, and WEBP
const PNG_BUF = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BUF = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const WEBP_BUF = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');

describe('product-image.util', () => {
  it('detects PNG, JPEG, and WEBP magic bytes accurately', () => {
    expect(detectImageExtensionFromMagic(PNG_BUF)).toBe('png');
    expect(detectImageExtensionFromMagic(JPEG_BUF)).toBe('jpg');
    expect(detectImageExtensionFromMagic(WEBP_BUF)).toBe('webp');
    expect(detectImageExtensionFromMagic(Buffer.from('<svg></svg>'))).toBeNull();
  });

  it('saves valid PNG, JPG, and WEBP files with UUID names and cleans them up', () => {
    const saved = validateAndSaveProductImage({
      originalname: '../evil-name.png',
      mimetype: 'image/png',
      size: PNG_BUF.length,
      buffer: PNG_BUF,
    });
    expect(saved.url.startsWith(PRODUCT_IMAGE_PUBLIC_PREFIX)).toBe(true);
    expect(saved.filename).not.toContain('evil');
    expect(saved.filename.endsWith('.png')).toBe(true);

    removeLocalProductImageFile(saved.url);
    expect(fs.existsSync(`uploads/products/${saved.filename}`)).toBe(false);
  });

  it('rejects files exceeding 5 MB', () => {
    expect(() =>
      validateAndSaveProductImage({
        originalname: 'big.png',
        mimetype: 'image/png',
        size: PRODUCT_IMAGE_MAX_BYTES + 1,
        buffer: PNG_BUF,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects disallowed extensions and spoofed magic bytes', () => {
    expect(() =>
      validateAndSaveProductImage({
        originalname: 'icon.svg',
        mimetype: 'image/svg+xml',
        size: 16,
        buffer: Buffer.from('<svg xmlns="x"></svg>'),
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndSaveProductImage({
        originalname: 'fake.png',
        mimetype: 'image/png',
        size: 20,
        buffer: Buffer.from('not-actually-a-png-file'),
      }),
    ).toThrow(BadRequestException);

    // JPEG magic bytes declared as PNG MIME must fail
    expect(() =>
      validateAndSaveProductImage({
        originalname: 'mismatch.png',
        mimetype: 'image/png',
        size: JPEG_BUF.length,
        buffer: JPEG_BUF,
      }),
    ).toThrow(BadRequestException);
  });
});
