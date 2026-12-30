'use strict';
const assert=require('node:assert/strict');
const {rows,inspect}=require('../Desktop/resources/app/audit.cjs');
const b=Buffer.alloc(28);b.writeUInt32LE(1);b.writeUInt32LE(5,4);b.set([10,1,1,1],8);b.set([203,0,113,7],16);b.writeUInt32LE(55,24);
const v=Buffer.alloc(60);v.writeUInt32LE(1);v[4]=32;v[28]=32;v.writeUInt32LE(5,52);v.writeUInt32LE(66,56);
const table=[...rows(b,false),...rows(v,true),{pid:66,remote:'127.0.0.1'},{pid:66,remote:'::1'}];
const run=ip=>inspect(table,new Set([55]),new Map([[66,'Example']]),ip);
assert.deepEqual(run('10.1.1.1'),{total:1,wrong:0,direct:[['Example',1]]});
assert.equal(run('10.1.1.2').wrong,1);
assert.throws(()=>rows(b.subarray(0,15),false));
console.log('PASS TCP audit IPv4, IPv6, loopback exclusions and interface mismatch')
