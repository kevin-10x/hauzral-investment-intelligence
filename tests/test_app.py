import os, sys, tempfile
os.environ.update(OANOR_API_KEY="x", DB_PATH=tempfile.mktemp())
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from unittest.mock import patch
import app
from fastapi.testclient import TestClient

def test_app():
    with patch("app.requests.get") as g:
        g.return_value.json.return_value={"data":{"quotes":[{"ticker":"SCOM","price":30,"volume":1,"company":"S"}]}}
        c=TestClient(app.app)
        assert c.get("/").status_code==200 and c.get("/api/market").status_code==200
        assert c.put("/api/holdings",json={"ticker":"scom","shares":10,"cost":20}).status_code==200
        assert c.get("/api/portfolio").json()[0]["gain"]==100
        assert c.get("/api/history/SCOM").json()
        f={"ticker":"SCOM","year":2025,"eps":3,"bvps":15,"dps":1.5,"source":"test"}
        assert c.put("/api/financials",json=f).status_code==200
        r=c.get("/api/research").json()[0]; assert r["pe"]==10 and r["pb"]==2 and r["yield"]==5
        from datetime import date
        assert app.expected_year("EQTY",date(2026,12,30))==2025 and app.expected_year("EQTY",date(2027,5,1))==2026
        assert app.expected_year("SCOM",date(2026,12,30))==2026 and app.expected_year("EABL",date(2026,10,1))==2025 and app.expected_year("EABL",date(2026,11,1))==2026
        assert any(x["ticker"]=="EQTY" for x in c.get("/api/reminders").json())
        assert c.get("/reminders.ics").text.count("BEGIN:VEVENT")==16
        base={"company":"X","net_income":10,"operating_cash":20,"capex":5,"assets":100,"liabilities":50,"segments":"A=60; B=40"}
        for y,gp in ((2023,50),(2024,45),(2025,40)): assert c.put("/api/statements",json={**base,"year":y,"revenue":100,"gross_profit":gp}).status_code==200
        a=c.get("/api/analysis/x").json(); assert a["years"][-1]["net_margin"]==10 and "down" in a["moat"] and a["segments"][0]["share"]==60
        for d,k,v in (("2024-01-01","sowing",100),("2025-01-01","harvest",121)): assert c.post("/api/flows",json={"project":"P","day":d,"kind":k,"amount":v}).status_code==200
        assert 20<c.get("/api/projects").json()[0]["irr"]<22 and c.get("/deep").status_code==200

def test_password(monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "s3cret")
    c = TestClient(app.app)
    assert c.get("/").status_code == 401
    assert c.get("/", auth=("u", "s3cret")).status_code == 200
    assert c.get("/health").status_code == 200

def test_invalid_auth_scheme(monkeypatch):
    monkeypatch.setenv('APP_PASSWORD', 's3cret')
    c = TestClient(app.app)
    assert c.get('/', headers={'Authorization': 'Other dTpzM2NyZXQ='}).status_code == 401
    assert c.get('/', headers={'Authorization': 'Basic !!!'}).status_code == 401

def test_account_isolation(monkeypatch,tmp_path):
    from accounts import add_user
    monkeypatch.setenv('ACCOUNT_DIR',str(tmp_path))
    monkeypatch.setenv('MULTI_USER','1')
    add_user('alice','alice-password-123')
    add_user('bobby','bobby-password-123')
    a=('alice','alice-password-123'); b=('bobby','bobby-password-123')
    c=TestClient(app.app)
    assert c.get('/').status_code==401
    assert c.put('/api/holdings',auth=a,json={'ticker':'SCOM','shares':2,'cost':10}).status_code==200
    with patch('app.quotes',return_value=[{'ticker':'SCOM','price':30}]):
        assert len(c.get('/api/portfolio',auth=a).json())==1
        assert c.get('/api/portfolio',auth=b).json()==[]
    assert c.post('/api/flows',auth=a,json={'project':'private','day':'2025-01-01','kind':'sowing','amount':100}).status_code==200
    assert c.get('/api/projects',auth=b).json()==[]
    c.delete('/api/flows/1',auth=b)
    assert len(c.get('/api/projects',auth=a).json())==1
