"""Build against committed sources so concurrent unrelated edits are not published."""
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

ROOT=Path(__file__).resolve().parents[2]
ITEM=Path('Store/Apps/media/nex-ip-tv')

if __name__=='__main__':
    stage=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(tempfile.mkdtemp(prefix='nex-ip-tv-publish-'))
    print('Isolated build:',stage,flush=True)
    if len(sys.argv)==1:
        p=subprocess.Popen(['git','archive','HEAD','Store','SDK/Samples','SDK/samples.json','Tools'],cwd=ROOT,stdout=subprocess.PIPE)
        with tarfile.open(fileobj=p.stdout,mode='r|') as archive:archive.extractall(stage,filter='data')
        if p.wait():raise SystemExit('git archive failed')
    shutil.copytree(ROOT/ITEM,stage/ITEM,dirs_exist_ok=True)
    command=[sys.executable,'-c',"import sys,runpy;sys.path.insert(0,'Tools');runpy.run_path('Tools/build_store.py',run_name='__main__')"]
    for args in ([],['--check']):
        result=subprocess.run(command+args,cwd=stage,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8')
        log=stage/('check.log' if args else 'build.log');log.write_text(result.stdout,encoding='utf-8')
        print(result.stdout[-6000:])
        if result.returncode:raise SystemExit(f'Build failed; complete log: {log}')
    old=json.loads((ROOT/'Store/catalog.json').read_text(encoding='utf-8'))
    new=json.loads((stage/'Store/catalog.json').read_text(encoding='utf-8'))
    # Existing catalogue entries must remain byte-equivalent as JSON values.
    def entries(doc):
        if isinstance(doc,list):return doc
        for key in ('apps','items'):
            if key in doc:return doc[key]
        raise ValueError('Unknown catalog shape')
    before={e['id']:e for e in entries(old)};after={e['id']:e for e in entries(new)}
    changed=[k for k in before if k!='com.sonerx7.nex-ip-tv' and before[k]!=after.get(k)]
    for key in changed:
        fields={k for k in before[key].keys()|after[key].keys() if before[key].get(k)!=after[key].get(k)}
        if key!='com.sonerx7.rustdesk' or fields!={'size','sha256'}:
            raise SystemExit('Unexpected existing entry changed: '+key)
        print('Preserving pre-existing RustDesk package/hash; baseline rebuild differs in size/hash.')
    if changed:
        new['apps']=[before[e['id']] if e['id'] in changed else e for e in new['apps']]
        (stage/'Store/catalog.json').write_text(json.dumps(new,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    outputs=[ITEM/'nex-ip-tv.nxvapp',ITEM/'icon.png',Path('Store/catalog.json'),Path('Store/dates.json'),Path('Store/README.md'),Path('Store/Apps/README.md'),Path('Store/Apps/media/README.md')]
    for path in outputs:shutil.copy2(stage/path,ROOT/path)
    pkg=ROOT/ITEM/'nex-ip-tv.nxvapp'
    digest=hashlib.sha256(pkg.read_bytes()).hexdigest()
    assert after['com.sonerx7.nex-ip-tv']['sha256']==digest
    print('Package SHA-256:',digest)
    print('Other catalog entries unchanged:',len([k for k in before if k!='com.sonerx7.nex-ip-tv']))
