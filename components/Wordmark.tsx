export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M7 6.5h18A3.5 3.5 0 0 1 28.5 10v9A3.5 3.5 0 0 1 25 22.5h-8.2L10.5 27v-4.5H7A3.5 3.5 0 0 1 3.5 19V10A3.5 3.5 0 0 1 7 6.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M10 13.5h12M10 18h7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
