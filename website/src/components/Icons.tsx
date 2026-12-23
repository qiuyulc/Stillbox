const shapes = {
  play: <path d="M6 4.5v15l13-7.5z" fill="currentColor" />,
  pause: <path d="M8 5v14m8-14v14" strokeWidth="4" />,
  playCircle: <><circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l5.7-3.5z" strokeWidth="1" fill="currentColor"/></>,
  globe: <><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M2.5 12h19"/></>,
  shield: <path d="M12 2 3.8 5v6c0 5.3 3.8 9 8.2 11 4.4-2 8.2-5.7 8.2-11V5L12 2Zm-3.5 9.8 2.4 2.4 4.8-5"/>,
  offline: <path d="M3 3l18 18M6.8 7.1A6.7 6.7 0 0 0 5.4 11a4.1 4.1 0 0 0 .7 8h10.8M10 4.5A7 7 0 0 1 19 11a4.2 4.2 0 0 1 2.2 6"/>,
  eye: <><path d="M2 12s3.4-7 10-7 10 7 10 7-3.4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3.2"/></>,
  unlock: <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0m-5 7v3"/></>,
  timer: <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/></>,

  apple: <path fill="currentColor" stroke="none" d="M17.1 1c.12 1.23-.46 2.47-1.16 3.29-.77.91-2.02 1.61-3.24 1.51-.14-1.21.45-2.45 1.16-3.24C14.65 1.68 16 .99 17.1 1ZM21 17.1c-.48 1.09-.7 1.58-1.31 2.53-.86 1.32-2.06 3.03-3.57 3.04-1.33.02-1.69-.85-3.5-.84-1.82.01-2.22.86-3.56.85-1.5-.02-2.64-1.56-3.5-2.88C3.13 16.11 2.87 11.77 4.38 9.45 5.45 7.81 7.13 6.85 8.71 6.85c1.62 0 2.64.88 3.98.88 1.3 0 2.09-.88 3.96-.88 1.41 0 2.9.76 3.97 2.07-3.49 1.91-2.92 6.92.38 8.18Z"/>,
  github: <path fill="currentColor" stroke="none" d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.55v-2.14c-3.21.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.02 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.27 5.68.41.36.78 1.06.78 2.14v3.14c0 .31.2.67.79.55A11.5 11.5 0 0 0 12 .7Z"/>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
  plus: <path d="M4 12h16M12 4v16"/>,
  zoom: <><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6m-3-3v6"/></>,
}

export function Icon({ name, size = 20 }: { name: keyof typeof shapes; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>
}
