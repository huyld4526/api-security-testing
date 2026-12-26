import { useCallback } from 'react';
import { ArrowRight, Play, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { fetchStatus, fetchTargets, type CheckStatus, type ReportSummary, type Target } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { suitesFor } from '../../../shared/suite.ts';
import { bySeverity, headline, plain, worstBy } from '../lib/plain';
import { go, link } from '../lib/route';
import { useCan, useUser } from '../lib/session';
import { EmptyState, formatDate, reportDate, ResourceView, ResultBadge, ResultIcon, SeverityBadge, useResource, type ReportHistory } from '../components/ReportUI';

type Version = Target['versions'][number] & { target_id: string; target_name: string };

export function Home({ versionId, reports }: { versionId: string; reports: ReportHistory }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  return <ResourceView state={targets.state} reload={targets.reload}>{data => <ResourceView state={reports.state} reload={reports.reload}>{saved => {
    const versions: Version[] = data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id, target_name: target.name })));
    const real = saved.filter(report => report.source !== 'seed');
    const version = versions.find(item => item.id === versionId) ?? versions.find(item => item.id === real[0]?.target_version_id) ?? versions.find(item => suitesFor(item).length) ?? versions[0];
    if (!version) return <section className="card"><EmptyState>{t('No app has been added yet. Ask your administrator to add one.', 'Chưa có ứng dụng nào. Hãy nhờ quản trị viên thêm ứng dụng.')}</EmptyState></section>;
    return <VersionHome key={version.id} version={version} versions={versions} reports={real.filter(report => report.target_version_id === version.id)} />;
  }}</ResourceView>}</ResourceView>;
}

function VersionHome({ version, versions, reports }: { version: Version; versions: Version[]; reports: ReportSummary[] }) {
  const { lang, t } = useLanguage();
  const user = useUser();
  const load = useCallback((signal: AbortSignal) => fetchStatus(version.id, signal), [version.id]);
  const { state, reload } = useResource(load);
  return <div className="page home">
    <div className="greeting">
      <p>{t('Hello', 'Xin chào')}, {user.display_name}</p>
      <label className="app-switch"><span className="sr-only">{t('App', 'Ứng dụng')}</span>
        <select value={version.id} onChange={event => go('home', event.target.value)}>
          {versions.map(item => <option key={item.id} value={item.id}>{item.target_name} · {item.version_label}</option>)}
        </select></label>
    </div>
    <ResourceView state={state} reload={reload}>{checks => <Overview checks={checks} version={version} />}</ResourceView>
    {reports.length > 0 && <section>
      <div className="section-title"><h2>{t('Recent checks', 'Các lần kiểm tra gần đây')}</h2><a className="link" href={link('results')}>{t('All results', 'Tất cả kết quả')} <ArrowRight size={16} aria-hidden /></a></div>
      <ul className="card divided">{reports.slice(0, 4).map(report => <li key={report.id}><a className="row" href={link('results', report.id)}>
        <ResultIcon result={report.failed ? 'FAIL' : report.passed === report.total ? 'PASS' : 'ERROR'} size={22} />
        <span className="row-main"><strong>{report.failed ? t(`${report.failed} to fix`, `${report.failed} nội dung cần sửa`) : t('Nothing to fix', 'Không có gì cần sửa')}</strong>
          <small>{reportDate(report, lang)} · {t(`${report.passed} of ${report.total} passed`, `đạt ${report.passed}/${report.total}`)}</small></span>
        <ArrowRight size={18} aria-hidden /></a></li>)}</ul>
    </section>}
  </div>;
}

function Overview({ checks, version }: { checks: CheckStatus[]; version: Version }) {
  const { lang, t } = useLanguage();
  const automated = suitesFor(version).length > 0;
  const canCheck = useCan('ANALYST') && automated;
  const items = worstBy(checks, item => `${item.category} ${item.method} ${item.endpoint}`);
  const problems = items.filter(item => item.result === 'FAIL').sort(bySeverity);
  const good = items.filter(item => item.result === 'PASS').length;
  const open = items.length - good - problems.length;
  const serious = problems.filter(item => item.severity === 'HIGH' || item.severity === 'CRITICAL').length;
  const topics = worstBy(checks, item => item.category);
  const latest = checks.reduce((last, item) => item.checked_at > last ? item.checked_at : last, '');
  const name = `${version.target_name} ${version.version_label}`;
  const tone = problems.length ? 'bad' : !items.length || open ? 'open' : 'good';
  const Shield = { bad: ShieldAlert, open: ShieldQuestion, good: ShieldCheck }[tone];
  const runLink = canCheck && <a className={`button button-large ${problems.length ? '' : 'button-primary'}`} href={link('check', version.id)}><Play size={18} aria-hidden />{items.length ? t('Check again', 'Kiểm tra lại') : t('Check now', 'Kiểm tra ngay')}</a>;

  return <>
    <section className={`hero hero-${tone}`}>
      <div className="hero-text">
        <span className="hero-icon"><Shield size={30} aria-hidden /></span>
        <h1>{!items.length ? t(`${name} has not been checked yet`, `${name} chưa được kiểm tra`)
          : problems.length ? t(`${problems.length} ${problems.length === 1 ? 'thing needs' : 'things need'} fixing`, `Có ${problems.length} vấn đề cần sửa`)
          : open ? t('No problem found, but some checks have no answer', 'Chưa thấy vấn đề, nhưng còn nội dung chưa rõ')
          : t('No problem found', 'Không phát hiện vấn đề nào')}</h1>
        <p>{!items.length ? !automated ? t('There is no automatic check for this app yet. Results from other tools can still be imported.', 'Ứng dụng này chưa có bộ kiểm tra tự động. Vẫn có thể nhập kết quả từ công cụ khác.')
          : t('A check takes from a few seconds to a minute and tells you what to fix.', 'Một lần kiểm tra mất từ vài giây đến khoảng một phút, rồi cho bạn biết cần sửa gì.')
          : problems.length ? <>{serious ? t(`${serious} of them serious. `, `Trong đó ${serious} vấn đề nghiêm trọng. `) : ''}{t('Start with the first one below.', 'Hãy bắt đầu từ mục đầu tiên bên dưới.')}</>
          : t(`Based on the ${items.length} things checked. Parts that were not checked are not covered.`, `Dựa trên ${items.length} nội dung đã kiểm tra. Phần chưa kiểm tra không nằm trong kết luận này.`)}</p>
        <div className="actions">
          {problems.length > 0 && <a className="button button-large button-primary" href={link('results', problems[0].run_id, problems[0].finding_id)}>{t('See how to fix', 'Xem cách sửa')}<ArrowRight size={18} aria-hidden /></a>}
          {runLink}
        </div>
        {latest && <small>{name} · {t('last checked', 'kiểm tra gần nhất')} {formatDate(latest, lang)}</small>}
      </div>
      {items.length > 0 && <Ring good={good} bad={problems.length} open={open} />}
    </section>

    {problems.length > 0 && <section>
      <div className="section-title"><h2>{t('Fix these first', 'Nên sửa trước')}</h2></div>
      <ul className="card divided">{problems.slice(0, 5).map(item => <li key={item.finding_id}><a className="row" href={link('results', item.run_id, item.finding_id)}>
        <ResultIcon result="FAIL" size={22} />
        <span className="row-main"><strong>{headline(item, t)}</strong><small>{plain(item, t).why}</small><code>{item.method} {item.endpoint}</code></span>
        <SeverityBadge severity={item.severity} /><ArrowRight size={18} aria-hidden /></a></li>)}</ul>
      {problems.length > 5 && <a className="link" href={link('results', problems[0].run_id)}>{t(`See ${problems.length - 5} more`, `Xem thêm ${problems.length - 5} vấn đề`)} <ArrowRight size={16} aria-hidden /></a>}
    </section>}

    {topics.length > 0 && <section>
      <div className="section-title"><h2>{t('What we looked at', 'Những gì đã được xem xét')}</h2></div>
      <div className="topics">{topics.sort((a, b) => Number(b.result === 'FAIL') - Number(a.result === 'FAIL')).map(item => <a key={item.category} className="card topic" href={link('results', item.run_id, item.finding_id)}>
        {plain(item, t).topic}<ResultBadge result={item.result} /></a>)}</div>
    </section>}
  </>;
}

function Ring({ good, bad, open }: { good: number; bad: number; open: number }) {
  const { t } = useLanguage();
  const total = good + bad + open;
  const parts = [['good', good], ['bad', bad], ['open', open]] as const;
  let start = 0;
  return <figure className="ring">
    <svg viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r="50" pathLength={total} className="ring-track" />
      {parts.map(([name, value]) => {
        const offset = -start;
        start += value;
        return value > 0 && <circle key={name} cx="60" cy="60" r="50" pathLength={total} className={`ring-${name}`} strokeDasharray={`${value} ${total - value}`} strokeDashoffset={offset} />;
      })}
    </svg>
    <div className="ring-value"><strong>{good}/{total}</strong><span>{t('passed', 'đạt')}</span></div>
    <figcaption>{parts.filter(([, value]) => value).map(([name, value]) => <span key={name}><i className={`dot dot-${name}`} />{value} {{ good: t('passed', 'đạt'), bad: t('to fix', 'cần sửa'), open: t('unclear', 'chưa rõ') }[name]}</span>)}</figcaption>
  </figure>;
}
