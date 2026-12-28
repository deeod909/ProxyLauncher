#include "win.h"
static W here[1024],target[1024],cmd[32768];
void start(void){
 U n=GetModuleFileNameW(0,here,990);if(!n||n>=990)ExitProcess(1);
 while(n&&here[n-1]!=92)n--;
 here[n]=0;lstrcpynW(target,here,1024);lstrcpynW(target+n,L"Desktop\\ProxyShell.exe",34);
 W *a=GetCommandLineW();int quoted=0;
 while(*a){if(*a==34)quoted=!quoted;else if(!quoted&&*a<=32)break;a++;}
 int i=lstrlenW(target);if(i+3+lstrlenW(a)>=32767)ExitProcess(2);
 cmd[0]=34;lstrcpynW(cmd+1,target,1024);cmd[i+1]=34;lstrcpynW(cmd+i+2,a,32766-i);
 Startup st={0};Process p={0};st.size=sizeof(st);
 if(!CreateProcessW(target,cmd,0,0,0,0,0,here,&st,&p)){MessageBoxW(0,L"Не удалось открыть Desktop\\ProxyShell.exe",L"Proxy Launcher",16);ExitProcess(1);}
 CloseHandle(p.thread);CloseHandle(p.proc);ExitProcess(0);
}
