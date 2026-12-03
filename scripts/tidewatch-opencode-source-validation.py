"""Phase 2C-0 isolated source validation. No Rune provider or telemetry integration."""
import hashlib,json,os,pathlib,signal,socket,subprocess,tempfile,threading,time,urllib.request,urllib.error
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'docs/reports/tidewatch-opencode-source-phase2c0'
if (OUT/'source-evidence.json').exists():
 previous=json.loads((OUT/'source-evidence.json').read_text())
 if previous.get('priorSessionsConsumed',0)+previous.get('sessionsCreated',0)>=3:
  raise SystemExit('Phase 2C-0 three-session budget exhausted; explicit new authorization required to rerun.')
CLI='/Users/shidaoxiang/.npm-global/bin/opencode'; BASE='http://127.0.0.1:47942'
PROTECTED=['src/features/tidewatch/agentRuntimeTelemetry.ts','src/features/tidewatch/liveTelemetry.ts','src/features/tidewatch/codexTelemetryAdapter.ts','src/features/tidewatch/agentProviderRegistry.ts','src/components/tidewatch/AgentLivePanel.tsx','src/components/home/AgentActivityCapsule.tsx','scripts/rune-codex-live-relay.mjs']
def hashes():return {p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in PROTECTED}
def api(path,method='GET',body=None):
 req=urllib.request.Request(BASE+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})
 with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=10) as r:
  value=r.read();return json.loads(value) if value else None
E={'versionRequired':'1.14.31','sourceBinding':{'kind':'explicit configured loopback source binding','endpoint':BASE,'nativeInstanceId':None,'pidIsIdentity':False},'priorSessionsConsumed':2,'promptsSubmitted':0,'sessionsCreated':0,'events':[],'runs':[],'checks':{},'limitations':[],'productionHashesBefore':hashes()}
lock=threading.Lock(); streams=[]
def metadata(message):
 info=message.get('info',message); result={k:info[k] for k in ['id','sessionID','parentID','role','finish','time'] if k in info}
 if info.get('error'):
  result['errorName']=info['error'].get('name','UnknownError')
  data=info['error'].get('data',{})
  result['errorStatusCode']=data.get('statusCode');result['errorRetryable']=data.get('isRetryable')
 parts=[]
 for p in message.get('parts',[]):
  q={k:p[k] for k in ['id','sessionID','messageID','type','callID','tool'] if k in p}
  if p.get('state'):
   q['state']={k:p['state'][k] for k in ['status','time'] if k in p['state']}
  if p['type']=='patch':q['fileCount']=len(set(p.get('files',[])))
  parts.append(q)
 result['parts']=parts;return result
class SSE:
 def __init__(self):
  self.stopped=False;self.response=None;self.connected=threading.Event();self.thread=threading.Thread(target=self.read,daemon=True);self.thread.start();streams.append(self)
 def read(self):
  try:
   self.response=urllib.request.build_opener(urllib.request.ProxyHandler({})).open(BASE+'/event',timeout=30)
   while not self.stopped:
    line=self.response.readline().decode()
    if not line:break
    if not line.startswith('data:'):continue
    v=json.loads(line[5:].strip());typ=v.get('type');p=v.get('properties',{});rec={'type':typ,'receivedAt':int(time.time()*1000)}
    if typ=='server.connected':self.connected.set()
    if typ=='session.status':rec.update({'sessionID':p.get('sessionID'),'status':p.get('status',{}).get('type')})
    elif typ=='message.updated':rec['message']=metadata(p.get('info',{}))
    elif typ=='message.part.updated':rec['part']=metadata({'info':{},'parts':[p.get('part',{})]})['parts'][0]
    elif typ=='session.error':rec.update({'sessionID':p.get('sessionID'),'errorName':p.get('error',{}).get('name')})
    elif typ=='session.diff':rec.update({'sessionID':p.get('sessionID'),'fileCount':len({x['file'] for x in p.get('diff',[])})})
    elif typ=='session.created':rec['sessionID']=p.get('sessionID') or p.get('info',{}).get('id')
    if typ in ['server.connected','server.heartbeat','session.status','session.error','message.updated','message.part.updated','session.diff','session.created']:
     with lock:E['events'].append(rec)
  except Exception as e:
   if not self.stopped:
    with lock:E['events'].append({'type':'source-stream-lost','exceptionType':type(e).__name__})
 def stop(self):
  self.stopped=True
  # Shutdown socket owned by this stream; do not wait for the heartbeat.
  try:self.response.fp.raw._sock.shutdown(socket.SHUT_RDWR)
  except Exception:pass
  self.thread.join(timeout=2)
def wait(fn,label,timeout=100):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  value=fn()
  if value:return value
  time.sleep(.15)
 raise RuntimeError('timeout:'+label)
def messages(sid):return api('/session/'+sid+'/message')
def is_terminal_response(m):
 i=m.get('info',m)
 return i.get('role')=='assistant' and i.get('finish')=='stop' and i.get('time',{}).get('completed') is not None and not i.get('error')
def start(title,prompt,model):
 assert E['sessionsCreated']+E['priorSessionsConsumed']<3
 session=api('/session','POST',{'title':title});sid=session['id'];E['sessionsCreated']+=1
 run={'sessionID':sid,'title':title,'messages':[],'runningObserved':False,'completed':False};E['runs'].append(run)
 api('/session/'+sid+'/prompt_async','POST',{'model':model,'parts':[{'type':'text','text':prompt}]});E['promptsSubmitted']+=1
 print(json.dumps({'started':title,'sessionID':sid}),flush=True)
 def user():
  for m in messages(sid):
   if m['info']['role']=='user':return m['info']['id']
 run['requestID']=wait(user,'source user message')
 return run
def busy(run):
 return any(e.get('type')=='session.status' and e.get('sessionID')==run['sessionID'] and e.get('status')=='busy' for e in E['events'])
def finish(run):
 sid=run['sessionID'];rid=run['requestID']
 def terminal():
  ms=messages(sid);run['messages']=[metadata(m) for m in ms];run['runningObserved']=busy(run)
  answers=[m for m in ms if m['info'].get('role')=='assistant' and m['info'].get('parentID')==rid]
  final=next((m for m in reversed(answers) if is_terminal_response(m)),None)
  error=next((m for m in answers if m['info'].get('error')),None)
  idle=api('/session/status').get(sid,{}).get('type','idle')=='idle'
  tools=[p for m in answers for p in m.get('parts',[]) if p.get('type')=='tool']
  tools_ok=all(p.get('state',{}).get('status')=='completed' for p in tools)
  if idle and (final or error):return {'success':bool(final and not error and tools_ok),'final':final,'error':error,'messages':ms}
 result=wait(terminal,'terminal '+run['title'])
 run['completed']=result['success'];final=result['final'];run['terminalResponseCompletedAt']=final['info']['time']['completed'] if final else None;run['completedAt']=run['terminalResponseCompletedAt'] if run['completed'] else None
 if result['error']:run['errorName']=result['error']['info']['error']['name']
 run['commandIds']=list({(p['messageID'],p['id'],p.get('callID')) for m in result['messages'] if m['info'].get('parentID')==rid for p in m['parts'] if p['type']=='tool' and p.get('tool')=='bash'})
 run['commandCount']=len(run['commandIds'])
 # Patch records carry source sessionID/messageID, unlike unrelated file watchers.
 paths={f for m in result['messages'] if m['info'].get('parentID')==rid for p in m['parts'] if p['type']=='patch' and p.get('sessionID')==sid and p.get('messageID')==m['info']['id'] for f in p.get('files',[])}
 run['attributedPatchFileCount']=len(paths)
 run['stableSessionReadback']=api('/session/'+sid)['id']==sid
 print(json.dumps({'terminal':run['title'],'completed':run['completed'],'commands':run['commandCount'],'files':len(paths),'errorName':run.get('errorName')}),flush=True)
 return result
with socket.socket() as sock:
 sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);sock.bind(('127.0.0.1',47942))
with tempfile.TemporaryDirectory(prefix='rune-opencode-validation-') as folder:
 work=pathlib.Path(folder)/'workspace';work.mkdir();(work/'fixture.txt').write_text('source-validation-fixture\n');(work/'validate.py').write_text("import pathlib,time\np=pathlib.Path('fixture.txt')\nassert p.read_text()=='source-validation-fixture\\n'\npathlib.Path('proof.txt').write_text('source-proof')\ntime.sleep(4)\nprint('fixture verified')\n")
 subprocess.run(['git','init','-q'],cwd=work,check=True);subprocess.run(['git','add','fixture.txt','validate.py'],cwd=work,check=True)
 subprocess.run(['git','-c','user.name=Source Validation','-c','user.email=source-validation@invalid.local','commit','-qm','isolated fixture'],cwd=work,check=True)
 env=dict(os.environ)
 for k in ['XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_STATE_HOME','XDG_CACHE_HOME']:
  env[k]=folder+'/'+k.lower();pathlib.Path(env[k]).mkdir()
 env['OPENCODE_DISABLE_AUTOUPDATE']='true';env['OPENCODE_CONFIG_CONTENT']=json.dumps({'plugin':[],'permission':{'*':'deny','bash':{'*':'deny','python3 validate.py':'allow'}}})
 # Only the already-configured DeepSeek credential is reused locally in a temporary source. Never record it.
 for k in list(env):
  if k.endswith(('_API_KEY','_TOKEN','_PASSWORD','_SECRET')) or k in ['OPENCODE_CONFIG','OPENCODE_CONFIG_DIR']:env.pop(k,None)
 auth=json.loads((pathlib.Path.home()/'.local/share/opencode/auth.json').read_text()).get('deepseek')
 assert auth and auth.get('type')=='api','Existing DeepSeek API credential unavailable'
 authdir=pathlib.Path(env['XDG_DATA_HOME'])/'opencode';authdir.mkdir(exist_ok=True);authfile=authdir/'auth.json';authfile.write_text(json.dumps({'deepseek':auth}));authfile.chmod(0o600);auth=None
 E['credentialHandling']='Existing DeepSeek canonical credential copied only to temporary mode-0600 source auth file; removed with temporary directory; never evidence/browser'
 version=subprocess.run([CLI,'--version'],cwd=work,env=env,capture_output=True,text=True,check=True).stdout.strip();assert version=='1.14.31';E['versionObserved']=version
 with tempfile.TemporaryFile() as log:
  process=subprocess.Popen([CLI,'serve','--pure','--hostname','127.0.0.1','--port','47942'],cwd=work,env=env,stdout=log,stderr=log,start_new_session=True);E['ownedPidForTeardownOnly']=process.pid
  try:
   def health():
    try:return api('/global/health')
    except Exception:return None
   E['health']=wait(health,'source health',20);assert E['health']['version']=='1.14.31'
   sse=SSE();assert sse.connected.wait(15);E['checks']['ready']=True
   providers=api('/provider');target=next(p for p in providers['all'] if p['id']=='deepseek');modelInfo=target['models']['deepseek-chat'];E['modelForIsolatedValidation']={'providerID':'deepseek','modelID':'deepseek-chat','cost':modelInfo.get('cost')}
   model={'providerID':'deepseek','modelID':'deepseek-chat'}
   a=start('validation-A','Run exactly this one bash command: python3 validate.py . The fixture script validates the input and writes one proof file. Do not read or modify any other files, use network, extra tools or subagents. After the command completes successfully, finish with a short confirmation.',model)
   wait(lambda:busy(a),'A busy');sse.stop();reconnected=SSE();assert reconnected.connected.wait(15)
   E['checks']['reconnectSessionReadback']=api('/session/'+a['sessionID'])['id']==a['sessionID']
   old=json.loads((OUT/'initial-api-error-evidence.json').read_text())
   captured=next(e for e in reversed(old['events']) if e.get('type')=='message.updated' and e.get('message',{}).get('parentID')==old['runs'][0]['requestID'])
   accepted=captured['message'].get('sessionID')==a['sessionID'] and captured['message'].get('parentID')==a['requestID']
   E['capturedRealEventStaleFixture']={'label':'audit-only captured prior-source error replay','event':captured,'activeSessionID':a['sessionID'],'activeRequestID':a['requestID'],'accepted':accepted};assert not accepted
   ra=finish(a)
   if not ra['success']:raise RuntimeError('real-success-not-established')
   E['checks']['controlledFileExists']=(work/'proof.txt').exists()
   if not E['checks']['controlledFileExists']:raise RuntimeError('controlled-file-mutation-not-established')
   E['checks']['negativeErrorNotCompleted']=not old['runs'][0]['completed'] and old['runs'][0]['errorName']=='APIError'
   listed=api('/session');E['history']=[{'sessionID':x['id'],'matchedValidationSession':x['id'] in [r['sessionID'] for r in E['runs']]} for x in listed]
   E['checks']['historyIdentity']=all(any(x['id']==r['sessionID'] for x in listed) for r in [a])
   E['historyProjection']=[{'historical':True,'sessionID':r['sessionID'],'requestID':r['requestID'],'completedAt':r['completedAt']} for r in [a] if r['completed']]
   E['checks']['historyDoesNotPromoteCurrent']='separate audit-only history projection; no calls to Rune liveTelemetry'
   E['checks']['running']=all(r['runningObserved'] for r in E['runs']);E['checks']['completed']=a['completed'];E['result']='READY'
  except Exception as exc:
   E['result']='BLOCKED';E['blocker']=str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__;print(json.dumps({'result':E['result'],'blocker':E['blocker']}),flush=True)
  finally:
   for stream in streams:stream.stop()
   if process.poll() is None:
    os.killpg(process.pid,signal.SIGTERM)
    try:process.wait(timeout=5)
    except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
   try:api('/global/health');E['checks']['sourceStopDisconnected']=False
   except Exception:E['checks']['sourceStopDisconnected']=True
   E['productionHashesAfter']=hashes();E['productionUnchanged']=E['productionHashesBefore']==E['productionHashesAfter']
   OUT.mkdir(parents=True,exist_ok=True);(OUT/'source-evidence.json').write_text(json.dumps(E,ensure_ascii=False,indent=2)+'\n')
   print(json.dumps({'result':E['result'],'sessions':E['sessionsCreated'],'productionUnchanged':E['productionUnchanged'],'sourceStopped':E['checks']['sourceStopDisconnected']}),flush=True)
