"""Registers the bundle ID and creates the App Store profile via the ASC API (reuses the NAMMALE asc.py helper; never prints keys)."""
import sys, json, base64, subprocess
sys.path.insert(0, '/workspace/nammale-v2/ios/asc'); sys.dont_write_bytecode = True
import asc
BUNDLE = 'com.ironaxis.stacksort'; PROFILE = 'Stack Sort AppStore'
OUT = '/workspace/stack-sort-ios-secrets/StackSort_AppStore.mobileprovision'
s, d = asc.call('GET', '/v1/bundleIds', params={'filter[identifier]': BUNDLE})
ids = [x for x in d.get('data', []) if x['attributes']['identifier'] == BUNDLE]
if ids: BID = ids[0]['id']; print('bundle exists', BID)
else:
    s, d = asc.call('POST', '/v1/bundleIds', {"data": {"type": "bundleIds", "attributes": {"identifier": BUNDLE, "name": "Stack Sort", "platform": "IOS"}}})
    print('create bundle', s, '' if s < 300 else json.dumps(d)[:600]); BID = d['data']['id']
serial = subprocess.run(['openssl', 'x509', '-inform', 'DER', '-in', '/workspace/nammale-v2/ios/secrets/dist_cert.cer', '-noout', '-serial'], capture_output=True, text=True).stdout.strip().split('=')[-1].upper()
s, d = asc.call('GET', '/v1/certificates', params={'limit': 50})
certs = [(c['id'], c['attributes']['certificateType'], c['attributes'].get('serialNumber','').upper(), c['attributes'].get('expirationDate')) for c in d.get('data', [])]
print('certs', [(c[0], c[1], c[3], c[2].lstrip('0') == serial.lstrip('0')) for c in certs])
match = [c for c in certs if c[2].lstrip('0') == serial.lstrip('0')]
if not match: sys.exit('no matching cert')
CID = match[0][0]
s, d = asc.call('GET', '/v1/profiles', params={'filter[name]': PROFILE})
ex = [p for p in d.get('data', []) if p['attributes']['name'] == PROFILE]
if ex: prof = ex[0]; print('profile exists', prof['id'], prof['attributes']['profileState'])
else:
    s, d = asc.call('POST', '/v1/profiles', {"data": {"type": "profiles", "attributes": {"name": PROFILE, "profileType": "IOS_APP_STORE"},
        "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": BID}}, "certificates": {"data": [{"type": "certificates", "id": CID}]}}}})
    print('create profile', s, '' if s < 300 else json.dumps(d)[:600]); prof = d['data']
A = prof['attributes']
open(OUT, 'wb').write(base64.b64decode(A['profileContent']))
print('profile saved', A['name'], A['profileState'], A.get('expirationDate'), A.get('uuid'))
s, d = asc.call('GET', '/v1/apps', params={'filter[bundleId]': BUNDLE})
print('app record:', s, [(a['id'], a['attributes']['name']) for a in d.get('data', [])])
