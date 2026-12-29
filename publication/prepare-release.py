from pathlib import Path
import hashlib,zipfile,json,shutil
version=json.loads(Path("release.json").read_text(encoding='utf-8'))['version']
base=Path('base.zip')
assert hashlib.sha256(base.read_bytes()).hexdigest()=='4868af95f9ded6e535c24ca0e188c0884a85e65d75e037014aac592452436eeb'
with zipfile.ZipFile(base) as z:z.extractall('build')
root=Path('build')/('ProxyLauncher-'+version)
Path('build/ProxyLauncher-4.0.0-alpha.8.0').rename(root)
index=json.loads(Path('release.json').read_text(encoding='utf-8'))
files=set()
for f in Path('current').rglob('*'):
 if not f.is_file():continue
 rel=f.relative_to('current');dst=root/rel
 if rel.parts[0]=='Desktop' and rel.name!='publisher.pem' and (not dst.exists() or f.read_bytes()!=dst.read_bytes()):files.add(rel.as_posix())
 dst.parent.mkdir(exist_ok=True,parents=True)
 shutil.copyfile(f,dst)
if '4.0.0-alpha.8.0' in index['sources']:
 with zipfile.ZipFile('updates/ProxyLauncher-4.0.0-alpha.8.0-to-'+version+'.zip') as z:
  assert set(z.namelist())-{'release.json'}==files,files
for line in Path('runtime.sha256').read_text(encoding='utf-8').splitlines():
 digest,name=line.split('  ',1)
 assert hashlib.sha256((root/name).read_bytes()).hexdigest()==digest
