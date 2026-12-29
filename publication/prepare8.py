"""Assemble Alpha 8 against the previously verified portable runtime, without user data."""
from pathlib import Path, PurePosixPath
import zipfile,hashlib,json,shutil,sys
def sha(data):return hashlib.sha256(data).hexdigest()
def require(ok,why):
 if not ok:raise ValueError(why)
version=json.loads(Path('current/Desktop/resources/app/package.json').read_text())['version']
require(version=='4.0.0-alpha.8.0','Unexpected version')
base=Path('base.zip')
require(sha(base.read_bytes())=='21cf9d27bd757eea712bc48c171717152fdc1ae8997074897ec196f9e8b65351','Check the original release')
root=Path('build')/('ProxyLauncher-'+version)
root.mkdir(parents=True,exist_ok=False)
with zipfile.ZipFile(base) as z:
 for name in z.namelist():
  p=PurePosixPath(name)
  require(not p.is_absolute() and '..' not in p.parts and p.parts[0]=='ProxyLauncher-4.0.0-alpha.7.2','Unexpected archive path')
  if name.endswith('/'):continue
  f=root.joinpath(*p.parts[1:]);f.parent.mkdir(parents=True,exist_ok=True)
  with z.open(name) as src,f.open('wb') as dst:shutil.copyfileobj(src,dst)
assert json.loads((root/'Desktop/resources/app/package.json').read_text())['version']=='4.0.0-alpha.7.2'
changes=[]
for src in Path('current').rglob('*'):
 if not src.is_file():continue
 rel=src.relative_to('current');dst=root/rel
 if not dst.exists() or dst.read_bytes()!=src.read_bytes():
  require(rel.parts[0] in ('src','Desktop') or rel.as_posix()=='README.txt','Unexpected runtime change '+str(rel))
  dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dst)
  if rel.parts[0]=='Desktop':changes.append(rel.as_posix())
require('Desktop/resources/app/wifi.cjs' in changes and 'Desktop/resources/app/package.json' in changes,'Incomplete update')
require(all(f.startswith('Desktop/resources/app/') and 'node_modules' not in f for f in changes),'Unexpected file')
Path('changes.json').write_text(json.dumps(sorted(changes)))
print('Application delta',changes)
for line in Path('runtime.sha256').read_text().splitlines():
 digest,name=line.split('  ',1)
 require(sha((root/name).read_bytes())==digest,'Runtime mismatch '+name)
