import type { ReactNode } from 'react';

interface IconProps {
  size?: number;
}

function Svg({ size = 16, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const IconCalendar = (p: IconProps = {}) => (
  <Svg {...p}>
    <rect x="2" y="3" width="12" height="11" rx="1.5" />
    <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
  </Svg>
);
export const IconList = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />
  </Svg>
);
export const IconTag = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M2 2.5h5.5l6.5 6.5-5 5-6.5-6.5z" />
    <path d="M5 5.5h.01" />
  </Svg>
);
export const IconShare = (p: IconProps = {}) => (
  <Svg {...p}>
    <circle cx="4" cy="8" r="1.75" />
    <circle cx="12" cy="3.5" r="1.75" />
    <circle cx="12" cy="12.5" r="1.75" />
    <path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7" />
  </Svg>
);
export const IconChevronDown = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M3.5 6l4.5 4.5L12.5 6" />
  </Svg>
);
export const IconClose = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
  </Svg>
);
export const IconBack = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M13 8H3M7.5 3.5L3 8l4.5 4.5" />
  </Svg>
);
export const IconPlus = (p: IconProps = {}) => (
  <Svg {...p}>
    <path d="M8 2.5v11M2.5 8h11" />
  </Svg>
);
export const IconMore = (p: IconProps = {}) => (
  <Svg {...p}>
    <circle cx="3.5" cy="8" r="1" fill="currentColor" />
    <circle cx="8" cy="8" r="1" fill="currentColor" />
    <circle cx="12.5" cy="8" r="1" fill="currentColor" />
  </Svg>
);
