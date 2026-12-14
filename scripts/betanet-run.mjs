import {spawn,execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {createThruClient,Pubkey,AccountView} from '@thru/sdk';
import {StateProofType} from '@thru/sdk/proto';
const rpc='https://rpc.betanet.thru.org';
async function rpcFetch(input,init) {
  const req=new Request(input,init); const url=new URL(req.url);
  if(url.origin!==rpc || !/^\/thru\.services\.v1\.[A-Za-z0-9]+\/[A-Za-z0-9]+$/.test(url.pathname))throw new Error('Unexpected RPC destination '+url.origin+url.pathname);
  const bytes=Buffer.from(await req.arrayBuffer());
  return new Promise((resolve,reject)=>{
    const args=['-sS','--max-time','65','--max-filesize','12000000','-X',req.method,'-D','-'];
    for(const [k,v] of req.headers) args.push('-H',k+': '+v);
    args.push('--data-binary','@-',req.url);
    const p=spawn('curl',args);const chunks=[];
    p.stdout.on('data',b=>chunks.push(b));
    p.stderr.on('data',s=>process.stderr.write(s));
    p.stdin.on('error',()=>{});
    p.on('error',reject);
    p.on('close',code=>{
      if(code)return reject(new Error('RPC transport exit '+code));
      let raw=Buffer.concat(chunks), head='';
      while(raw.subarray(0,5).toString()==='HTTP/'){
        const idx=raw.indexOf(Buffer.from('\r\n\r\n'));
        if(idx<0)return reject(new Error('Invalid HTTP response'));
        head=raw.subarray(0,idx).toString();raw=raw.subarray(idx+4);
      }
      const [line,...rows]=head.split('\r\n');
      const status=Number(line.match(/^HTTP\/\S+ (\d+)/)?.[1]??502);
      const headers=new Headers();
      for(const row of rows){const i=row.indexOf(':');if(i>0)headers.append(row.slice(0,i),row.slice(i+1).trim());}
      if(status===429) return reject(Error('Betanet RPC rate limit reached; stop rather than retrying.'));
      resolve(new Response(raw,{status,headers}));
    });
    p.stdin.end(bytes);
  });
}


const client=createThruClient({baseUrl:rpc,transportOptions:{fetch:rpcFetch}});
const rpcDelay = (ms) => new Promise(r => setTimeout(r,ms));
const program='ta_H8t2Eu6Jh4kPVisC21kK1UyEY1yfRGBCt1KuMGCYtQ9';
const cli=process.env.THRU_CLI ?? 'thru';
const json=(x)=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
function log(x){console.log(json(x));}
function signer(alias){
 const info=JSON.parse(execFileSync(cli,['--json','keys','get',alias],{encoding:'utf8'})).keys;
 const data=JSON.parse(readFileSync(info.source.path,'utf8'));
 return {publicKey:Pubkey.from(info.public_key),privateKey:Buffer.from(data.seed,'hex')};
}
if (process.env.BIDSEAL_CONFIRM_BETANET !== '1') throw Error('Set BIDSEAL_CONFIRM_BETANET=1 to send testnet transactions.');
const bidders=[signer(process.env.BIDSEAL_BIDDER_A ?? 'default'),signer(process.env.BIDSEAL_BIDDER_B ?? 'bidseal-b')];
if(process.env.BIDSEAL_SETTLER_ALIAS)bidders.push(signer(process.env.BIDSEAL_SETTLER_ALIAS));
if (new Set(bidders.map(b=>b.publicKey.toThruFmt())).size !== bidders.length) throw Error('Use distinct activated Betanet accounts.');
const prefix=n=>Buffer.from([n,2,0]);
const le=(n)=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;};
const current=async()=>BigInt((await client.node.getStatus()).finalizedSlot);
let budget=35;
let chainIdRequest;
async function prepare(round,i,instructionData){
 const [height,account,chainId,data]=await Promise.all([
  client.blocks.getBlockHeight(),client.accounts.get(bidders[i].publicKey,{view:AccountView.FULL}),
  chainIdRequest ??= client.chain.getChainId(),
  typeof instructionData==='function'?instructionData():instructionData
 ]);
 if(account.meta?.nonce===undefined)throw Error('Cannot verify payer nonce');
 return client.transactions.buildAndSign({feePayer:bidders[i],program,header:{nonce:account.meta.nonce,startSlot:height.locallyExecuted,chainId,fee:0n,computeUnits:300000,stateUnits:2,memoryUnits:1000,expiryAfter:350},accounts:{readWrite:[round.address],readOnly:[]},instructionData:data});
}
async function send(label,round,tx,expectedError=0n){
 if (--budget < 0) throw Error('Public transaction budget exceeded');
 const sig=tx.signature.toThruFmt(), begin=performance.now();
 for await(const update of client.transactions.sendAndTrack(tx.rawTransaction,{timeoutMs:45000})){
  const e=update.executionResult;if(!e)continue;
  const row={label,round:round.address,sig,slot:update.slot,ms:Math.round(performance.now()-begin),vmError:e.vmError,userErrorCode:e.userErrorCode,computeUnits:e.consumedComputeUnits};
  log(row);
  if(expectedError===0n ? (e.vmError!==0||e.userErrorCode!==0n) : e.userErrorCode!==expectedError)throw Error(label+' execution mismatch');
  return row;
 }
 throw Error(label+' outcome uncertain: '+sig);
}
const tx=async(label,round,i,data,error)=>send(label,round,await prepare(round,i,data),error);
async function setup(name,commitEnd,revealEnd,amounts=[37n,59n]) {
 const seed=Buffer.alloc(32);seed.write(name);
 const {address}=client.helpers.deriveProgramAddress({programAddress:program,seed});
 const round={address,commitEnd,revealEnd};
 const keys=bidders.slice(0,2).map(b=>Buffer.from(b.publicKey.toBytes()));
 round.bids=amounts.map(amount=>Buffer.concat([le(amount),randomBytes(32)]));
 round.commits=round.bids.map((b,i)=>Buffer.concat([prefix(1), createHash('sha256').update(Buffer.concat([Buffer.from('BSL2'),Buffer.from(Pubkey.from(address).toBytes()),keys[i],b])).digest()]));
 await tx(name+' init',round,0,async()=>{
  const proof=await client.proofs.generate({address,proofType:StateProofType.CREATING});
  const len=Buffer.alloc(4); len.writeUInt32LE(proof.proof.length);
  return Buffer.concat([prefix(0),seed,len,...keys,le(commitEnd),le(revealEnd),Buffer.from(proof.proof)]);
 });
 return round;
}
async function state(round,expected,expectedBids) {
 const account=await client.accounts.get(round.address,{view:AccountView.FULL});
 const d=Buffer.from(account.data?.data??[]);
 if(account.meta?.owner?.toThruFmt()!==program || d.length!==164 || d[0]!==2 ||
    d.readBigUInt64LE(148)!==round.commitEnd || d.readBigUInt64LE(156)!==round.revealEnd ||
    !Buffer.from(expected).equals(d.subarray(1,4))) throw Error('Round account differs from expected outcome '+round.address);
 const verified={label:'state verified',round:round.address,commits:d[1],reveals:d[2],outcome:d[3],bids:[d.readBigUInt64LE(132),d.readBigUInt64LE(140)]};
 if (expectedBids && !verified.bids.every((bid,i)=>bid===expectedBids[i])) throw Error('Unexpected amount stored in round '+round.address);
 log(verified);return verified;
}
async function until(slot){
 const limit=Date.now()+300000;
 while(await current()<slot){if(Date.now()>=limit)throw Error('Deadline waiting for finalized slot '+slot);await rpcDelay(5000);}
}
async function smoke(id){
 const base=await current(), commitEnd=base+900n,revealEnd=base+1320n;
 const main=await setup('v2-'+id+'-main',commitEnd,revealEnd);
 const cancelled=await setup('v2-'+id+'-cancel',commitEnd,revealEnd);
 log({label:'deadline plan',base,commitEnd,revealEnd,settler:bidders.length===3?'third account':'bidder A'});
 await tx('A commit',main,0,main.commits[0]);
 await tx('B commit',main,1,main.commits[1]);
 await tx('sole commit',cancelled,0,cancelled.commits[0]);
 if(await current()+125n<commitEnd)await tx('A duplicate commit',main,0,main.commits[0],0x4205n);
 if(bidders.length===3)await tx('outsider commit',main,2,main.commits[0],0x4203n);
 if(await current()+125n<commitEnd) await tx('early reveal',main,0,Buffer.concat([prefix(2),le(1n),randomBytes(32)]),0x4204n);
 await until(commitEnd);
 const wrong=Buffer.from(main.bids[0]);wrong[8]^=1;
 await tx('wrong salt',main,0,Buffer.concat([prefix(2),wrong]),0x4206n);
 await tx('A reveal',main,0,Buffer.concat([prefix(2),main.bids[0]]));
 await tx('late commit',cancelled,1,cancelled.commits[1],0x4204n);
 await until(revealEnd);
 await tx('late reveal',main,1,Buffer.concat([prefix(2),main.bids[1]]),0x4204n);
 const settler=bidders.length===3?2:0;
 await tx('settle without B reveal',main,settler,prefix(3));
 await tx('cancel incomplete round',cancelled,settler,prefix(3));
 await tx('reject second settlement',main,settler,prefix(3),0x4204n);
 await state(main,[3,1,1]); await state(cancelled,[1,0,3]);
}
async function twoReveal(id){
 if(bidders.length!==3)throw Error('Provide a distinct activated BIDSEAL_SETTLER_ALIAS');
 const base=await current(), commitEnd=base+850n, revealEnd=commitEnd+850n;
 const cases=[
  {name:'highest-bid',amounts:[37n,59n],outcome:2},
  {name:'equal-bids',amounts:[37n,37n],outcome:1},
 ];
 for(const [i,scenario] of cases.entries()){
  scenario.round=await setup('v2-'+id+'-both-'+i,commitEnd,revealEnd,scenario.amounts);
 }
 log({label:'two-reveal plan',commitEnd,revealEnd,settler:bidders[2].publicKey.toThruFmt(),
      cases:cases.map(({name,amounts,outcome,round})=>({name,amounts,outcome,round:round.address}))});
 for(const {name,round} of cases){
  await tx(name+' A commit',round,0,round.commits[0]);
  await tx(name+' B commit',round,1,round.commits[1]);
 }
 await until(commitEnd);
 for(const {name,amounts,outcome,round} of cases){
  await tx(name+' A reveal',round,0,Buffer.concat([prefix(2),round.bids[0]]));
  await tx(name+' B reveal',round,1,Buffer.concat([prefix(2),round.bids[1]]));
  await tx(name+' finalize',round,2,prefix(3));
  await state(round,[3,3,outcome],amounts);
 }
}
async function compare(id){
 const base=await current(), done=base+2300n, reveal=done+350n;
 // Four pairs total, reversing order to reduce time-of-run effects.
 for(const [j, shared] of [true,false,false,true].entries()){
  const first=await setup('v2-'+id+'-p'+j+'a',done,reveal);
  const second=shared?first:await setup('v2-'+id+'-p'+j+'b',done,reveal);
  const a=await prepare(first,0,first.commits[0]);
  const b=await prepare(second,1,second.commits[1]);
  const begin=performance.now();
  const pair=await Promise.allSettled([send('pair '+j+' A',first,a),send('pair '+j+' B',second,b)]);
  const pairMs=Math.round(performance.now()-begin);
  const rows=pair.map(r=>r.status==='fulfilled'?r.value:{error:String(r.reason)});
  for(const row of rows)if(row.sig && row.slot===undefined){
   const observed=await client.transactions.get(row.sig);
   row.slot=observed.slot;
  }
  log({label:'comparison',arm:shared?'shared':'independent',pair:j,pairMs,rows});
  if(pair.some(r=>r.status==='rejected'))throw Error('Pair outcome uncertain; stopping');
  await state(first,[shared?3:1,0,0]);
  if(!shared)await state(second,[2,0,0]);
  await rpcDelay(1500);
 }
}
try{
  const p=await client.accounts.get(program);
  if(!p.meta?.flags.isProgram)throw Error('Expected BidSeal v2 executable not deployed');
  if(process.argv[2]==='smoke'){
   if(bidders.length!==3)throw Error('Provide a distinct activated BIDSEAL_SETTLER_ALIAS');
   await smoke(randomBytes(4).toString('hex'));
  }
  else if(process.argv[2]==='two-reveal') await twoReveal(randomBytes(4).toString('hex'));
  else if(process.argv[2]==='compare') await compare(randomBytes(4).toString('hex'));
  else throw Error('Use smoke, two-reveal, or compare');
}finally{for(const b of bidders)b.privateKey.fill(0);}
