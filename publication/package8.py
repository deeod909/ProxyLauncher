import zipfile,hashlib,json
from pathlib import Path
root=Path('build/ProxyLauncher-4.0.0-alpha.8.0')
out=Path('dist')
out.mkdir(exist_ok=True)
files=json.loads(Path('changes.json').read_text())
with zipfile.ZipFile(out/'ProxyLauncher-Alpha7.2-to-8.0-manual.zip','w',8) as z:
 for name in files:z.write(root/name,name)
with zipfile.ZipFile(out/'ProxyLauncher-4.0.0-alpha.8.0-win-x64.zip','w',8) as z:
 for p in sorted(root.rglob('*')):
  if p.is_file():z.write(p,p.relative_to(root.parent))
with (out/'SHA256SUMS.txt').open('w') as sums:
 for p in sorted(out.glob('*.zip')):
  with zipfile.ZipFile(p) as z:
   assert z.testzip() is None
   assert not any(name.lower().endswith(('.vbs','/3proxy.exe','/3proxy.cfg','/network-state.json','/signing-private.pem')) for name in z.namelist())
   for f in files:
    assert z.read(f if 'manual' in p.name else root.name+'/'+f)==(root/f).read_bytes()
  print(hashlib.sha256(p.read_bytes()).hexdigest(),p.name,sep='  ',file=sums)
