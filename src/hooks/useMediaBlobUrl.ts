import { useEffect, useState } from 'react';
import { getMediaBlob } from '../db/database';

export function useMediaBlobUrl(blobId: string | null | undefined, refreshKey = 0): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!blobId) {
      setUrl(null);
      return;
    }

    getMediaBlob(blobId)
      .then((record) => {
        if (!active) return;
        if (record && record.blob) {
          objectUrl = URL.createObjectURL(record.blob);
          setUrl(objectUrl);
        } else {
          setUrl(null);
        }
      })
      .catch(() => {
        if (active) setUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [blobId, refreshKey]);

  return url;
}
