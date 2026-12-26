import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  ProductImageField,
  validateProductImageFile,
} from './ProductImageField';

describe('validateProductImageFile', () => {
  it('accepts valid PNG, JPG, JPEG, and WEBP files up to 5 MB', () => {
    expect(validateProductImageFile(new File(['a'], 'p.png', { type: 'image/png' }))).toBeNull();
    expect(validateProductImageFile(new File(['a'], 'p.jpg', { type: 'image/jpeg' }))).toBeNull();
    expect(validateProductImageFile(new File(['a'], 'p.jpeg', { type: 'image/jpeg' }))).toBeNull();
    expect(validateProductImageFile(new File(['a'], 'p.webp', { type: 'image/webp' }))).toBeNull();
  });

  it('rejects unsupported file types and oversized files (> 5 MB)', () => {
    expect(validateProductImageFile(new File(['a'], 'p.svg', { type: 'image/svg+xml' }))).toContain('PNG, JPG, JPEG, and WEBP');
    expect(validateProductImageFile(new File(['a'], 'p.gif', { type: 'image/gif' }))).toContain('PNG, JPG, JPEG, and WEBP');

    const big = new File([new Uint8Array(MAX_PRODUCT_IMAGE_BYTES + 1)], 'big.png', {
      type: 'image/png',
    });
    expect(validateProductImageFile(big)).toContain('5 MB');
  });
});

describe('ProductImageField', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-preview'),
      revokeObjectURL: vi.fn(),
    });
  });

  it('shows preview, replace, and remove controls for selected image', () => {
    const onSelectFile = vi.fn();
    const onRemove = vi.fn();
    const file = new File(['abc'], 'phone.png', { type: 'image/png' });

    const { rerender } = render(
      <ProductImageField
        selectedFile={null}
        removed={false}
        onSelectFile={onSelectFile}
        onRemove={onRemove}
      />,
    );

    expect(screen.getByRole('button', { name: /upload image/i })).toBeInTheDocument();

    const input = screen.getByTestId('product-image-input');
    fireEvent.change(input, { target: { files: [file] } });
    expect(onSelectFile).toHaveBeenCalledWith(file);

    rerender(
      <ProductImageField
        selectedFile={file}
        removed={false}
        onSelectFile={onSelectFile}
        onRemove={onRemove}
      />,
    );

    expect(screen.getByAltText(/product preview/i)).toHaveAttribute('src', 'blob:mock-preview');
    expect(screen.getByRole('button', { name: /replace image/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('shows existing persisted image and hides it when removed', () => {
    const { rerender } = render(
      <ProductImageField
        existingUrl="/api/v1/uploads/products/test.png"
        selectedFile={null}
        removed={false}
        onSelectFile={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByAltText(/product preview/i)).toHaveAttribute(
      'src',
      '/api/v1/uploads/products/test.png',
    );

    rerender(
      <ProductImageField
        existingUrl="/api/v1/uploads/products/test.png"
        selectedFile={null}
        removed={true}
        onSelectFile={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.queryByAltText(/product preview/i)).not.toBeInTheDocument();
  });
});
