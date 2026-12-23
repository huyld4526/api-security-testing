"""Normalize project-schema findings and common ZAP alerts into CAP3 scan schema."""
import argparse,json
from pathlib import Path

def normalize(raw, engine=None, target=None, version=None, duration=None):
    if isinstance(raw,dict) and "scan" in raw and "findings" in raw:
        return raw
    alerts=raw.get("alerts",[]) if isinstance(raw,dict) else []
    if not alerts and isinstance(raw,list): alerts=raw
    findings=[]
    for i,a in enumerate(alerts):
        instances=a.get("instances") or [{}]
        for ins in instances:
                canonical_id = a.get("vulnerability_id", a.get("vuln_id"))
                findings.append({"finding_id":str(a.get("pluginId",a.get("id",i))),"title":a.get("name",a.get("alert","Finding")),"endpoint":ins.get("uri",a.get("url",a.get("endpoint",""))),"method":ins.get("method",a.get("method","GET")),"severity":str(a.get("risk","Informational")).title(),"owasp_category":a.get("owasp_category"),"vulnerability_id":canonical_id,"vuln_id":canonical_id,"description":a.get("description",a.get("desc","")),"evidence":ins.get("evidence",a.get("evidence","")),"status":a.get("status","unadjudicated")})
    return {"schema_version":"1.0","scan":{"run_id":"normalized","target":target or "unknown","version":version or "unknown","duration_seconds":duration,"engine":engine or "unknown"},"findings":findings}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("input");p.add_argument("output");p.add_argument("--engine");p.add_argument("--target");p.add_argument("--version");p.add_argument("--duration",type=float);a=p.parse_args()
    Path(a.output).write_text(json.dumps(normalize(json.loads(Path(a.input).read_text()),a.engine,a.target,a.version,a.duration),indent=2),encoding="utf-8")
