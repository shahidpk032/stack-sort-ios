"""Stack Sort TestFlight setup: export compliance, internal group, tester. Reuses the NAMMALE asc.py helper (read-only)."""
import sys, json
sys.path.insert(0, '/workspace/nammale-v2/ios/asc'); sys.dont_write_bytecode = True
import asc
APP='6847215949'
def p(label,r): s,d=r; print(label,s,'' if s<300 else json.dumps(d)[:500]); return s,d
s,d=asc.call('GET','/v1/builds',params={'filter[app]':APP,'limit':5})
if not d.get('data'): print('no build yet', s); sys.exit(2)
b=d['data'][0]; A=b['attributes']; BID=b['id']
print('build',BID,A['version'],A['processingState'],'nonExempt=',A.get('usesNonExemptEncryption'))
if A['processingState']!='VALID': sys.exit(3)
if A.get('usesNonExemptEncryption') is None:
    p('export compliance', asc.call('PATCH',f'/v1/builds/{BID}',{"data":{"type":"builds","id":BID,"attributes":{"usesNonExemptEncryption":False}}}))
s,d=asc.call('GET',f'/v1/apps/{APP}/betaGroups')
g=[x for x in d.get('data',[]) if x['attributes']['isInternalGroup']]
if g: G=g[0]['id']; print('group exists',g[0]['attributes']['name'])
else:
    s,d=p('create group', asc.call('POST','/v1/betaGroups',{"data":{"type":"betaGroups","attributes":{"name":"Stack Sort Team","isInternalGroup":True,"hasAccessToAllBuilds":True},
        "relationships":{"app":{"data":{"type":"apps","id":APP}}}}}))
    G=d['data']['id']
s,d=asc.call('GET','/v1/users',params={'filter[username]':'mohdshahidspk@icloud.com'})
print('ASC user found:', bool(d.get('data')))
s,d=asc.call('GET',f'/v1/betaGroups/{G}/betaTesters')
if any(t['attributes'].get('email','').lower()=='mohdshahidspk@icloud.com' for t in d.get('data',[])): print('tester already in group')
else:
    p('add tester', asc.call('POST','/v1/betaTesters',{"data":{"type":"betaTesters","attributes":{"email":"mohdshahidspk@icloud.com","firstName":"Mohamed","lastName":"Shahid"},
        "relationships":{"betaGroups":{"data":[{"type":"betaGroups","id":G}]}}}}))
s,d=asc.call('GET',f'/v1/betaGroups/{G}/betaTesters')
for t in d.get('data',[]): print('tester', t['attributes'].get('email'), t['attributes'].get('inviteType'), t['attributes'].get('state'))
s,d=asc.call('GET',f'/v1/betaGroups/{G}/builds')
print('group builds', s, [(x['id'], x['attributes']['version']) for x in d.get('data',[])])
s,d=asc.call('GET',f'/v1/builds/{BID}/buildBetaDetail')
print('beta detail', d.get('data',{}).get('attributes'))
