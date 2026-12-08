interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 20, className }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      aria-hidden="true"
      className={className}
    >
      <path
        fill="var(--text-primary)"
        d="M 52 28 H 94 A 24 24 0 0 1 118 52 V 112 A 6 6 0 0 1 112 118 H 52 A 24 24 0 0 1 28 94 V 52 A 24 24 0 0 1 52 28 Z"
      />
      <path
        fill="var(--text-primary)"
        d="M 52 138 H 112 A 6 6 0 0 1 118 144 V 204 A 24 24 0 0 1 94 228 H 52 A 24 24 0 0 1 28 204 V 162 A 24 24 0 0 1 52 138 Z"
      />
      <path
        fill="var(--text-primary)"
        d="M 144 138 H 204 A 24 24 0 0 1 228 162 V 204 A 24 24 0 0 1 204 228 H 162 A 24 24 0 0 1 138 204 V 144 A 6 6 0 0 1 144 138 Z"
      />
      <circle cx="183" cy="73" r="46" fill="var(--accent-primary)" />
    </svg>
  );
}
