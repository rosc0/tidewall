import type { ReactNode } from 'react';

/** Hand-drawn icons on a 24 by 24 grid. They take the colour of the text around them. */
const shapes: Record<string, ReactNode> = {
  axe: <><path d="M14.2 7.2 5 20.4l-1.9-1.3 9.3-13.2z" /><path d="M11.4 3.2c3.6-1.7 7.600.1 9.600 4.300-2.200-.3-3.800.6-4.700 2.900l-6.200-4.300z" /></>,
  pick: <><path d="M12.900 8.200 5.200 20.800l-2-1.200 7.700-12.600z" /><path d="M3.500 5.500C9 1.800 17 4 21.200 11.600 16.600 8 10.500 5.800 3.500 5.500z" /></>,
  tower: <><path d="M12 1.500 4.500 8h15z" /><path d="M6 9.500h12v3.700H6z" /><path d="M7.300 14.500h2.200L8 22.500H5.700zM16.700 14.500h-2.200l1.500 8h2.300z" /><path d="m8.600 17 6.800 0 .3 1.700H8.300z" /></>,
  raise: <><path d="M12 2l5.500 6H14v5h-4V8H6.500z" /><path d="M3 15.500h18V18H3zM5 19.500h14V22H5z" /></>,
  lower: <><path d="M12 13 6.500 7H10V2h4v5h3.500z" /><path d="M3 15.500h4.500c1 2.700 8 2.700 9 0H21V22H3z" /></>,
  wood: <><path d="M3 9.500 15.500 4l5 2.500v6L8 18z" opacity=".55" /><ellipse cx="6" cy="14" rx="4" ry="5" /></>,
  stone: <><path d="M3 17.500 6 8l6-4 6.500 3L22 17l-5 3.500H7z" opacity=".55" /><path d="M6 8l6-4 6.500 3-5.500 5z" /></>,
  heart: <path d="M12 21C4 15 2.200 11.400 2.200 8.200 2.200 5 4.500 3 7.200 3c2 0 3.700 1 4.800 2.800C13.100 4 14.800 3 16.800 3c2.700 0 5 2 5 5.200 0 3.200-1.800 6.800-9.800 12.800z" />,
  energy: <path d="M14 1.500 4.500 13.500H11L9.500 22.500 19.500 10H13z" />,
  raider: <><path d="M12 2c4.500 0 7 3 7 7v3h-4.500V9.500h-5V12H5V9c0-4 2.500-7 7-7z" /><path d="M7 13.500h10V17l-5 5-5-5z" opacity=".6" /></>,
  swimmer: <><circle cx="16.500" cy="7.500" r="3" /><path d="m3.500 13 7.500-7 5.500 7z" /><path d="M2 16.500c2.500-2 4.500-2 6.700 0 2.200 2 4.400 2 6.600 0 2.200-2 4.200-2 6.700 0V20c-2.500-2-4.500-2-6.700 0-2.200 2-4.400 2-6.600 0-2.200-2-4.200-2-6.700 0z" opacity=".6" /></>,
  target: <path fillRule="evenodd" d="M11 1h2v3.100A8 8 0 0 1 19.900 11H23v2h-3.100A8 8 0 0 1 13 19.900V23h-2v-3.100A8 8 0 0 1 4.100 13H1v-2h3.100A8 8 0 0 1 11 4.100zm1 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z" />,
  help: <path d="M8 8.500C8 5.500 10 4 12.300 4c2.400 0 4.300 1.500 4.300 3.900 0 3.400-3.500 3.600-3.500 6.600h-2.600c0-4 3.300-4.200 3.300-6.400 0-1-.7-1.700-1.700-1.700s-1.700.8-1.700 2.100zM10.300 17h3v3h-3z" />,
  forest: <path d="M12 2l5 7h-3l5 7h-5.500v6h-3v-6H5l5-7H7z" />,
  lighthouse: <path d="M9 6V4l3-2.500L15 4v2zm-.5 1.500h7l1.500 15H7z" />,
};

export function Icon({ name, label }: { name: string; label?: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {shapes[name]}
    </svg>
  );
}
