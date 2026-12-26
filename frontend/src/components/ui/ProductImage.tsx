import { useEffect, useState } from 'react';

interface ProductImageProps {
  src?: string | null;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ProductImageProps['size']>, string> = {
  sm: 'h-10 w-10 rounded-lg',
  md: 'h-14 w-14 rounded-lg',
  lg: 'h-20 w-20 rounded-xl',
};

/**
 * Reusable product image thumbnail with a clean placeholder fallback when no
 * image URL is set or when an image fails to load.
 */
export function ProductImage({
  src,
  alt,
  size = 'md',
  className = '',
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`shrink-0 border border-gray-200 bg-white object-cover ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`${alt} placeholder`}
      className={`flex shrink-0 items-center justify-center border border-gray-200 bg-gray-50 text-gray-400 ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        className={size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'}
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
  );
}
