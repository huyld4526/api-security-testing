import type { MouseEvent, ReactNode } from 'react';

export function SectionHeading({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return <>
    <div className="TcDH6G_wrapper"><h2 className="TcDH6G_heading">{title}</h2></div>
    {description && <div className="UBdULG_wrapper"><p className="UBdULG_description">{description}</p></div>}
  </>;
}

// Preserve a portal deep link; modified clicks still open a normal section URL.
export function jump(id: string) {
  return (event: MouseEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const section = document.getElementById(id);
    if (!section) return;
    event.preventDefault();
    section.focus({ preventScroll: true });
    section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
}

export function LandingLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return <a href={`#${to}`} className={className} onClick={jump(to)}>{children}</a>;
}
