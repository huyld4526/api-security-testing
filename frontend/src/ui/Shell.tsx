// Header and footer built from the markup of the mirrored site.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { useLanguage } from '../lib/i18n';

export type NavItem = { id: string; label: string; href: string; onClick?: (event: MouseEvent) => void; external?: boolean; children?: NavItem[] };

export function projectLinks(t: (en: string, vi: string) => string): NavItem[] {
  return [
    { id: 'owasp', label: 'OWASP API Security Top 10', href: 'https://owasp.org/API-Security/', external: true },
    { id: 'source', label: t('Source code', 'Mã nguồn'), href: 'https://github.com/huyld4526/api-security-testing', external: true },
  ];
}

export function Logo() {
  return <span className="_6WDmGW_header_logo n52-logo"><img src="/shield.svg" width="28" height="30" alt="" /><span><b>N5.2</b> Security</span></span>;
}

export function Header({ home, items, current, account, mobileActions, landing }: {
  home: string;
  items: NavItem[];
  current?: string;
  account: ReactNode;
  mobileActions: (close: () => void) => ReactNode;
  landing?: boolean;
}) {
  const { lang, setLang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      const expanded = document.activeElement?.closest<HTMLDetailsElement>('.n52-nav-group[open]');
      if (expanded) {
        expanded.open = false;
        expanded.querySelector('summary')?.focus();
      }
    };
    window.addEventListener('hashchange', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('hashchange', close); window.removeEventListener('keydown', key); };
  }, []);
  const language = <button type="button" className="_6WDmGW_header_cta n52-lang" onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
    aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'}>{lang === 'vi' ? 'EN' : 'VI'}</button>;

  return <header className={`_6WDmGW_header_container _6WDmGW_no_announcement${landing ? ' n52-landing-header' : ' n52-portal-header'}`}>
    <div className="_6WDmGW_sticky_container _6WDmGW_no_announcement">
      <nav className="_6WDmGW_header" aria-label={t('Main', 'Chính')}>
        <a href={home} aria-label={t('N5.2 Security, home', 'N5.2 Security, trang chủ')}><Logo /></a>
        <div className="_6WDmGW_header_actions">
            {items.map(item => item.children ? <details key={item.id} name="landing-navigation" className="_6WDmGW_header_cta n52-nav-group"
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
              <summary>{item.label}</summary>
              <div className="n52-nav-links">{item.children.map(child => <a key={child.id} href={child.href}
                target={child.external ? '_blank' : undefined} rel={child.external ? 'noreferrer' : undefined}
                onClick={event => { child.onClick?.(event); event.currentTarget.closest('details')!.open = false; }}>{child.label}</a>)}</div>
            </details> : <a key={item.id} className={`_6WDmGW_header_cta ${current === item.id ? '_6WDmGW_active' : ''}`}
              aria-current={current === item.id ? 'page' : undefined} href={item.href} onClick={item.onClick}>{item.label}</a>)}
        </div>
        <div className="_6WDmGW_header_cta_end">
          <div className="_6WDmGW_header_actions">{language}</div>
          {account}
        </div>
      </nav>
      <div className="_6WDmGW_header_drawer">
        <button type="button" className={`_6WDmGW_hamburger_button ${open ? '_6WDmGW_hamburger_button_close' : ''}`}
          aria-expanded={open} aria-label={t('Menu', 'Trình đơn')} onClick={() => setOpen(!open)}>
          <span className="_6WDmGW_line" /><span className="_6WDmGW_line" /><span className="_6WDmGW_line" />
        </button>
        <a href={home} aria-label={t('N5.2 Security, home', 'N5.2 Security, trang chủ')}><Logo /></a>
        {language}
      </div>
      <div className={`_6WDmGW_hamburger_menu ${open ? '_6WDmGW_hamburger_menu_open' : ''}`} inert={!open}>
        {items.map(item => item.children ? <details key={item.id} className="n52-mobile-group">
          <summary>{item.label}</summary>
          {item.children.map(child => <a key={child.id} href={child.href} target={child.external ? '_blank' : undefined}
            rel={child.external ? 'noreferrer' : undefined} onClick={event => { close(); child.onClick?.(event); }}>{child.label}</a>)}
        </details> : <a key={item.id} href={item.href} aria-current={current === item.id ? 'page' : undefined}
          onClick={event => { close(); item.onClick?.(event); }}><h4>{item.label}</h4></a>)}
        {mobileActions(close)}
      </div>
    </div>
  </header>;
}

export function Footer({ columns }: { columns: { title: string; links: NavItem[] }[] }) {
  const { t } = useLanguage();
  return <footer className="F_F58a_footer_container">
    <section className="F_F58a_footer">
      {columns.map(column => <div key={column.title} className="F_F58a_section_column F_F58a_link_list">
        <div className="F_F58a_section_div">
          <span className="F_F58a_footer_heading">{column.title}</span>
          {column.links.map(item => <a key={item.id} href={item.href} onClick={item.onClick}
            {...item.external && { target: '_blank', rel: 'noreferrer' }}>{item.label}</a>)}
        </div>
      </div>)}
    </section>
    <div className="F_F58a_divider" />
    <section className="F_F58a_footer_bottom n52-footer-bottom">
      <Logo />
      <p className="F_F58a_copyright">© 2026 UTH – VNPT NET · {t('Group', 'Nhóm')} 15</p>
    </section>
  </footer>;
}
