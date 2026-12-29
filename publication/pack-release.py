from pathlib import Path
import json,zipfile,hashlib,shutil
index=json.loads(Path('release.json').read_text(encoding='utf-8'))
v=index['version']
out=Path('dist');out.mkdir(exist_ok=True)
root=Path('build')/('ProxyLauncher-'+v)
with zipfile.ZipFile(out/('ProxyLauncher-'+v+'-win-x64.zip'),'w',8) as z:
 for f in root.rglob('*'):
  if f.is_file():
   assert f.name not in ('network-state.json','signing-private.pem','core-config.json','xray.json')
   z.write(f,f.relative_to(root.parent))
with zipfile.ZipFile(out/'ProxyLauncher-Publisher.zip','w',8) as z:
 f='Desktop/resources/app/publisher.pem'
 z.write(root/f,f)
for source in index['sources']:shutil.copy('updates/ProxyLauncher-'+source+'-to-'+v+'.zip',out)
with (out/'SHA256SUMS.txt').open('w') as sums:
 for f in sorted(out.glob('*.zip')):
  with zipfile.ZipFile(f) as z:assert z.testzip() is None
  print(hashlib.sha256(f.read_bytes()).hexdigest(),f.name,sep='  ',file=sums)
