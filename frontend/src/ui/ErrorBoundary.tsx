import { Component, type ReactNode } from 'react';
import { LanguageContext } from '../lib/i18n';

// One broken screen must not take the menu and the other screens with it.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  static contextType = LanguageContext;
  declare context: React.ContextType<typeof LanguageContext>;
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    const { t } = this.context;
    if (!this.state.failed) return this.props.children;
    return <div className="n52-wrap n52-alone"><div className="n52-notice n52-notice-error" role="alert"><span><strong>{t('This screen stopped working.', 'Màn hình này gặp lỗi.')}</strong><small>{t('Your saved data is safe. Try again, or reload the page.', 'Dữ liệu đã lưu vẫn an toàn. Hãy thử lại hoặc tải lại trang.')}</small></span>
      <button type="button" className="n52-btn" onClick={() => this.setState({ failed: false })}>{t('Try again', 'Thử lại')}</button><button type="button" className="n52-btn" onClick={() => location.reload()}>{t('Reload', 'Tải lại trang')}</button></div></div>;
  }
}
