export function BrandMark({ size = 32, decorative = false }: { size?: number; decorative?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'LoFi logo'}
      aria-hidden={decorative ? true : undefined}
    >
      <path d="M 23 7.9 C 25.3 7.9 37.8 7.9 41 7.9 C 44.3 7.9 47.8 8 49.1 8 C 50.4 8.1 50.9 8.3 51.4 8.4 C 51.9 8.5 52.7 8.8 53 8.9 C 53.4 9.1 53.9 9.5 54.2 9.8 C 54.4 10 54.9 10.6 55 11 C 55.2 11.3 55.5 12.1 55.6 12.5 C 55.7 13 55.9 13.6 55.9 14.9 C 56 16.2 56 19.7 56.1 23 C 56.1 26.3 56 37.8 56 41 C 56 44.3 55.9 47.8 55.9 49.1 C 55.8 50.4 55.6 50.9 55.5 51.4 C 55.4 51.9 55.1 52.7 55 53 C 54.8 53.3 54.4 53.9 54.1 54.2 C 53.9 54.4 53.3 54.8 53 55 C 52.6 55.1 51.9 55.4 51.4 55.5 C 50.9 55.6 50.4 55.8 49.1 55.9 C 47.8 55.9 44.3 56 41 56 C 37.8 56 26.3 56 23 56 C 19.7 55.9 16.2 55.9 14.9 55.8 C 13.6 55.8 13.1 55.6 12.6 55.5 C 12.1 55.4 11.3 55.1 11 54.9 C 10.7 54.8 10.1 54.3 9.9 54.1 C 9.6 53.8 9.2 53.3 9.1 53 C 8.9 52.6 8.6 51.9 8.5 51.4 C 8.4 50.9 8.3 50.4 8.2 49.1 C 8.1 47.8 8.1 44.2 8.1 41 C 8.1 37.7 8.1 26.3 8.1 23 C 8.1 19.8 8.1 16.2 8.1 14.9 C 8.2 13.6 8.3 13.1 8.4 12.6 C 8.5 12.1 8.8 11.3 9 11 C 9.2 10.7 9.6 10.1 9.8 9.8 C 10.1 9.6 10.6 9.2 11 9 C 11.3 8.8 12.1 8.5 12.6 8.4 C 13.1 8.3 13.6 8.1 14.9 8 C 16.2 8 22 7.9 23 7.9 C 24 7.9 20.8 7.9 23 7.9 Z" fill="#FFFFFF" stroke="#181714" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 20 18 C 20.5 25 19.5 34 20 41 C 20.5 44.5 24 45 29 43.5" fill="none" stroke="#181714" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 37 44 C 36.5 36 37.5 26 37 18" fill="none" stroke="#181714" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 37 18 C 41 17 45 17 48 18" fill="none" stroke="#181714" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 37 30 C 41 29 44 29 46.5 30" fill="none" stroke="#181714" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
