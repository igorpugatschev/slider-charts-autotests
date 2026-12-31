import copy, importlib.util, json, pathlib, sys
sys.dont_write_bytecode = True
root = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('notice', root / 'scripts/linux/known-r7-notice.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
rule = module.read_policy(root / 'configs/known-ui-notices.json')
identity = {'pid': 42, 'executable': '/opt/r7/DesktopEditors', 'startTicks': '100', 'display': ':119'}
snapshot = {'schemaVersion': 1, 'identity': identity, 'treeRead': True, 'processes': [{**identity, 'parentPid': 1}], 'dialogs': [{'id':'0/0','pid':42,'role':'dialog','modal':True,'showing':True,'title':rule['title'],'message':rule['message'],'buttons':[{'id':'0/0/1','pid':42,'role':'push button','name':rule['button'],'enabled':True,'sensitive':True,'showing':True,'actions':['click']}]}]}
results = []
def check(name, value, expected):
    try:
        actual = module.match_snapshot(value, identity, rule)['status']
    except module.Gap:
        actual = 'TESTABILITY_GAP'
    assert actual == expected, (name, actual, expected)
    results.append({'name':name,'status':'PASS'})
check('exact common policy', copy.deepcopy(snapshot), 'MATCHED')
empty = copy.deepcopy(snapshot); empty['dialogs'] = []; check('read own tree, no dialog',empty,'NOT_OBSERVED')
for name, change in [
    ('no tree',lambda v:v.update(treeRead=False)),
    ('foreign dialog',lambda v:v['dialogs'][0].update(pid=43)),
    ('unknown text',lambda v:v['dialogs'][0].update(message='unknown')),
    ('ambiguous dialog',lambda v:v['dialogs'].append(copy.deepcopy(v['dialogs'][0]))),
    ('disabled button',lambda v:v['dialogs'][0]['buttons'][0].update(enabled=False)),
    ('foreign button',lambda v:v['dialogs'][0]['buttons'][0].update(pid=43)),
    ('multiple actions',lambda v:v['dialogs'][0]['buttons'][0].update(actions=['click','other']))
]:
    changed = copy.deepcopy(snapshot); change(changed); check(name,changed,'TESTABILITY_GAP')
child = copy.deepcopy(snapshot); child['processes'].append({**identity,'pid':43,'parentPid':42,'startTicks':'105'}); child['dialogs'][0]['pid']=43; child['dialogs'][0]['buttons'][0]['pid']=43
check('owned child lineage',child,'MATCHED')
for key,value in [('parentPid',1),('startTicks','99'),('display',':0'),('executable','/foreign/app')]:
    changed=copy.deepcopy(child); changed['processes'][1][key]=value; check('invalid child '+key,changed,'TESTABILITY_GAP')
class UnsupportedModal:
    action_calls = 0
    def string(self, name, node): return 'frame'
    def states(self, node): return {'modal': True}
    def actions(self, node):
        self.action_calls += 1
        raise AssertionError('unsupported modal must not inspect/invoke action')
reader = module.SnapshotReader.__new__(module.SnapshotReader)
reader.api, reader.identity, reader.count = UnsupportedModal(), identity, 0
reader.owner = lambda node: 42
try:
    reader.dialogs(1,'0')
    raise AssertionError('unsupported modal was silently skipped')
except module.Gap as error:
    assert str(error) == 'UNKNOWN_MODAL_ROLE', str(error)
assert reader.api.action_calls == 0
results.append({'name':'unsupported modal frame => GAP, no action','status':'PASS'})
print(json.dumps({'status':'PASS','scope':'PYTHON_SYNTHETIC_MATCHER_AND_READER_ONLY; UI/registry/action NOT_RUN','count':len(results),'cases':results},ensure_ascii=False))
