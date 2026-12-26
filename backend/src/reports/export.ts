import type { runDetails } from './store.ts'

type Report = NonNullable<Awaited<ReturnType<typeof runDetails>>>

// SARIF 2.1.0, read by code-scanning and CI tools.
export function toSarif(report: Report) {
  const rules = new Map(report.findings.map(f => [f.rule_id ?? f.category, { id: f.rule_id ?? f.category,
    shortDescription: { text: f.title }, help: { text: f.remediation ?? f.title }, properties: { category: f.category } }]))
  const kinds = { PASS: 'pass', FAIL: 'fail', ERROR: 'review', SKIPPED: 'notApplicable' } as const
  const levels = { CRITICAL: 'error', HIGH: 'error', MEDIUM: 'warning', LOW: 'note' } as const
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'N5.2 API Security Portal', rules: [...rules.values()] } },
      automationDetails: { id: `${report.target_name}/${report.version_label}/${report.id}` },
      results: report.findings.map(f => ({
        ruleId: f.rule_id ?? f.category, kind: kinds[f.result as keyof typeof kinds],
        // Only a failure has a severity level in SARIF.
        level: f.result === 'FAIL' ? levels[f.severity as keyof typeof levels] : 'none',
        message: { text: `${f.title}: ${f.method} ${f.endpoint} (${f.result})` },
        locations: [{ logicalLocations: [{ fullyQualifiedName: `${f.method} ${f.endpoint}` }] }],
        partialFingerprints: { 'n52/v1': f.fingerprint },
      })),
    }],
  }
}

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)

// A self-contained page for printing or saving as PDF. Every value is escaped.
export function toHtml(report: Report, language: 'vi' | 'en') {
  const t = (en: string, vi: string) => language === 'vi' ? vi : en
  const results = { PASS: t('Passed', 'Đạt'), FAIL: t('Failed', 'Không đạt'), ERROR: t('Inconclusive', 'Chưa kết luận'), SKIPPED: t('Skipped', 'Bỏ qua') }
  const count = (result: string) => report.findings.filter(f => f.result === result).length
  const order = ['FAIL', 'ERROR', 'PASS', 'SKIPPED']
  const rows = [...report.findings].sort((a, b) => order.indexOf(a.result) - order.indexOf(b.result)).map(f => `<section class="${escape(f.result)}">
<h3>${escape(results[f.result as keyof typeof results])} · ${escape(f.method)} <code>${escape(f.endpoint)}</code></h3>
<p>${escape(f.category)} · ${escape(f.severity)} · ${escape(f.title)}</p>
<p>${t('Observed', 'Quan sát được')}: ${escape(f.evidence.map(item => item.response).join(', ') || f.actual_result)}</p>
${f.result === 'FAIL' ? `<p>${t('Remediation', 'Khắc phục')}: ${escape(f.remediation)}</p>` : ''}
${f.explanation ? `<div class="ai"><p><b>${t('AI explanation', 'AI giải thích')}</b> (${escape(f.explanation.model)}): ${escape(f.explanation.explanation)}</p>
<p>${t('Impact', 'Ảnh hưởng')}: ${escape(f.explanation.impact)}</p><ol>${f.explanation.steps.map(step => `<li>${escape(step)}</li>`).join('')}</ol></div>` : ''}
</section>`).join('\n')
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>N5.2 · ${escape(report.target_name)} ${escape(report.version_label)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 16px;color:#111}section{border-left:4px solid #bbb;padding:2px 12px;margin:14px 0;break-inside:avoid}
.FAIL{border-color:#c0392b}.PASS{border-color:#1e8449}.ERROR{border-color:#d68910}h3{margin:4px 0}p{margin:4px 0}.ai{background:#f4f6f8;padding:6px 10px}</style></head><body>
<h1>${t('API security test report', 'Báo cáo kiểm thử bảo mật API')}</h1>
<p><b>${escape(report.target_name)} · ${escape(report.version_label)}</b> · ${escape((report.finished_at ?? report.created_at).toISOString())} · ${escape(report.id)}</p>
<p>${order.map(result => `${results[result as keyof typeof results]}: <b>${count(result)}</b>`).join(' · ')}</p>
<p>${t('Results describe only the checks listed below; anything not listed was not tested. AI text is advice to verify.', 'Kết quả chỉ nói về các mục dưới đây; những gì không liệt kê là chưa được kiểm thử. Phần AI viết là gợi ý cần kiểm chứng.')}</p>
${rows}
</body></html>`
}
