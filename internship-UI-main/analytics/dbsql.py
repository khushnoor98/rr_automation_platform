"""Tiny helper to run SQL on the workspace's SQL warehouse through the Statement Execution API.

Uses the Databricks CLI login (`databricks auth token`), so no secret is stored here. Nothing is printed
about the token. Usage:  python dbsql.py "SELECT 1"   or   python dbsql.py --file silver.sql
"""
import json, re, subprocess, sys, urllib.request

HOST = "https://dbc-667455ad-94fb.cloud.databricks.com"
WAREHOUSE = "9f39bd4b7269d72a"   # Serverless Starter Warehouse (2X-Small)

_token = None
def _tok():
    global _token
    if _token is None:
        out = subprocess.run(["databricks", "auth", "token", "--host", HOST], capture_output=True, text=True, shell=True).stdout
        _token = json.loads(out)["access_token"]
    return _token

def run(sql):
    req = urllib.request.Request(f"{HOST}/api/2.0/sql/statements/", method="POST",
        headers={"Authorization": f"Bearer {_tok()}", "Content-Type": "application/json"},
        data=json.dumps({"warehouse_id": WAREHOUSE, "statement": sql, "wait_timeout": "50s", "format": "JSON_ARRAY"}).encode())
    d = json.load(urllib.request.urlopen(req))
    st = d["status"]
    if st["state"] != "SUCCEEDED":
        raise RuntimeError(st.get("error", st))
    cols = [c["name"] for c in d.get("manifest", {}).get("schema", {}).get("columns", [])]
    return cols, d.get("result", {}).get("data_array", [])

def run_file(path):
    text = open(path, encoding="utf-8").read()
    for s in re.split(r";\s*\n", text):
        s = s.strip()
        if s and not all(l.startswith("--") for l in s.splitlines()):
            head = re.sub(r"\s+", " ", re.sub(r"--[^\n]*\n", "", s))[:70]
            run(s); print("ok  ", head)

if __name__ == "__main__":
    if sys.argv[1] == "--file": run_file(sys.argv[2])
    else:
        c, r = run(sys.argv[1]); print("\t".join(c)); [print("\t".join("" if v is None else str(v) for v in row)) for row in r]
