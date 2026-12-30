import urllib.request
import json

def test():
    # 1. Health check
    with urllib.request.urlopen('http://localhost:8000/api/health') as r:
        print("Health check:", json.loads(r.read()))

    # 2. Segregated emails
    with urllib.request.urlopen('http://localhost:8000/api/segregated-emails') as r:
        data = json.loads(r.read())
        print("Segregated emails counts:", data.get('counts'))

    # 3. Analyze single email (test pipeline)
    sample_email = (
        "Return-Path: <support@rnicrosoft.com>\n"
        "From: \"Microsoft IT Department\" <support@rnicrosoft.com>\n"
        "Subject: Urgent: Your password expires today!\n"
        "Body: Click here to reset your password immediately: [Internal Portal](https://evil-phishing-site.xyz)"
    )
    req = urllib.request.Request(
        'http://localhost:8000/api/analyze-single',
        data=json.dumps({'raw_email': sample_email}).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST'
    )
    with urllib.request.urlopen(req) as r:
        res = json.loads(r.read())
        print("Analyze single status:", res.get('status'))
        scoring = res['data']['scoring']
        print(f"Confidence Score: {scoring['score']}% | Tier: {scoring['tier']}")
        print(f"Decision: {res['data']['response']['decision']}")

    # 4. Check static file delivery
    with urllib.request.urlopen('http://localhost:8000/') as r:
        print(f"Static HTML Status: {r.getcode()} (Content length: {len(r.read())} bytes)")

    # 5. Check sync-emails speed
    import time
    t0 = time.time()
    sync_req = urllib.request.Request(
        'http://localhost:8000/api/sync-emails',
        data=json.dumps({'limit': 15}).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST'
    )
    with urllib.request.urlopen(sync_req) as r:
        sync_res = json.loads(r.read())
        elapsed = round(time.time() - t0, 3)
        print(f"Sync-emails Status: {sync_res.get('status')} | Scanned: {sync_res['data']['total_scanned']} in {elapsed}s")

if __name__ == '__main__':
    test()
