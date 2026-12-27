/// <reference types="vite/client" />

import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useLanguage } from '../lib/i18n';
import template from './landing-hero.html?raw';

const command = 'npm start';
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function LandingHero({ onExample }: { onExample: (event: MouseEvent) => void }) {
  const { t } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const markup = useMemo(() => {
    const words: Record<string, string> = {
      source: t('Source code', 'Mã nguồn'),
      headline: t('API Security Testing', 'Kiểm tra bảo mật API'),
      headlineRest: t('for Mobile Apps', 'cho ứng dụng di động'),
      subtitle: t('Find risks. Fix them. Verify the fix.', 'Phát hiện rủi ro. Khắc phục. Kiểm tra lại.'),
      copy: t('Copy npm start', 'Sao chép npm start'),
      copyHint: t('When focused, copy with', 'Khi đã chọn nút, sao chép bằng'),
      shortcut: mac ? '⌘ C' : 'Ctrl+C',
      signIn: t('Sign in to the portal', 'Đăng nhập vào cổng'),
      example: t('See a sample report', 'Xem báo cáo mẫu'),
    };
    return { __html: template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => words[key].replace(/[&<>"']/g, char => entities[char])) };
  }, [mac, t]);

  useEffect(() => {
    const host = root.current!;
    const button = host.querySelector<HTMLButtonElement>('[data-hero-copy]')!;
    const message = host.querySelector<HTMLElement>('[data-hero-message]')!;
    const glow = host.querySelector<HTMLElement>('.fGSamG_interactive')!;
    const surface = host.querySelector<HTMLElement>('.fGSamG_gradientBg')!;
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)');
    let alive = true;
    let timeout = 0;
    let frame = 0;
    let x = 0, y = 0, targetX = 0, targetY = 0;
    const clear = () => { message.textContent = ''; };
    async function copy() {
      let text: string;
      try {
        await navigator.clipboard.writeText(command);
        text = t('Command copied.', 'Đã sao chép lệnh.');
      } catch {
        text = t('Could not copy. Enter npm start from the project folder.', 'Không sao chép được. Hãy nhập npm start trong thư mục dự án.');
      }
      if (!alive) return;
      window.clearTimeout(timeout);
      message.textContent = text;
      timeout = window.setTimeout(clear, 3500);
    }
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'c' || window.getSelection()?.toString()) return;
      event.preventDefault();
      void copy();
    }
    function move() {
      x += (targetX - x) / 12;
      y += (targetY - y) / 12;
      glow.style.transform = `translate(${x}px, ${y}px)`;
      frame = Math.abs(targetX - x) + Math.abs(targetY - y) > 1 ? requestAnimationFrame(move) : 0;
    }
    function point(event: PointerEvent) {
      if (!motion.matches || event.pointerType === 'touch') return;
      const bounds = surface.getBoundingClientRect();
      targetX = event.clientX - bounds.left;
      targetY = event.clientY - bounds.top;
      if (!frame) frame = requestAnimationFrame(move);
    }
    function reset() {
      cancelAnimationFrame(frame);
      frame = x = y = 0;
      glow.style.removeProperty('transform');
    }
    button.addEventListener('click', copy);
    button.addEventListener('keydown', shortcut);
    host.addEventListener('pointermove', point);
    motion.addEventListener('change', reset);
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      reset();
      motion.removeEventListener('change', reset);
      host.removeEventListener('pointermove', point);
      button.removeEventListener('click', copy);
      button.removeEventListener('keydown', shortcut);
    };
  }, [markup, t]);

  return <div className="n52-intro" ref={root} dangerouslySetInnerHTML={markup} onClick={event => {
    if (event.target instanceof Element && event.target.closest('[data-hero-illustration]')) onExample(event);
  }} />;
}
