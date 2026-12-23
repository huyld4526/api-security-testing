"""Calculate scanner KPIs from adjudicated scan output and verified ground truth."""
import argparse
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def ratio(numerator, denominator):
    return round(numerator / denominator, 4) if denominator else "N/A"


def vulnerability_id(item):
    return item.get("vulnerability_id") or item.get("vuln_id")


def affected_versions(item):
    versions = item.get("affected_version")
    if versions is None:
        versions = item.get("version", [])
    return set(versions if isinstance(versions, list) else [versions])


def evaluate(ground_truth, scan):
    scan_meta = scan.get("scan", {})
    version = scan_meta.get("version", "unknown")
    target = scan_meta.get("target", "unknown")
    all_truth = [
        item for item in ground_truth["vulnerabilities"]
        if item.get("target", ground_truth.get("target")) == target
    ]
    expected = [item for item in all_truth if version in affected_versions(item)]
    expected_by_id = {vulnerability_id(item): item for item in expected}
    known_by_id = {vulnerability_id(item): item for item in all_truth}
    findings = scan.get("findings", [])
    found_ids = {
        f.get("vulnerability_id") or f.get("vuln_id")
        for f in findings
        if (f.get("vulnerability_id") or f.get("vuln_id")) in expected_by_id
    }
    tp = len(found_ids)
    fn = len(set(expected_by_id) - found_ids)
    fp = sum(1 for f in findings if f.get("status") == "confirmed_false_positive")
    unclassified = [
        f for f in findings
        if f.get("status") != "confirmed_false_positive"
        and (f.get("vulnerability_id") or f.get("vuln_id")) not in expected_by_id
    ]

    evaluation = scan.get("evaluation", {})
    negative_set_id = evaluation.get("negative_test_set_id")
    verified_tn = evaluation.get("verified_true_negatives")
    # TN/FPR stay N/A unless a named, defined negative test set is supplied.
    tn = int(verified_tn) if negative_set_id and verified_tn is not None else None
    precision = ratio(tp, tp + fp)
    recall = ratio(tp, tp + fn)
    f1 = (
        round(2 * precision * recall / (precision + recall), 4)
        if isinstance(precision, (int, float))
        and isinstance(recall, (int, float))
        and precision + recall
        else "N/A"
    )
    fpr = ratio(fp, fp + tn) if tn is not None else "N/A"
    fnr = ratio(fn, fn + tp)
    true_positives = [expected_by_id[key] for key in found_ids]
    return {
        "version": version,
        "target": target,
        "engine": scan_meta.get("engine", "unknown"),
        "duration_seconds": scan_meta.get("duration_seconds"),
        "TP": tp,
        "FP": fp,
        "FN": fn,
        "TN": tn if tn is not None else "N/A",
        "negative_test_set_id": negative_set_id,
        "unclassified": len(unclassified),
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "fpr": fpr,
        "fnr": fnr,
        "detection_rate": recall,
        "found_ids": sorted(found_ids),
        "missed_ids": sorted(set(expected_by_id) - found_ids),
        "unclassified_findings": unclassified,
        "severity": dict(Counter(v.get("severity", "Unknown") for v in true_positives)),
        "vulnerability_type": dict(Counter(v.get("vulnerability_type", v.get("owasp_category", "Unknown")) for v in true_positives)),
    }


def build_report(results, ground_truth):
    verified = sum(1 for v in ground_truth["vulnerabilities"] if v.get("verification_status") == "verified")
    total = len(ground_truth["vulnerabilities"])
    lines = [
        "# KPI Benchmark Summary",
        "",
        "## 1. Executive Summary",
        "",
        "Báo cáo được sinh từ scan files hiện có và Ground Truth. Không suy diễn false positives từ finding chưa adjudicate.",
        "",
        "## 2. Testing Environment",
        "",
        "Chỉ áp dụng cho Mobile Demo v1/v2; scan duration lấy từ metadata của từng run.",
        "",
        "## 3. Test Dataset",
        "",
        "Source scan: các file truyền vào `calculate_kpi.py`; ví dụ `.example.json` không được mặc định tính là scan thật.",
        "",
        "## 4. Ground Truth",
        "",
        f"Verified scenarios: {verified}/{total}. Chỉ test run có evidence artifact được tham chiếu mới được đánh dấu verified.",
        "",
        "## 5. Scan Results",
        "",
        "| Version | Engine | Duration (s) | TP | FP confirmed | FN | TN | Unclassified |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for result in results:
        lines.append(
            f"| {result['version']} | {result['engine']} | {result['duration_seconds'] if result['duration_seconds'] is not None else 'N/A'} | {result['TP']} | {result['FP']} | {result['FN']} | {result['TN']} | {result['unclassified']} |"
        )
    lines += [
        "",
        "## 6. Confusion Matrix",
        "",
        "TN is N/A unless the scan provides both a named `negative_test_set_id` and verified TN count.",
        "",
        "## 7. Precision / Recall / F1",
        "",
        "| Version | Precision | Recall | F1 | FPR | FNR |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for result in results:
        lines.append(
            f"| {result['version']} | {result['precision']} | {result['recall']} | {result['f1']} | {result['fpr']} | {result['fnr']} |"
        )
    lines += [
        "",
        "## 8. False Positive Analysis",
        "",
        "Only findings with `status=confirmed_false_positive` count as FP; unmatched or patched-version alerts remain unclassified until reviewed.",
        "",
        "## 9. Scan Duration",
        "",
    ]
    lines.extend(
        f"- {result['version']}: {result['duration_seconds'] if result['duration_seconds'] is not None else 'N/A'} seconds"
        for result in results
    )
    lines += ["", "## 10. Vulnerability Distribution", ""]
    lines.extend(f"- {result['version']}: severity={result['severity']}; type={result['vulnerability_type']}" for result in results)
    lines += [
        "",
        "## 11. v1 vs v2 Comparison",
        "",
        "v2 has no expected-positive vulnerabilities after remediation; its recall is N/A. A silent scanner run does not establish that v2 is safe.",
        "",
        "## 12. Limitations",
        "",
        "No true negatives or FPR are inferred. Ground Truth describes this lab only. Scanner findings require explicit adjudication and ID mapping.",
        "",
        "## 13. Recommendations",
        "",
        "Use the same scanner configuration for both versions, map findings to canonical `vulnerability_id`, and review unmatched findings manually.",
        "",
    ]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ground-truth", default=str(ROOT / "ground-truth/expected-vulns.json"))
    parser.add_argument(
        "--scans",
        nargs="*",
        default=[str(ROOT / "raw-scan-results/run1-v1-vuln.json"), str(ROOT / "raw-scan-results/run2-v2-patched.json")],
    )
    parser.add_argument("--report", default=str(ROOT / "reports/kpi-benchmark-summary.md"))
    args = parser.parse_args()
    ground_truth = json.loads(Path(args.ground_truth).read_text(encoding="utf-8"))
    results = []
    for scan_path in args.scans:
        path = Path(scan_path)
        if path.exists():
            results.append(evaluate(ground_truth, json.loads(path.read_text(encoding="utf-8"))))
    report = (
        build_report(results, ground_truth)
        if results
        else "# KPI Benchmark Summary\n\nChưa có kết quả scan thực tế. Không tính KPI và không tạo số liệu thay thế.\n"
    )
    report_path = Path(args.report)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(report, encoding="utf-8")
    print(f"Report written: {report_path}; evaluated scan files={len(results)}")
