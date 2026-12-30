'use strict';
class Traffic {
 constructor(nodes){this.ids=new Set(nodes.map(n=>n.id));this.points=[]}
 sample(c,t=performance.now()){
  const {downloadTotal:down,uploadTotal:up}=c;
  if(![down,up].every(v=>Number.isFinite(v)&&v>=0)||!Array.isArray(c.connections))throw Error('Нет счётчиков трафика');
  const prev=this.prev;
  const dt=prev?t-prev.t:0;
  let rate=null;
  if(dt>0&&dt<12000&&down>=prev.down&&up>=prev.up){
   rate={down:(down-prev.down)*1000/dt,up:(up-prev.up)*1000/dt};
   this.points.push({...rate,t});
   this.points=this.points.filter(p=>t-p.t<60000).slice(-15)
  }else this.points=[];
  this.prev={down,up,t};
  const active=Object.create(null);
  for(const x of c.connections){
   const id=x.chains?.find(k=>this.ids.has(k));
   if(!id)continue;
   const a=active[id]??={count:0,down:0,up:0};
   a.count++;a.down+=Number(x.download)||0;a.up+=Number(x.upload)||0
  }
  return {rate,points:this.points,active,at:Date.now()}
 }
}
module.exports={Traffic}
