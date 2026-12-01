import React from 'react';
import { useMediaBlobUrl } from '../hooks/useMediaBlobUrl';

interface ProductImageProps {
  blobId: string | null | undefined;
  alt: string;
  className?: string;
  refreshKey?: number;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  blobId,
  alt,
  className = 'w-full h-full object-cover',
  refreshKey = 0,
}) => {
  const url = useMediaBlobUrl(blobId, refreshKey);

  return (
    <img
      src={url || '/product-placeholder.svg'}
      alt={alt}
      className={className}
      onError={(e) => {
        const target = e.currentTarget;
        if (!target.src.endsWith('/product-placeholder.svg')) {
          target.src = '/product-placeholder.svg';
        }
      }}
    />
  );
};
