import { useCallback, type ReactNode } from 'react';
import { fetchStatus, fetchTargets, type CheckStatus, type ReportSummary, type Target } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { bySeverity, headline, plain, worstBy } from '../lib/plain';
import { formatDate, reportDate, useResource, type ReportHistory } from '../lib/resource';
import { go, link } from '../lib/route';
import { useCan, useUser } from '../lib/session';
import { Cta, EmptyState, PageHero, ResourceView, ResultBadge, SectionTitle, SeverityBadge, Table } from '../ui/kit';

type Version = Target['versions'][number] & { target_id: string; target_name: string };

export function Home({ versionId, reports }: { versionId: string; reports: ReportHistory }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  const canAdd = useCan('ANALYST');
  const waiting = (node: ReactNode) => <div className="n52-wrap n52-alone">{node}</div>;
  if (targets.state.status !== 'ready') return waiting(<ResourceView state={targets.state} reload={targets.reload}>{() => null}</ResourceView>);
  if (reports.state.status !== 'ready') return waiting(<ResourceView state={reports.state} reload={reports.reload}>{() => null}</ResourceView>);
  const versions: Version[] = targets.state.data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id, target_name: target.name })));
  const real = reports.state.data.filter(report => report.source !== 'seed');
  const version = versions.find(item => item.id === versionId) ?? versions.find(item => item.id === real[0]?.target_version_id) ?? versions[0];
  if (!version) return canAdd ? <PageHero title={t('Test your first API', 'Kiểm thử API đầu tiên')} description={t('Enter its address, give the OpenAPI or Postman file and two test accounts. The checks are made for you.', 'Nhập địa chỉ, đưa tệp OpenAPI hoặc Postman và hai tài khoản thử. Hệ thống tự tạo phép thử cho bạn.')}>
    <div className="n52-actions n52-center"><Cta primary href={link('check', 'new')}>{t('Add your API', 'Thêm API của bạn')} →</Cta></div></PageHero>
    : waiting(<section className="n52-card"><EmptyState>{t('No app has been added yet.', 'Chưa có ứng dụng nào.')}</EmptyState></section>);
  return <VersionHome key={version.id} version={version} versions={versions} reports={real.filter(report => report.target_version_id === version.id)} />;
}

function VersionHome({ version, versions, reports }: { version: Version; versions: Version[]; reports: ReportSummary[] }) {
  const { lang, t } = useLanguage();
  const user = useUser();
  const load = useCallback((signal: AbortSignal) => fetchStatus(version.id, signal), [version.id]);
  const { state, reload } = useResource(load);
  const picker = <div className="XZwAfW_note n52-picker">
    <span>{t('Hello', 'Xin chào')}, {user.display_name}</span>
    <select aria-label={t('App', 'Ứng dụng')} value={version.id} onChange={event => go('home', event.target.value)}>
      {versions.map(item => <option key={item.id} value={item.id}>{item.target_name} · {item.version_label}</option>)}
    </select>
  </div>;
  if (state.status !== 'ready') return <>
    <PageHero above={picker} title={t('Security overview', 'Tổng quan bảo mật')} />
    <div className="n52-wrap"><ResourceView state={state} reload={reload}>{() => null}</ResourceView></div>
  </>;
  return <>
    <Overview checks={state.data} version={version} picker={picker} />
    {reports.length > 0 && <section className="n52-wrap">
      <SectionTitle action={<a className="n52-link" href={link('results')}>{t('All results', 'Tất cả kết quả')} →</a>}>{t('Recent checks', 'Các lần kiểm tra gần đây')}</SectionTitle>
      <Table head={[t('When', 'Thời điểm'), t('Outcome', 'Kết quả'), t('Passed', 'Đạt'), '']}>
        {reports.slice(0, 4).map(report => <tr key={report.id}>
          <td><strong>{reportDate(report, lang)}</strong></td>
          <td data-label={t('Outcome', 'Kết quả')}>{report.failed ? t(`${report.failed} to fix`, `${report.failed} nội dung cần sửa`) : t('Nothing to fix', 'Không có gì cần sửa')}</td>
          <td data-label={t('Passed', 'Đạt')}>{report.passed}/{report.total}</td>
          <td><a className="n52-link" href={link('results', report.id)}>{t('Open', 'Xem')} →</a></td>
        </tr>)}
      </Table>
    </section>}
  </>;
}

function Overview({ checks, version, picker }: { checks: CheckStatus[]; version: Version; picker: ReactNode }) {
  const { lang, t } = useLanguage();
  const canCheck = useCan('ANALYST');
  const items = worstBy(checks, item => `${item.category} ${item.method} ${item.endpoint}`);
  const problems = items.filter(item => item.result === 'FAIL').sort(bySeverity);
  const good = items.filter(item => item.result === 'PASS').length;
  const open = items.length - good - problems.length;
  const serious = problems.filter(item => item.severity === 'HIGH' || item.severity === 'CRITICAL').length;
  const topics = worstBy(checks, item => item.category);
  const latest = checks.reduce((last, item) => item.checked_at > last ? item.checked_at : last, '');

  return <>
    <PageHero above={picker}
      title={!items.length ? t('No checks yet', 'Chưa có kết quả kiểm tra')
        : problems.length ? t(`${problems.length} ${problems.length === 1 ? 'thing needs' : 'things need'} fixing`, `Có ${problems.length} vấn đề cần sửa`)
        : open ? t('No problem found, but some checks have no answer', 'Chưa thấy vấn đề, nhưng còn nội dung chưa rõ')
        : t('No problem found', 'Không phát hiện vấn đề nào')}
      description={!items.length ? canCheck ? t('Choose what to check. Your team approves the scope before anything runs.', 'Chọn nội dung cần kiểm tra. Nhóm của bạn sẽ duyệt phạm vi trước khi chạy.')
        : t('When your team checks this version, its results will appear here.', 'Kết quả sẽ xuất hiện ở đây khi nhóm của bạn kiểm tra phiên bản này.')
        : problems.length ? `${serious ? t(`${serious} of them serious. `, `Trong đó ${serious} vấn đề nghiêm trọng. `) : ''}${t('Start with the first one below.', 'Hãy bắt đầu từ mục đầu tiên bên dưới.')}`
        : t(`Based on ${items.length} ${items.length === 1 ? 'check' : 'checks'}. Areas not tested are not covered.`, `Dựa trên ${items.length} nội dung đã kiểm tra. Phần chưa kiểm tra không nằm trong kết luận này.`)}>
      <div className="n52-actions n52-center">
        {problems.length > 0 && <Cta primary href={link('results', problems[0].run_id, problems[0].finding_id)}>{t('See how to fix', 'Xem cách sửa')} →</Cta>}
        {canCheck && <Cta primary={!problems.length} href={link('check', version.id)}>{items.length ? t('Check again', 'Kiểm tra lại') : t('Check now', 'Kiểm tra ngay')}</Cta>}
        {!items.length && <Cta href={link('compare')}>{t('Compare versions', 'So sánh phiên bản')}</Cta>}
      </div>
      {latest && <p className="n52-note">{version.target_name} {version.version_label} · {t('last checked', 'kiểm tra gần nhất')} {formatDate(latest, lang)}</p>}
    </PageHero>

    {items.length > 0 && <dl className="n52-wrap n52-stats">
      <div className="hCzTPW_card n52-pass"><dt>{t('Passed', 'Đạt')}</dt><dd>{good}/{items.length}</dd></div>
      <div className="hCzTPW_card n52-fail"><dt>{t('To fix', 'Cần sửa')}</dt><dd>{problems.length}</dd></div>
      <div className="hCzTPW_card n52-error"><dt>{t('Unclear', 'Chưa rõ')}</dt><dd>{open}</dd></div>
    </dl>}

    {problems.length > 0 && <section className="n52-wrap">
      <SectionTitle>{t('Fix these first', 'Nên sửa trước')}</SectionTitle>
      <Table head={[t('Problem', 'Vấn đề'), t('Severity', 'Mức độ'), '']}>
        {problems.slice(0, 5).map(item => <tr key={item.finding_id}>
          <td><strong>{headline(item, t)}</strong><small>{plain(item, t).why}</small><small><code>{item.method} {item.endpoint}</code></small></td>
          <td data-label={t('Severity', 'Mức độ')}><SeverityBadge severity={item.severity} /></td>
          <td><a className="n52-link" href={link('results', item.run_id, item.finding_id)}>{t('How to fix', 'Cách sửa')} →</a></td>
        </tr>)}
      </Table>
      {problems.length > 5 && <p className="n52-center"><a className="n52-link" href={link('results', problems[0].run_id)}>{t(`See ${problems.length - 5} more`, `Xem thêm ${problems.length - 5} vấn đề`)} →</a></p>}
    </section>}

    {topics.length > 0 && <section className="n52-wrap">
      <SectionTitle>{t('What we looked at', 'Những gì đã được xem xét')}</SectionTitle>
      <div className="hCzTPW_card_container">{topics.sort((a, b) => Number(b.result === 'FAIL') - Number(a.result === 'FAIL')).map(item =>
        <a key={item.category} className="hCzTPW_card n52-topic" href={link('results', item.run_id, item.finding_id)}>
          <span className="hCzTPW_title">{plain(item, t).topic}</span><ResultBadge result={item.result} /></a>)}</div>
    </section>}
  </>;
}
