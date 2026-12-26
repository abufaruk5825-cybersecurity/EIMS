import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const PRODUCT_IMAGE_PUBLIC_PREFIX = '/api/v1/uploads/products/';
export const PRODUCT_UPLOAD_DIR = path.resolve(
  process.cwd(),
  'uploads',
  'products',
);

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const LOCAL_FILENAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Verifies real binary magic bytes so spoofed files (e.g. HTML/SVG/EXE renamed
 * to .png) are rejected regardless of declared MIME type or filename extension.
 */
export function detectImageExtensionFromMagic(buffer: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }

  // WEBP: "RIFF" <4 bytes> "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
}

export function validateAndSaveProductImage(file: UploadedImageFile): {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
} {
  if (!file || !file.buffer) {
    throw new BadRequestException('Image file is required');
  }

  if (file.size <= 0 || file.buffer.length <= 0) {
    throw new BadRequestException('Uploaded image file is empty');
  }

  if (file.size > PRODUCT_IMAGE_MAX_BYTES || file.buffer.length > PRODUCT_IMAGE_MAX_BYTES) {
    throw new BadRequestException('Image size must not exceed 5 MB');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new BadRequestException('Only PNG, JPG, JPEG, and WEBP images are allowed');
  }

  if (!ALLOWED_MIME_TYPES.has((file.mimetype || '').toLowerCase())) {
    throw new BadRequestException('Invalid image MIME type. Allowed: image/png, image/jpeg, image/webp');
  }

  const detectedExt = detectImageExtensionFromMagic(file.buffer);
  if (!detectedExt) {
    throw new BadRequestException('File content is not a valid PNG, JPG, or WEBP image');
  }

  const expectedFromMime =
    file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
  if (detectedExt !== expectedFromMime) {
    throw new BadRequestException('Image file content does not match declared file type');
  }

  fs.mkdirSync(PRODUCT_UPLOAD_DIR, { recursive: true });

  const filename = `${randomUUID()}.${detectedExt}`;
  const destination = path.resolve(PRODUCT_UPLOAD_DIR, filename);

  // Defense-in-depth: ensure resolved path stays strictly inside PRODUCT_UPLOAD_DIR
  if (!destination.startsWith(`${PRODUCT_UPLOAD_DIR}${path.sep}`)) {
    throw new BadRequestException('Invalid storage path');
  }

  fs.writeFileSync(destination, file.buffer, { flag: 'wx' });

  return {
    url: `${PRODUCT_IMAGE_PUBLIC_PREFIX}${filename}`,
    filename,
    mimeType: detectedExt === 'png' ? 'image/png' : detectedExt === 'webp' ? 'image/webp' : 'image/jpeg',
    size: file.buffer.length,
  };
}

/**
 * Safely deletes a locally stored product image only when the URL matches our
 * strict UUID storage prefix (external/legacy URLs are never touched).
 */
export function removeLocalProductImageFile(imageUrl?: string | null): void {
  if (!imageUrl || !imageUrl.startsWith(PRODUCT_IMAGE_PUBLIC_PREFIX)) return;
  const filename = imageUrl.slice(PRODUCT_IMAGE_PUBLIC_PREFIX.length);
  if (!LOCAL_FILENAME_RE.test(filename)) return;

  const target = path.resolve(PRODUCT_UPLOAD_DIR, filename);
  if (!target.startsWith(`${PRODUCT_UPLOAD_DIR}${path.sep}`)) return;

  try {
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  } catch {
    // Best-effort cleanup; never break a successful DB update
  }
}
