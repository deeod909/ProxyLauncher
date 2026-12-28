"""Build with x86-64 Linux GCC and GNU binutils with i386pep."""
import re,subprocess,tempfile,pathlib,os
P=pathlib.Path
src=P(__file__).resolve().parent
def run(*args):
    subprocess.run(args,check=True)
with tempfile.TemporaryDirectory() as temp:
    os.chdir(temp)
    libs=[]
    for block in (src/'win.h').read_text().split('// @')[1:]:
        dll,defs=block.split('\n',1)
        names=re.findall(r'^extern [^(]*?\b(\w+)\(', defs,re.M)
        P('exports.def').write_text('LIBRARY '+dll+'.dll\nEXPORTS\n'+'\n'.join(names)+'\n')
        P('stub.s').write_text('\n'.join('.globl '+n+'\n'+n+': ret' for n in names)+'\n')
        run('as','-o','stub.o','stub.s')
        run('ld','-mi386pep','--dll','--out-implib',dll+'.a','exports.def','stub.o','-o','stub.dll')
        libs.append(dll+'.a')
    run('gcc','-Os','-Wall','-Wno-misleading-indentation','-mabi=ms','-mno-red-zone','-fshort-wchar','-fpie','-fno-jump-tables','-fno-asynchronous-unwind-tables','-fno-ident','-ffreestanding','-fno-stack-protector','-Werror=frame-larger-than=3200','-c',src/'launcher.c','-o','app.o')
    # Win32 resource tree: icon 1, group 1, application manifest 1.
    import struct
    ico=(src/'logo.ico').read_bytes()
    n=struct.unpack_from('<H',ico,4)[0]
    group=bytearray(ico[:6])
    items=[]
    for i in range(n):
        row=ico[6+i*16:22+i*16]
        size,offset=struct.unpack_from('<II',row,8)
        items.append(ico[offset:offset+size])
        group.extend(row[:12]+struct.pack('<H',i+1))
    tree=['.section .rsrc,"a"','root:','.long 0,0,0,196608']
    groups={3:items,14:[group],24:[(src/'app.manifest').read_bytes()]}
    for t in groups: tree.append(f'.long {t},0x80000000+type{t}-root')
    for t,blobs in groups.items():
        tree.extend([f'type{t}:',f'.long 0,0,0,{len(blobs)<<16}'])
        for k in range(len(blobs)):tree.append(f'.long {k+1},0x80000000+l{t}_{k}-root')
    for t,blobs in groups.items():
        for k in range(len(blobs)):
            a=f'{t}_{k}'
            tree.extend([f'l{a}:',f'.long 0,0,0,65536,0,d{a}-root'])
    for t,blobs in groups.items():
        for k,b in enumerate(blobs):
            a=f'{t}_{k}'
            tree.extend([f'd{a}:',f'.long data{a}-0x140000000,{len(b)},0,0'])
    for t,blobs in groups.items():
        for k,b in enumerate(blobs):
            a=f'{t}_{k}'
            P(a).write_bytes(b)
            tree.extend(['.balign 4',f'data{a}:',f'.incbin "{a}"'])
    P('resource.s').write_text('\n'.join(tree)+'\n')
    run('as','-o','resource.o','resource.s')
    run('ld','-mi386pep','-e' ,'start','--no-insert-timestamp','--subsystem','windows:6.1','--stack','2097152,65536','-s','app.o','resource.o',*libs,'-o',src.parent/'ProxyLauncher.exe')
