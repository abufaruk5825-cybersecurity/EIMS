import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_PRODUCT_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;

export function validateProductImageFile(file: File): string | null {
  const mimeOk = (ALLOWED_PRODUCT_IMAGE_TYPES as readonly string[]).includes(
    file.type.toLowerCase(),
  );
  const extOk = ALLOWED_EXT_RE.test(file.name);
  if (!mimeOk || !extOk) {
    return 'Only PNG, JPG, JPEG, and WEBP image files are supported.';
  }
  if (file.size <= 0) {
    return 'The selected image file is empty.';
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return 'Image size must be 5 MB or smaller.';
  }
  return null;
}

interface ProductImageFieldProps {
  /** Existing persisted image URL (e.g. when editing a product). */
  existingUrl?: string | null;
  /** Newly selected local file pending upload on form submit. */
  selectedFile: File | null;
  /** True when the user explicitly removed the existing image. */
  removed: boolean;
  onSelectFile: (file: File | null) => void;
  onRemove: () => void;
  disabled?: boolean;
}

/**
 * Optional product image picker with client-side format/size validation,
 * instant preview before saving, replace, and remove controls.
 */
export function ProductImageField({
  existingUrl,
  selectedFile,
  removed,
  onSelectFile,
  onRemove,
  disabled,
}: ProductImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const previewUrl = objectUrl ?? (!removed ? existingUrl ?? null : null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so picking the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    const err = validateProductImageFile(file);
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    onSelectFile(file);
  };

  return (
    <div className="w-full">
      <label className="mb-1 block text-xs font-semibold text-gray-700">
        Product Image <span className="font-normal text-gray-400">(optional)</span>
      </label>

      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-gray-300 bg-gray-50/60 p-3">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Product preview"
            className="h-20 w-20 shrink-0 rounded-lg border border-gray-200 bg-white object-cover"
          />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-400">
            <svg
              className="h-7 w-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1.5">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            disabled={disabled}
            className="hidden"
            data-testid="product-image-input"
          />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
            >
              {previewUrl ? 'Replace Image' : 'Upload Image'}
            </Button>
            {previewUrl && (
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={disabled}
                onClick={() => {
                  setValidationError(null);
                  onRemove();
                }}
              >
                Remove
              </Button>
            )}
          </div>

          <p className="text-[11px] text-gray-500">
            PNG, JPG, JPEG, or WEBP · Max 5 MB
            {selectedFile ? ` · Selected: ${selectedFile.name}` : ''}
          </p>
        </div>
      </div>

      {validationError && (
        <p className="mt-1 text-xs text-red-500">{validationError}</p>
      )}
    </div>
  );
}
