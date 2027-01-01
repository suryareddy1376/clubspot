interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 24, className = "" }: BrandMarkProps) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/club-logo.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={`object-contain ${className}`.trim()}
    />
  );
}
