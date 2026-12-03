"""Read-only installed OpenCode contract audit; never submits an agent prompt."""
import hashlib,json,os,pathlib,signal,socket,subprocess,tempfile,time,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'docs/reports/tidewatch-second-provider-phase2b'
PROTECTED=['src/features/tidewatch/agentRuntimeTelemetry.ts','src/features/tidewatch/liveTelemetry.ts','src/features/tidewatch/codexTelemetryAdapter.ts','src/features/tidewatch/agentProviderRegistry.ts','src/components/tidewatch/AgentLivePanel.tsx','src/components/home/AgentActivityCapsule.tsx','scripts/rune-codex-live-relay.mjs']
def hashes():return {p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in PROTECTED}
def get(path):
 with urllib.request.build_opener(urllib.request.ProxyHandler({})).open('http://127.0.0.1:47941'+path,timeout=5) as r:return json.load(r)
with socket.socket() as s:
 s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind(('127.0.0.1',47941))
with tempfile.TemporaryDirectory(prefix='rune-opencode-source-audit-') as folder:
 env=dict(os.environ)
 for k in ['XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_STATE_HOME','XDG_CACHE_HOME']:
  env[k]=str(pathlib.Path(folder)/k.lower());pathlib.Path(env[k]).mkdir()
 env['OPENCODE_CONFIG_CONTENT']='{"plugin":[],"permission":"deny"}'
 env['OPENCODE_DISABLE_AUTOUPDATE']='true'
 before=hashes()
 with tempfile.TemporaryFile() as log:
  p=subprocess.Popen(['/Users/shidaoxiang/.npm-global/bin/opencode','serve','--pure','--hostname','127.0.0.1','--port','47941'],cwd=folder,env=env,stdout=log,stderr=log,start_new_session=True)
  try:
   health=None
   for _ in range(100):
    try:health=get('/global/health');break
    except Exception:
     if p.poll() is not None:raise RuntimeError('installed source exited before health')
     time.sleep(.1)
   if health is None:raise RuntimeError('health timeout')
   status=get('/session/status');sessions=get('/session');spec=get('/doc');print('spec paths',len(spec.get('paths',{})),flush=True);(OUT/'opencode-openapi.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2)+'\n');schemas=spec.get('components',{}).get('schemas',{})
   selected={k:v for k,v in schemas.items() if k == 'Session' or any(w in k.lower() for w in ['sessionstatus','toolpart','toolstate','assistantmessage','usermessage','permission','filediff','eventsessionstatus','eventmessage','eventfile'])}
   paths={k:list(v.keys()) for k,v in spec.get('paths',{}).items() if k.startswith('/session') or k in ['/event','/global/event','/global/health']}
   status=get('/session/status');sessions=get('/session')
   with urllib.request.build_opener(urllib.request.ProxyHandler({})).open('http://127.0.0.1:47941/event',timeout=5) as r:
    event=None
    for _ in range(20):
     line=r.readline().decode()
     if line.startswith('data:'):
      event=json.loads(line[5:].strip());break
   evidence={'source':'installed OpenCode CLI','health':health,'ownedProcessPid':p.pid,'bind':'127.0.0.1:47941','pure':True,'promptsSubmitted':0,'sessionsCreated':0,'sessionListCount':len(sessions),'sessionStatus':status,'realFirstEvent':event,'paths':paths,'endpointSchemas':{k:v for k,v in spec.get('paths',{}).items() if k in ['/session/status','/session','/event','/global/event','/session/{sessionID}/message','/session/{sessionID}/diff','/permission']},'schemaNames':list(schemas),'selectedSchemas':selected,'productionHashesBefore':before,'productionHashesAfter':hashes(),'productionUnchanged':before==hashes(),'limitations':['No real busy→completed transition invoked','No existing Desktop sessions observed','Empty isolated source does not prove historical session replay','Desktop 1.17.6 differs from inspected CLI 1.14.31','Local /doc is incomplete for session routes; use version-tagged official contract, not latest v2 docs']}
   OUT.mkdir(exist_ok=True,parents=True);(OUT/'opencode-installed-contract.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
   print(json.dumps({k:evidence[k] for k in ['health','bind','promptsSubmitted','sessionListCount','realFirstEvent','productionUnchanged']}))
  finally:
   if p.poll() is None:
    os.killpg(p.pid,signal.SIGTERM)
    try:p.wait(timeout=5)
    except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
