import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { coverUrl } from '../lib/images';

export function GameCover({
  src,
  title,
  large = false,
  className = '',
  eager = false,
}: {
  src: string;
  title: string;
  large?: boolean;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-ink-700 via-ink-800 to-ink-900 ${className}`}
        role="img"
        aria-label={`${title} (no cover image)`}
      >
        <Gamepad2 className="h-10 w-10 text-ink-500" aria-hidden />
      </div>
    );
  }

  return (
    <img
      src={coverUrl(src, large ? 1280 : 640)}
      alt=""
      width={large ? 1280 : 640}
      height={large ? 720 : 360}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
