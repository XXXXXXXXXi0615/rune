"""Read-only source preflight. Never creates sessions or submits messages."""
import hashlib, json, os, pathlib, shutil, signal, socket, subprocess, tempfile, time, urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/reports/tidewatch-opencode-preflight-2c01/evidence.json'
CLI=shutil.which('opencode')
E={'sessionsCreated':0,'messagesSubmitted':0,'agentTasks':0,'requests':[]}
def hashes():
 return {str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for base in ('src','public') for p in (ROOT/base).rglob('*') if p.is_file()}
before=hashes()
with tempfile.TemporaryDirectory(prefix='rune-opencode-preflight-') as folder:
 work=pathlib.Path(folder)/'workspace';work.mkdir()
 env=dict(os.environ)
 for k in list(env):
  if k.endswith(('_API_KEY','_TOKEN','_PASSWORD','_SECRET')) or k.startswith('OPENCODE_'):env.pop(k,None)
 for k in ['XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_STATE_HOME','XDG_CACHE_HOME']:
  env[k]=str(pathlib.Path(folder)/k.lower());pathlib.Path(env[k]).mkdir()
 env['OPENCODE_DISABLE_AUTOUPDATE']='true'
 env['OPENCODE_CONFIG_CONTENT']=json.dumps({'plugin':[],'model':'deepseek/deepseek-chat','permission':{'*':'deny','bash':{'*':'deny','python3 proof.py':'allow'}}})
 E['version']=subprocess.check_output([CLI,'--version'],cwd=work,env=env,text=True).strip()
 if E['version']!='1.14.31':
  E['result']='BLOCKED_VERSION_MISMATCH';OUT.write_text(json.dumps(E,indent=2));raise SystemExit(1)
 authpath=pathlib.Path.home()/'.local/share/opencode/auth.json'
 auth=json.loads(authpath.read_text()).get('deepseek') if authpath.exists() else None
 E['authMetadata']={'provider':'deepseek','recordPresent':bool(auth),'type':auth.get('type') if auth else None,'secretPresent':bool(auth and auth.get('key')),'acceptance':'UNPROVEN'}
 if auth:
  d=pathlib.Path(env['XDG_DATA_HOME'])/'opencode';d.mkdir(exist_ok=True);p=d/'auth.json'
  fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
  with os.fdopen(fd,'w') as f:json.dump({'deepseek':auth},f)
 auth=None
 scratch=work/'preflight-write-check.txt';scratch.write_text('preflight-only');assert scratch.read_text()=='preflight-only';scratch.unlink()
 E['environment']={'workspaceWritable':True,'createReadRemove':True,'git':shutil.which('git'),'shell':env.get('SHELL','/bin/sh'),'python':shutil.which('python3'),'fixtureExecuted':False}
 assert os.access(E['environment']['shell'],os.X_OK)
 with socket.socket() as s:s.bind(('127.0.0.1',47942))
 def get(path):
  assert path in ['/global/health','/provider','/config']
  with urllib.request.build_opener(urllib.request.ProxyHandler({})).open('http://127.0.0.1:47942'+path,timeout=2) as r:data=json.load(r)
  E['requests'].append({'method':'GET','path':path});return data
 with tempfile.TemporaryFile() as log:
  proc=subprocess.Popen([CLI,'serve','--pure','--hostname','127.0.0.1','--port','47942'],cwd=work,env=env,stdout=log,stderr=log,start_new_session=True)
  E['ownedSourcePid']=proc.pid
  try:
   deadline=time.monotonic()+25
   while True:
    try:E['health']=get('/global/health');break
    except Exception:
     if time.monotonic()>deadline:raise
     time.sleep(.25)
   assert E['health']['version']=='1.14.31'
   providers=get('/provider');provider=next((p for p in providers['all'] if p['id']=='deepseek'),None)
   model=provider.get('models',{}).get('deepseek-chat') if provider else None
   E['provider']={'id':'deepseek','exists':bool(provider),'connectedMetadata':'deepseek' in providers.get('connected',[]),'model':'deepseek-chat','modelExists':bool(model),'toolcallCapability':model.get('capabilities',{}).get('toolcall') if model else None}
   config=get('/config');E['config']={'model':config.get('model'),'permission':config.get('permission'),'pluginCount':len(config.get('plugin',[]))}
  finally:
   os.killpg(proc.pid,signal.SIGTERM)
   try:proc.wait(timeout=10)
   except subprocess.TimeoutExpired:os.killpg(proc.pid,signal.SIGKILL);proc.wait()
   E['ownedSourceStopped']=True
E['productionHashesUnchanged']=before==hashes()
E['authReadiness']='UNPROVEN: metadata confirms presence, not provider acceptance; no authenticated request executed'
E['recommendation']='NOT READY — DO NOT AUTHORIZE NEW SESSIONS'
E['result']='BLOCKED'
OUT.write_text(json.dumps(E,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(E,ensure_ascii=False,indent=2))
