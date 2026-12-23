"""Small mobile-like API client; does not represent an Android APK."""
import argparse,json,urllib.request
p=argparse.ArgumentParser(); p.add_argument("--base",default="http://127.0.0.1:8001"); a=p.parse_args()
def call(path,method="GET",body=None,token=None):
    headers={"Content-Type":"application/json"}
    if token: headers["Authorization"]="Bearer "+token
    req=urllib.request.Request(a.base+path,data=json.dumps(body).encode() if body else None,headers=headers,method=method)
    try:
        with urllib.request.urlopen(req) as r: return r.status,json.loads(r.read())
    except Exception as e: print(path, str(e)); return None,{}
status,data=call("/api/login","POST",{"username":"alice","password":"alice-pass-123"})
token=data.get("access_token")
if token:
    for path in ("/api/users/1","/api/orders/1001","/api/admin/users"):
        print(path,call(path,token=token))
