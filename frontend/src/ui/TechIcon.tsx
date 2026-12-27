// Assets downloaded from the corresponding TechIcons pages (techicons.dev/icons).
export type TechIconName = 'React' | 'TypeScript' | 'PostgresSQL' | 'Docker' | 'OpenAPI' | 'pytest' | 'Postman' | 'GitHub';

export function TechIcon({ name, size }: { name: TechIconName; size: number }) {
  return <img src={`/tech-icons/${name}.svg`} className={`n52-tech-icon${name === 'GitHub' ? ' n52-tech-icon-github' : ''}`} width={size} height={size} alt="" />;
}
