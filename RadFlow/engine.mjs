export const STAGES=['EHR order','HL7 interface','RIS worklist','Image acquisition','PACS archive','ORU result'];
export const FAULTS={
  MRN_MISMATCH:{label:'Patient identity mismatch',stage:2,severity:'High',team:'Integration / Registration',rule:'identity-map',evidence:'PID-3 does not match the synthetic worklist patient ID.',fix:'Reconcile identity mapping against the source order; never merge patient records automatically.'},
  ORM_STALLED:{label:'HL7 order acknowledgment stalled',stage:1,severity:'High',team:'Integration',rule:'orm-route',evidence:'ORM has no matching application acknowledgment.',fix:'Verify the destination route and message control ID; replay once after checking duplicate protection.'},
  DICOM_TAG:{label:'Missing Study Instance UID',stage:4,severity:'High',team:'Enterprise Imaging',rule:'required-dicom-tags',evidence:'Study Instance UID (0020,000D) is absent from acquisition metadata.',fix:'Check modality export configuration and required tag validation; regenerate only synthetic metadata.'},
  ORU_STALLED:{label:'HL7 result delivery stalled',stage:5,severity:'Medium',team:'Integration / EHR',rule:'oru-route',evidence:'Archived study is present but no ORU acknowledgment returned.',fix:'Inspect result routing and destination availability; replay result using an idempotent control ID.'},
  AE_ROUTE:{label:'PACS destination mismatch',stage:4,severity:'Medium',team:'Infrastructure / PACS',rule:'ae-title',evidence:'Configured called AE title differs from the synthetic PACS target.',fix:'Compare destination AE mapping with the approved configuration and test the association in sandbox.'},
  DUPLICATE:{label:'Duplicate order control ID',stage:2,severity:'Medium',team:'Integration',rule:'deduplication',evidence:'The same ORM control ID was received twice.',fix:'Verify the original order exists and enable duplicate suppression; do not create a second worklist item.'}
};
export const DEFAULT_CONFIG={version:'1.0.0', 'identity-map':'strict','orm-route':'controlled-replay','required-dicom-tags':'enforce','oru-route':'controlled-replay','ae-title':'RADFLOW_PACS','deduplication':'enabled'};
const modalities=['CT','MR','DX','RF','US','XA'];
const procedures=['Pre-op planning CT','Pre-op planning MRI','Post-op radiograph','Intraoperative fluoroscopy','Intraoperative ultrasound','Intraoperative angiography'];
const phases=['Pre-operative','Pre-operative','Post-operative','Intraoperative','Intraoperative','Intraoperative'];
const locations=['OR North','OR South','Neuro suite','Orthopedic suite','Recovery'];
const uid=n=>'2.25.'+(1000000000000+n);
const pad=(n,l=3)=>String(n).padStart(l,'0');
export function createOrders(count=72){
 return Array.from({length:count},(_,i)=>{
 const n=i+1, m=i%6, fault=i%4===0?Object.keys(FAULTS)[Math.floor(i/4)%6]:null;
 return {id:'RF-'+pad(n,4),acc:'SYN-ACC-'+pad(n,5),patient:'SYN-MRN-'+pad(n,5),studyUID:uid(n),modality:modalities[m],procedure:procedures[m],phase:phases[m],location:locations[i%5],minutes:6+(i*13)%110,fault,originalFault:fault,status:fault?'Open':'Complete',owner:fault?FAULTS[fault].team:'—',history:[],approved:false,config:null};
 });
}
export function hl7(order,type='ORM'){
 const isOrder=type==='ORM', failed=order.fault===(isOrder?'ORM_STALLED':'ORU_STALLED'), control=order.id+'-'+type;
 const mrn=order.fault==='MRN_MISMATCH'?'SYN-MRN-99999':order.patient;
 return {message:['MSH|^~\\&|'+(isOrder?'EHR':'RIS')+'|RADFLOW|'+(isOrder?'RIS':'EHR')+'|LAB|20261229090000||'+(isOrder?'ORM^O01':'ORU^R01')+'|'+control+'|T|2.5.1','PID|||'+mrn+'^^^RADFLOW^MR||SYNTHETIC^CASE','ORC|'+(isOrder?'NW':'RE')+'|'+order.acc,'OBR|1|'+order.acc+'||'+order.modality+'^'+order.procedure, ...(!isOrder?['OBX|1|TX|STATUS^Workflow status||SYNTHETIC RESULT AVAILABLE||||||F']:[])].join('\r'),ack:failed?null:'MSH|^~\\&|RADFLOW|LAB|SYSTEM|LAB|20261229090001||ACK|ACK-'+control+'|T|2.5.1\rMSA|AA|'+control};
}
export function parseHL7(raw){
 const seg=raw.split(/\r\n|\r|\n/).filter(Boolean).map(x=>x.split('|'));
 const find=x=>seg.find(y=>y[0]===x)||[];
 return {type:find('MSH')[8]||'',control:find('MSH')[9]||'',mrn:(find('PID')[3]||'').split('^')[0],accession:find('OBR')[2]||'',ack:find('MSA')[1]||null,ackControl:find('MSA')[2]||null};
}
export function dicomMeta(o){
 return {'0008,0050':o.acc,'0008,0060':o.modality,'0010,0020':o.patient,'0020,000D':o.fault==='DICOM_TAG'?'':o.studyUID,'0020,000E':uid(5000+Number(o.id.slice(3))),'0008,0018':uid(9000+Number(o.id.slice(3))),'Called AE':o.fault==='AE_ROUTE'?'LEGACY_PACS':'RADFLOW_PACS'};
}
export function detect(o){
 const order=hl7(o), result=hl7(o,'ORU'), parsed=parseHL7(order.message), d=dicomMeta(o);
 if(!order.ack)return 'ORM_STALLED';
 if(parsed.mrn!==o.patient)return 'MRN_MISMATCH';
 if(o.fault==='DUPLICATE')return 'DUPLICATE';
 if(!d['0020,000D'])return 'DICOM_TAG';
 if(d['Called AE']!=='RADFLOW_PACS')return 'AE_ROUTE';
 if(!result.ack)return 'ORU_STALLED';
 return null;
}
export function evidence(o){const code=detect(o);if(!code)return null;const f=FAULTS[code];return {code,category:f.label,priority:f.severity,team:f.team,observation:f.evidence,configuration:f.rule,recommendation:f.fix,reviewRequired:true,mode:'Evidence-based rules'};}
export function safePayload(code){if(!Object.hasOwn(FAULTS,code))throw Error('Unsupported scenario code');return {scenario:code,observation:FAULTS[code].evidence,allowedRule:FAULTS[code].rule,allowedTeam:FAULTS[code].team};}
export function verifyDraft(d,code){const f=FAULTS[code];return !!(f&&d&&d.scenario===code&&d.configuration===f.rule&&d.team===f.team&&d.reviewRequired===true);}
export function stageState(o,i){const blocked=o.fault?FAULTS[o.fault].stage:99;return i<blocked?'done':i===blocked?'blocked':'waiting';}
export function applyChange(o,reviewed,config=DEFAULT_CONFIG){
 if(!o.fault||o.status==='Complete')throw Error('No active incident');
 if(!reviewed)throw Error('Analyst review required');
 const code=detect(o);if(!code||config[FAULTS[code].rule]!==DEFAULT_CONFIG[FAULTS[code].rule])throw Error('Configuration incompatible; cannot apply');
 const now=new Date().toISOString();return {...o,fault:null,status:'Pending QA',approved:true,config:config.version,history:[...o.history,{at:now,event:'CHANGE_APPLIED',detail:FAULTS[code].rule+' runbook applied in sandbox'}]};
}
export function qaChecks(o,config=DEFAULT_CONFIG){
 const orm=hl7(o),oru=hl7(o,'ORU'),d=dicomMeta(o),p=parseHL7(orm.message);
 return [
 ['Order ID & accession integrity',p.accession===o.acc],['Patient identity agreement',p.mrn===o.patient&&d['0010,0020']===o.patient],['ORM ACK correlation',!!orm.ack&&parseHL7(orm.ack).ackControl===p.control],['Required DICOM study/series/SOP UIDs',!!(d['0020,000D']&&d['0020,000E']&&d['0008,0018'])],['PACS AE destination',d['Called AE']===config['ae-title']],['ORU ACK correlation',!!oru.ack&&parseHL7(oru.ack).ackControl===parseHL7(oru.message).control],['Duplicate protection',o.fault!=='DUPLICATE'&&config.deduplication==='enabled'],['Required-tag validation configuration',config['required-dicom-tags']==='enforce'],['Identity validation configuration',config['identity-map']==='strict'],['Route replay controls',config['orm-route']==='controlled-replay'&&config['oru-route']==='controlled-replay']
 ].map(([name,pass])=>({name,pass}));
}
export function closeIncident(o,config=DEFAULT_CONFIG){if(o.status!=='Pending QA'||!o.approved)throw Error('Apply reviewed change first');if(qaChecks(o,config).some(x=>!x.pass))throw Error('QA failed; do not close');return {...o,status:'Resolved',history:[...o.history,{at:new Date().toISOString(),event:'QA_PASSED',detail:'All 10 checks passed; incident closed'}]};}
export function inject(o,code){if(!Object.hasOwn(FAULTS,code))throw Error('Unknown fault');if(['Open','Pending QA'].includes(o.status))throw Error('Resolve current incident first');return {...o,fault:code,originalFault:code,status:'Open',approved:false,owner:FAULTS[code].team,history:[...o.history,{at:new Date().toISOString(),event:'FAULT_INJECTED',detail:code}]};}
export function sop(o,config=DEFAULT_CONFIG){
 const f=FAULTS[o.originalFault];return ['RADFLOW | SYNTHETIC SOP HANDOFF', 'Order: '+o.id+' | '+o.procedure, 'Status: '+o.status,'Incident: '+(f?.label||'None'),'Evidence: '+(f?.evidence||'No fault detected'),'Owner: '+(f?.team||'Imaging Operations'),'Configuration version: '+config.version,'Reviewed action: '+(o.approved?f?.fix:'Pending analyst review'),'Validation: '+qaChecks(o,config).map(x=>x.name+': '+(x.pass?'PASS':'FAIL')).join('; '),'Escalation: do not modify live patient records or systems; route unresolved findings to senior analyst.','Audit: '+JSON.stringify(o.history)].join('\n');
}
// Synthetic grayscale geometric phantom, DICOM Part 10 Explicit VR Little Endian.
// Secondary Capture SOP class: no clinical pixel data, no diagnosis.
export function phantomPixels(n=128){const arr=new Uint8Array(n*n); for(let y=0;y<n;y++)for(let x=0;x<n;x++){const r=Math.hypot(x-n/2,y-n/2);let v=12;if(r<n*.40)v=74;if(r<n*.37)v=112;if(Math.hypot(x-n*.36,y-n*.47)<n*.105||Math.hypot(x-n*.64,y-n*.47)<n*.105)v=190;if(Math.abs(x-n/2)<3&&Math.abs(y-n/2)<n*.23)v=238; arr[y*n+x]=Math.max(0,Math.min(255,v+((x*17+y*31)%13)-6));}return arr;}
const enc=new TextEncoder();
function join(chunks){const out=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let i=0;for(const c of chunks){out.set(c,i);i+=c.length;}return out;}
function element(g,e,vr,value){let data=typeof value==='string'?enc.encode(value):value;if(data.length%2)data=join([data,Uint8Array.of(vr==='UI'?0:32)]);const long=['OB','OW','UN','UT','SQ'].includes(vr);const h=new Uint8Array(long?12:8),dv=new DataView(h.buffer);dv.setUint16(0,g,true);dv.setUint16(2,e,true);h.set(enc.encode(vr),4);if(long)dv.setUint32(8,data.length,true);else dv.setUint16(6,data.length,true);return join([h,data]);}
const us=v=>Uint8Array.of(v&255,(v>>8)&255);
const ul=v=>Uint8Array.of(v&255,(v>>8)&255,(v>>16)&255,(v>>24)&255);
export function buildDicom(o){const d=dicomMeta(o),sopclass='1.2.840.10008.5.1.4.1.1.7',sop=d['0008,0018'];const meta=join([element(2,1,'OB',Uint8Array.of(0,1)),element(2,2,'UI',sopclass),element(2,3,'UI',sop),element(2,16,'UI','1.2.840.10008.1.2.1'),element(2,18,'UI','2.25.777001')].map(x=>x));return join([new Uint8Array(128),enc.encode('DICM'),element(2,0,'UL',ul(meta.length)),meta,element(8,8,'CS','DERIVED\\SECONDARY'),element(8,22,'UI',sopclass),element(8,24,'UI',sop),element(8,32,'DA','20261229'),element(8,48,'TM','090000'),element(8,80,'SH',o.acc),element(8,96,'CS','OT'),element(8,100,'LO','RADFLOW SYNTHETIC PHANTOM'),element(16,16,'PN','SYNTHETIC^CASE'),element(16,32,'LO',o.patient),element(32,13,'UI',d['0020,000D']),element(32,14,'UI',d['0020,000E']),element(32,17,'IS','1'),element(32,19,'IS','1'),element(40,2,'US',us(1)),element(40,4,'CS','MONOCHROME2'),element(40,16,'US',us(128)),element(40,17,'US',us(128)),element(40,256,'US',us(8)),element(40,257,'US',us(8)),element(40,258,'US',us(7)),element(40,259,'US',us(0)),element(32736,16,'OB',phantomPixels())]);}
