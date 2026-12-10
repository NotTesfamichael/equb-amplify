import { useEffect, useState } from 'react';
import { store } from '../store';

export function ReceiptImage({ receiptKey, alt }: { receiptKey: string; alt: string }) {
  // undefined: still loading; null: no image.
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    void store.receiptUrl(receiptKey).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [receiptKey]);
  if (url === undefined) return <span className="receipt-shot sk" aria-busy="true" aria-label="Loading receipt" />;
  if (!url) return <div className="receipt-shot empty">No image</div>;
  return (
    <a className="receipt-shot" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={alt} />
    </a>
  );
}
