// 0.6.9: read-only shadow proof. No result from this module is used by the write path.
const shadowId=v=>{const s=id(v);return s&&s!=='0'?s:'';};
function shadowRoute(url,base=location.href){try{const u=new URL(url,base),b=new URL(base);if(u.origin!==b.origin)return null;const m=u.pathname.match(/\/opportunity_center\/(save_interaction|complete_activity|timeline|load|bootstrap|postpone_activity|cancel_activity)\/(\d+)\/?$/);return m&&shadowId(m[2])?{name:m[1],pathId:m[2]}:null;}catch{return null;}}
// Extract only allowlisted numeric identifiers. Never store form bodies, token values or URL strings.
// Only the native read route and the observed functional query are eligible. Never retain URLs or token values.
function rescheduleTimelineRoute(url,opp,base=location.href){try{const u=new URL(url,base),b=new URL(base);if(u.origin!==b.origin||u.pathname!==('/admin/crm_kanban360/opportunity_center/timeline/'+opp))return false;return Object.entries({page:'1',limit:'20',type:'commercial_activity',sort:'newest'}).every(([k,v])=>{const a=u.searchParams.getAll(k);return a.length===1&&a[0]===v;});}catch{return false;}}
// Inert parsing of a bounded response. Only structured result metadata escapes this function.
function rescheduleResponseShape(j){
 const allowed=new Set(['success','data','result','payload','response','timeline','timeline_html','timeline_item','timeline_items','html','items','rows','activities','activity','records','history','content','markup','list','entries','pagination','meta','page','limit','total','count','has_more','next_page','opportunity','opportunity_id','activity_id','id','kind','type','state','status','owner_id','responsible_id','due_date','due_time','due_at','next_activity','next_action','card','message','errors','csrf','body','rendered','rendered_html']);
 const fields=[];let budget=40;const kind=v=>v===null?'null':Array.isArray(v)?'array':typeof v;
 function walk(v,path,depth){if(depth>4||budget<=0||!v||typeof v!=='object')return;if(Array.isArray(v)){fields.push({path,type:'array',count:v.length});budget--;if(v.length)walk(v[0],path+'[]',depth+1);return;}
  const keys=Object.keys(v);fields.push({path,type:'object',unknownFields:keys.filter(k=>!allowed.has(k)).length});budget--;
  for(const k of keys){if(budget<=0)break;if(!allowed.has(k))continue;const a=v[k],p=path+'.'+k;if(a&&typeof a==='object')walk(a,p,depth+1);else{fields.push({path:p,type:kind(a),...(typeof a==='string'?{length:a.length}:{})});budget--;}}
 }
 walk(j,'$',0);return fields;
}
function rescheduleTimelineBody(xhr,opp,key,desired){
 const out={result:'not_ready',readyState:Number.isInteger(xhr?.readyState)?xhr.readyState:null,httpStatus:Number.isInteger(xhr?.status)?xhr.status:null};
 if(out.readyState!==4)return out;if(out.httpStatus!==200){out.result='http_not_success';return out;}
 try{let j=xhr.responseJSON,raw=null,format='json';if(j===undefined||j===null){const text=xhr.responseText;if(typeof text!=='string'||!text.trim())return {...out,result:'body_unavailable'};if(text.length>1000000)return {...out,result:'body_too_large'};if(text.trimStart().startsWith('<')){raw=text;format='html';}else{try{j=JSON.parse(text);}catch{return {...out,result:'unsupported_body'};}}}
 if(raw===null){if(!j||typeof j!=='object'||Array.isArray(j))return {...out,result:'unsupported_json',format};if(j.success===false||j.data?.success===false)return {...out,result:'response_failure',format};if(shadowIdentity([j.opportunity_id,j.opportunity?.id,j.data?.opportunity_id],opp)==='conflict')return {...out,result:'opportunity_conflict',format};const values=[j.timeline_html,j.html,j.data?.timeline_html,j.data?.html,typeof j.data==='string'?j.data:null].filter(v=>typeof v==='string'&&v.trim());const unique=[...new Set(values)];if(unique.length!==1)return {...out,result:unique.length?'ambiguous_html':'html_not_found',format,shape:rescheduleResponseShape(j)};raw=unique[0];}
 if(typeof raw!=='string'||raw.length>1000000)return {...out,result:'body_too_large',format};const t=document.createElement('template');t.innerHTML=raw;const lines=[...t.content.querySelectorAll('li[data-kind="activity"]')];const matches=lines.filter(li=>shadowId(li.getAttribute('data-activity-id'))===key);const summary={...out,format,activityRows:lines.length,matchingRows:matches.length};if(lines.length>250)return {...summary,result:'too_many_rows'};if(matches.length!==1)return {...summary,result:matches.length?'duplicate_id':'target_not_found'};const li=matches[0],rows=shadowProjection(t.content),a=rows?.find(v=>v.key===key);if(!a?.valid||li.hasAttribute('data-id')&&shadowId(li.getAttribute('data-id'))!==key)return {...summary,result:'invalid_target'};if(shadowIdentity(a.opps,opp)!=='match')return {...summary,result:'row_opportunity_unverified'};if(a.state!=='scheduled'||a.owner!==ME_ID||a.due!==desired)return {...summary,result:'state_due_owner_mismatch'};if(rows.filter(v=>['scheduled','overdue'].includes(v.state)).length!==1)return {...summary,result:'multiple_pending_rows'};return {...summary,result:'match'};
 }catch{return {...out,result:'body_read_error'};}
}
function shadowParam(data,key){try{let vals;if(typeof data==='string')vals=new URLSearchParams(data).getAll(key);else if(data&&typeof data.getAll==='function')vals=data.getAll(key);else if(data&&typeof data==='object'&&Object.prototype.hasOwnProperty.call(data,key))vals=Array.isArray(data[key])?data[key]:[data[key]];else vals=[];return {present:vals.length>0,value:vals.length===1?shadowId(vals[0]):'',invalid:vals.length>1||vals.length===1&&!shadowId(vals[0])};}catch{return {present:true,value:'',invalid:true};}}
function shadowIdentity(values,expected){const present=values.filter(v=>v!==undefined&&v!==null&&v!=='');if(!present.length)return 'missing';return present.every(v=>shadowId(v)===expected)?'match':'conflict';}
function shadowProjection(root){const nodes=[...root.querySelectorAll('li[data-kind="activity"]')];if(nodes.length>250)return null;return nodes.map(li=>{const k=shadowId(li.getAttribute('data-activity-id')),checks=[...li.querySelectorAll('input.crm360-occ-complete-activity[data-activity-id][data-opportunity-id]')];const opps=[li.getAttribute('data-opportunity-id'),...checks.map(e=>e.getAttribute('data-opportunity-id'))].filter(v=>v!==null&&v!=='');const title=fold(li.querySelector('.crm360-history-card-title')?.textContent||'');return {key:k,state:li.getAttribute('data-activity-state')||'',due:structuredSlot(li.getAttribute('data-due-date'),li.getAttribute('data-due-time')),owner:shadowId(li.getAttribute('data-owner-id')),opps,valid:!!k&&checks.length<=1&&checks.every(e=>shadowId(e.getAttribute('data-activity-id'))===k),channelTitle:title};});}
function shadowHtmlProjection(html){if(typeof html!=='string'||!html.trim()||html.length>1000000)return null;const t=document.createElement('template');t.innerHTML=html;return shadowProjection(t.content);}
function shadowMarkupStats(html,key){if(typeof html!=='string'||!html.trim()||html.length>1000000)return null;const t=document.createElement('template');t.innerHTML=html;const lines=[...t.content.querySelectorAll('li[data-kind="activity"]')];const nodes=[...t.content.querySelectorAll('[data-activity-id]')];return {activityLines:lines.length,linesWithId:lines.filter(n=>!!shadowId(n.getAttribute('data-activity-id'))).length,matchingLines:lines.filter(n=>shadowId(n.getAttribute('data-activity-id'))===key).length,matchingDescendants:nodes.filter(n=>!n.matches('li[data-kind="activity"]')&&n.closest('li[data-kind="activity"]')&&shadowId(n.getAttribute('data-activity-id'))===key).length,matchingOtherNodes:nodes.filter(n=>!n.closest('li[data-kind="activity"]')&&shadowId(n.getAttribute('data-activity-id'))===key).length};}
function shadowEvaluate(p,rows,x,opp){if(!Array.isArray(rows))return 'no_structured_history';const planned=x.date+' '+x.time;const pick=k=>rows.filter(a=>a.key===k);const fresh=pick(p.newKey);if(fresh.length!==1)return fresh.length?'duplicate_new':'new_not_visible';const a=fresh[0];if(!a.valid||shadowIdentity(a.opps,opp)==='conflict')return 'new_identity_conflict';if(a.state!=='scheduled'||a.due!==planned||a.owner!==ME_ID)return 'new_state_due_owner_mismatch';const titles=QUICK_CHANNELS[x.channel||'note']?.titles||[];if(!titles.includes(a.channelTitle.replace(/^atividade agendada:\s*/,'')))return 'new_channel_title_unverified';if(p.kind==='complete_activity'){const old=pick(p.oldKey);if(old.length!==1)return old.length?'duplicate_old':'old_not_visible';const o=old[0];if(!o.valid||shadowIdentity(o.opps,opp)==='conflict'||o.state!=='completed'||o.owner!==ME_ID||o.due!==x.oldSlot)return 'old_completion_unverified';}return 'match';}
function createShadowProof(r,x,log,now){const phases={save:null,completion:null};let phase=null,errors=0;const keys=()=>({save:'save_interaction',completion:'complete_activity'});const context=d=>{try{return !!d&&drawer()===d&&drawerIdentity(d).length===1&&drawerIdentity(d)[0]===r.id&&ownerOf(d)==='mine'&&isOpenOpportunity(d)&&stageOf(d)===x.stage;}catch{return false;}};
 const invalidate=(p,why)=>{if(!p)return;p.invalid=why;p.candidate=null;};
 function mark(name){try{if(name==='save_click'||name==='completion_click'){phase=name==='save_click'?'save':'completion';const d=drawer();phases[phase]={kind:keys()[phase],origin:d,armedAt:now(),count:0,reason:context(d)?'waiting_for_request':'context_unverified',invalid:context(d)?'':'context_unverified',candidate:null,oldKey:shadowId(x.oldKey),known:new Set((x.preexistingKeys||[]).map(shadowId).filter(Boolean)),newKey:phase==='completion'?shadowId(x.newKey):'',legacyAt:null};}else if(name==='save_proof'&&phases.save)phases.save.legacyAt=now();else if(name==='completion_wait_end'&&phases.completion)phases.completion.legacyAt=now();}catch{errors++;}}
 function sent(rec){try{const p=phases[phase];if(!p||!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(rec.kind.name))return;if(rec.kind.name!==p.kind){invalidate(p,'overlapping_mutation');return;}p.count++;if(p.count!==1){invalidate(p,'multiple_requests');return;}p.rec=rec;if(rec.method!=='POST'||!context(p.origin)){invalidate(p,'method_or_context_unverified');return;}if(rec.opp.invalid||rec.opp.present&&rec.opp.value!==r.id){invalidate(p,'request_opportunity_conflict');return;}if(p.kind==='complete_activity'&&(!p.oldKey||rec.activity.invalid||rec.activity.value!==p.oldKey)){invalidate(p,'completion_target_unverified');return;}p.reason='waiting_for_response';}catch{errors++;}}
 function inspect(p,rows,source){if(!p||p.invalid||p.candidate||!p.responseOK)return;try{if(p.departed||!context(p.origin)){p.reason='original_drawer_not_available';return;}const why=shadowEvaluate(p,rows,x,r.id);p.reason=why;if(source==='response_html')p.htmlResult=why;else p.domResult=why;if(why==='match'){p.candidate={source,at:now(),key:p.newKey,oldKey:p.oldKey};log('shadow:candidate',{},{proofPhase:p.kind,source});}}catch{errors++;}}
 function response(rec,j,status){try{const p=Object.values(phases).find(v=>v?.rec===rec);if(!p||p.invalid||p.responseOK)return;if(status<200||status>=300||j?.success!==true){p.reason='response_not_success';return;}const v=[rec.opp.value,j.opportunity_id,j.opportunity?.id,j.activity?.opportunity_id,j.card?.opportunity_id,j.interaction?.opportunity_id];const identity=shadowIdentity(v,r.id);p.identity=identity;p.markup=shadowMarkupStats(j.timeline_html,p.kind==='save_interaction'?shadowId(j.activity_id):p.newKey);p.itemShape={type:typeof j.timeline_item,hasActivityId:typeof j.timeline_item==='object'&&j.timeline_item!==null&&!!shadowId(j.timeline_item.activity_id)};p.identityEvidence={routeNumberMatches:rec.kind.pathId===r.id,requestActivityMatches:!!p.oldKey&&rec.activity.value===p.oldKey,returnedActivityMatches:!!p.oldKey&&shadowId(j.activity_id)===p.oldKey,cardHasId:!!shadowId(j.card?.id),cardIdMatches:shadowId(j.card?.id)===r.id,explicitFields:v.map((value,i)=>value!==undefined&&value!==null&&value!==''?i:null).filter(i=>i!==null)};if(identity!=='match'){p.reason='response_opportunity_'+identity;return;}const k=shadowId(j.activity_id);if(p.kind==='save_interaction'){if(!k||k===p.oldKey||p.known.has(k)||j.activity?.id!==undefined&&shadowId(j.activity.id)!==k){p.reason='created_id_unverified';return;}p.newKey=k;}else if(!p.newKey||!k||k!==p.oldKey||j.activity?.id!==undefined&&shadowId(j.activity.id)!==k){p.reason='completed_id_unverified';return;}p.responseOK=true;p.responseAt=now();p.reason='waiting_for_structured_history';inspect(p,shadowHtmlProjection(j.timeline_html),'response_html');if(!p.candidate&&context(p.origin))inspect(p,shadowProjection(p.origin),'live_dom');}catch{errors++;}}
 function observe(){try{const p=phases[phase];if(!p||p.candidate||p.invalid||!p.responseOK||p.departed)return;if(!context(p.origin)){p.departed=true;return;}inspect(p,shadowProjection(p.origin),'live_dom');}catch{errors++;}}
 function left(){const p=phases[phase];if(p)p.departed=true;}
 function reconcile(d){try{const p=phases[phase];if(!p||!p.departed||!context(d)||!p.newKey)return;p.reconciliation={at:now(),result:shadowEvaluate(p,shadowProjection(d),x,r.id),source:'reopened_dom',countsAsCandidate:false};}catch{errors++;}}
 function finish(){const out={mode:'observe_only',affectsWrites:false,errors};for(const [name,p] of Object.entries(phases)){if(!p)continue;const legacyConfirmed=!!x.newKey&&p.legacyAt!==null&&(name==='save'||x.status==='done');const agrees=legacyConfirmed&&p.candidate? p.candidate.key===x.newKey&&(name!=='completion'||p.candidate.oldKey===x.oldKey):null;out[name]={requestCount:p.count,requestId:p.rec?.seq,identity:p.identity||'unverified',identityEvidence:p.identityEvidence,markup:p.markup,itemShape:p.itemShape,reconciliation:p.reconciliation,responseOK:!!p.responseOK,responseAtMs:p.responseAt??null,htmlResult:p.htmlResult||'not_tested',domResult:p.domResult||'not_tested',candidate:!!p.candidate&&!p.invalid,reason:p.invalid||p.reason,source:p.candidate?.source||null,readyAtMs:p.candidate?.at??null,legacyAtMs:p.legacyAt,legacyConfirmed,agreement:agrees,phasePotentialMs:agrees===true?Math.max(0,p.legacyAt-p.candidate.at):null};}return out;}
 function failure(rec){const p=Object.values(phases).find(v=>v?.rec===rec);invalidate(p,'transport_failure');}
 function overflow(){invalidate(phases[phase],'request_limit_reached');}
 return {mark,sent,response,observe,left,finish,failure,overflow,reconcile};
}

let currentTrace=null;
function traceSnapshot(r){try{const a=liveCard(r),c=a?.closest('.crm360-card'),d=drawer(),same=d&&drawerIdentity(d).length===1&&drawerIdentity(d)[0]===r.id;return {lockVersion:id(c?.getAttribute('data-lock-version'))||undefined,cardDue:structuredSlot((c?.getAttribute('data-next-due-at')||'').split(' ')[0],(c?.getAttribute('data-next-due-at')||'').split(' ')[1])||undefined,drawerSame:!!same,activityRows:same?all('li[data-kind="activity"]',d).length:undefined};}catch{return {};}}
function startNativeTrace(r,x){const trace={started:performance.now(),events:[],dropped:0,listener:false,net:false,cardObserver:false,phase:'start',stop:()=>{}};const ids=new Map();const alias=v=>{const k=id(v);if(!k||k==='0')return undefined;if(!ids.has(k))ids.set(k,'activity_'+(ids.size+1));return ids.get(k);};
 const slotOf=v=>{const p=String(v??'').replace('T',' ').split(' ');return structuredSlot(p[0],p[1])||undefined;};
 const log=(event,data={},extra={})=>{if(trace.events.length>=200){trace.dropped++;return;}trace.events.push({ms:Math.round(performance.now()-trace.started),phase:trace.phase,event,activity:alias(data.activityId??data.activity_id),due:slotOf(data.dueAt??data.due_at),...extra,...traceSnapshot(r)});};
 const now=()=>Math.round(performance.now()-trace.started);const shadow=createShadowProof(r,x,log,now);
 trace.mark=phase=>{trace.phase=phase;log('script:'+phase);shadow.mark(phase);};
 const stops=[];
 // History: watch the overlay, not a single drawer node, so a drawer recreated by a reopen is still observed. Read-only.
 try{const ho=new MutationObserver(records=>{try{if(!['save_click','save_proof','completion_click','completion_wait_end','reschedule_click','reschedule_verified','end'].includes(trace.phase))return;const d=drawer();if(!d||drawerIdentity(d).length!==1||drawerIdentity(d)[0]!==r.id)return;const sel='li.crm360-occ-timeline-item';const lis=new Set();for(const m of records){const t=m.target.nodeType===1?m.target:m.target.parentElement;if(!d.contains(t))continue;const own=t?.closest(sel);if(own)lis.add(own);for(const n of [...m.addedNodes])if(n.nodeType===1){if(n.matches(sel))lis.add(n);n.querySelectorAll?.(sel).forEach(e=>lis.add(e));}}if(!lis.size)return;const acts=[...lis].filter(li=>li.isConnected&&li.getAttribute('data-kind')==='activity').slice(0,6).map(li=>({activity:alias(li.getAttribute('data-activity-id')),state:li.getAttribute('data-activity-state')||undefined,due:structuredSlot(li.getAttribute('data-due-date'),li.getAttribute('data-due-time'))||undefined,mine:li.getAttribute('data-owner-id')===ME_ID}));log('dom:timeline_changed',{},{items:lis.size,activities:acts});shadow.observe();shadow.reconcile(d);}catch{}});ho.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-activity-state','data-status','data-completed','data-activity-id','data-due-date','data-due-time','data-owner-id']});stops.push(()=>ho.disconnect());trace.historyObserver=true;}catch{}
 // Kanban card attributes updated from server data (lock version, next due, colour). Read-only.
 try{const board=one('#crm360-kanban-board');if(board){const co=new MutationObserver(records=>{try{for(const m of records){const t=m.target;if(m.type!=='attributes'||!t.classList?.contains('crm360-kanban-card')||id(t.getAttribute('data-opportunity-id'))!==r.id)continue;const to=t.getAttribute(m.attributeName);if(to===m.oldValue)continue;const norm=v=>m.attributeName==='data-next-due-at'?slotOf(v):m.attributeName==='data-lock-version'?id(v)||v:v||undefined;log('card:'+m.attributeName.replace('data-',''),{},{from:norm(m.oldValue),to:norm(to)});}}catch{}});co.observe(board,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['data-lock-version','data-next-due-at','data-updated-at','data-color-state']});stops.push(()=>co.disconnect());trace.cardObserver=true;}}catch{}
 try{const jq=window.jQuery;if(typeof jq==='function'){
  const names=['crm360:opportunity:next-step-saved','crm360:opportunity-center:loaded','crm360:opportunity-center:closed','crm360:opportunity-center:activity-postponed','crm360:kanban:card-updated','crm360:kanban:card-color-changed'].map(n=>n+'.sphubs068Trace').join(' ');
  const handler=(e,data)=>{try{const opp=data&&id(data.opportunityId??data.opportunity_id);if(opp&&opp!==r.id)return;if(opp===r.id&&e.type==='crm360:opportunity-center:closed')shadow.left();log(e.type,data||{},{eventOpportunity:shadowIdentity([data?.opportunityId,data?.opportunity_id],r.id),eventSuccess:typeof data?.success==='boolean'?data.success:undefined,naActivity:alias(data?.next_activity?.id),fields:data&&typeof data==='object'?Object.keys(data).slice(0,15):undefined});}catch{}};
  jq(document).on(names,handler);stops.push(()=>jq(document).off(names,handler));trace.listener=true;
  // Correlate transport by the exact jqXHR object, including local completion callbacks.
  const sent=new WeakMap(),requests=[];let active=true,seq=0,handlerErrors=0,unmatchedGlobal=0,overflow=0;
  const finishRequest=(rec,xhr,origin,category)=>{if(!active)return;try{if(origin==='direct'){if(rec.direct)return;rec.direct=true;rec.category=category;}else{if(rec.global)return;rec.global=true;}const dur=Math.max(0,now()-rec.start);if(origin==='direct')rec.directMs=dur;else rec.globalMs=dur;rec.status=Number(xhr.status)||0;
   let j=xhr.responseJSON;if(!j&&['save_interaction','complete_activity'].includes(rec.kind.name)){try{j=JSON.parse(xhr.responseText);}catch{j=null;}}
   if(['save_interaction','complete_activity'].includes(rec.kind.name)){if(origin==='direct'&&category!=='success')shadow.failure(rec);else if(!rec.category||rec.category==='success')shadow.response(rec,j,rec.status);}
   const na=j&&(j.next_activity||j.next_action);const event=origin==='direct'?'net:direct:':'net:done:';
   log(event+rec.kind.name,{},{requestId:rec.seq,status:rec.status,durMs:dur,category:origin==='direct'?category:undefined,success:typeof j?.success==='boolean'?j.success:undefined,responseActivity:alias(j?.activity_id),responseOpportunity:rec.kind.name==='postpone_activity'?shadowIdentity([j?.opportunity_id,j?.opportunity?.id,j?.activity?.opportunity_id,j?.card?.opportunity_id,j?.card?.id],r.id):undefined,completedActivity:rec.kind.name==='complete_activity'?alias(rec.activity.value):undefined,nextActivity:alias(na?.id||na?.activity_id),nextDue:slotOf(na?.due_at||(na?.due_date?na.due_date+' '+(na.due_time||''):'')),cardLock:id(j?.card?.lock_version)||undefined,cardNext:slotOf(j?.card?.next_due_at),fields:j&&typeof j==='object'?Object.keys(j).filter(k=>/^[a-zA-Z_][a-zA-Z_0-9]{0,60}$/.test(k)).slice(0,25):undefined});
  }catch{handlerErrors++;}};
  const onSend=(e,xhr,s)=>{try{const k=shadowRoute(s.url);if(!k)return;if(!['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(k.name)&&k.pathId!==r.id)return;if(requests.length>=200){overflow++;shadow.overflow();return;}const rec={seq:++seq,kind:k,start:now(),phase:trace.phase,method:String(s.type||s.method||'').toUpperCase(),opp:shadowParam(s.data,'opportunity_id'),activity:shadowParam(s.data,'activity_id'),direct:false,global:false,hasDone:typeof xhr.done==='function',hasFail:typeof xhr.fail==='function',callbacksInstalled:false,xhr,timelineQueryOK:k.name==='timeline'&&rescheduleTimelineRoute(s.url,r.id)};sent.set(xhr,rec);requests.push(rec);log('net:send:'+k.name,{},{requestId:rec.seq,method:rec.method==='POST'?'POST':rec.method==='GET'?'GET':'other',requestOpportunity:rec.opp.invalid?'invalid':rec.opp.present?(rec.opp.value===r.id?'match':'other'):'missing',pathMatchesOpportunity:k.pathId===r.id,requestActivity:alias(rec.activity.value)});shadow.sent(rec);
   // Add callbacks only; never abort, retry, change settings or send requests.
   if(typeof xhr.done==='function'&&typeof xhr.fail==='function'){xhr.done(()=>finishRequest(rec,xhr,'direct','success'));xhr.fail((_jq,textStatus)=>finishRequest(rec,xhr,'direct',['abort','timeout','parsererror','error','canceled'].includes(textStatus)?textStatus:'other_failure'));rec.callbacksInstalled=true;}
  }catch{handlerErrors++;}};
  const onDone=(e,xhr,s)=>{try{const rec=sent.get(xhr);if(rec)finishRequest(rec,xhr,'global');else if(shadowRoute(s.url))unmatchedGlobal++;}catch{handlerErrors++;}};
  jq(document).on('ajaxSend.sphubs069Trace',onSend).on('ajaxComplete.sphubs069Trace',onDone);stops.push(()=>{active=false;jq(document).off('ajaxSend.sphubs069Trace',onSend).off('ajaxComplete.sphubs069Trace',onDone);});trace.net=true;
  trace.timelineSettled=()=>{const reads=requests.filter(q=>q.kind.name==='timeline'&&q.phase==='reschedule_click');return reads.length===1&&reads[0].xhr?.readyState===4;};
  trace.readRescheduleTimeline=(key,desired)=>{try{const reads=requests.filter(q=>q.kind.name==='timeline'&&q.phase==='reschedule_click');if(reads.length!==1)return {result:reads.length?'multiple_timeline_requests':'timeline_not_observed',requestCount:reads.length};const q=reads[0],posted=trace.events.filter(e=>e.event==='crm360:opportunity-center:activity-postponed');if(q.method!=='GET'||q.kind.pathId!==r.id||!q.timelineQueryOK||q.opp.invalid||q.opp.present&&q.opp.value!==r.id||posted.length!==1||posted[0].ms>q.start)return {result:'read_context_unverified',requestId:q.seq};if(q.category&&q.category!=='success')return {result:'read_callback_failure',requestId:q.seq};if(!q.timelineResult||['not_ready','body_unavailable'].includes(q.timelineResult.result))q.timelineResult=rescheduleTimelineBody(q.xhr,r.id,key,desired);return {...q.timelineResult,requestId:q.seq};}catch{return {result:'read_observer_error'};}};
  trace.readReschedulePost=(key,desired)=>{try{
   const writes=requests.filter(q=>['save_interaction','complete_activity','postpone_activity','cancel_activity'].includes(q.kind.name));
   if(writes.length!==1)return {result:'write_count_unverified',requestCount:writes.length};
   const q=writes[0];if(q.kind.name!=='postpone_activity'||q.phase!=='reschedule_click'||q.method!=='POST'||q.kind.pathId!==r.id||q.activity.invalid||q.activity.value!==key||q.opp.invalid||q.opp.present&&q.opp.value!==r.id||q.category!=='success'||!q.direct)return {result:'post_context_unverified',requestId:q.seq};
   const j=q.xhr?.responseJSON;if(!j||j.success!==true||shadowId(j.activity_id)!==key||shadowIdentity([j.opportunity_id,j.opportunity?.id,j.activity?.opportunity_id,j.card?.opportunity_id,j.card?.id],r.id)!=='match')return {result:'post_identity_unverified',requestId:q.seq};
   if(typeof j.timeline_html!=='string'||!j.timeline_html.trim())return {result:'post_html_not_found',requestId:q.seq,shape:rescheduleResponseShape(j)};
   // Use only the observed timeline_html field, not unrelated fragments in the POST.
   if(!q.postResult)q.postResult=rescheduleTimelineBody({readyState:q.xhr.readyState,status:q.xhr.status,responseJSON:{success:true,opportunity_id:r.id,timeline_html:j.timeline_html}},r.id,key,desired);
   return {...q.postResult,requestId:q.seq};
  }catch{return {result:'post_observer_error'};}};
  trace.transport=()=>({handlerErrors,unmatchedGlobal,overflow,requests:requests.map(q=>({requestId:q.seq,kind:q.kind.name,phase:q.phase,startMs:q.start,direct:q.direct,global:q.global,directMs:q.directMs,globalMs:q.globalMs,status:q.status,category:q.category||null,pendingAtStop:!q.direct&&!q.global,hasDone:q.hasDone,hasFail:q.hasFail,callbacksInstalled:q.callbacksInstalled,readyStateAtStop:Number.isInteger(q.xhr?.readyState)?q.xhr.readyState:null,httpStatusAtStop:Number.isInteger(q.xhr?.status)?q.xhr.status:null}))});
 }}catch{}
 trace.stop=()=>{for(const s of stops){try{s();}catch{}}};
 trace.finish=()=>({shadow:shadow.finish(),transport:trace.transport?.()||null,listener:trace.listener,net:trace.net,historyObserver:!!trace.historyObserver,cardObserver:trace.cardObserver,events:trace.events,dropped:trace.dropped,activityAliases:[...ids].map(([k,v])=>({alias:v,role:k===x.oldKey&&k===x.newKey?'rescheduled':k===x.oldKey?'old':k===x.newKey?'new':'other'}))});return trace;
}
function traceMark(phase){try{currentTrace?.mark(phase);}catch{}}
async function runOne(r,x,options={}){let trace=null;try{trace=startNativeTrace(r,x);}catch{}currentTrace=trace;try{traceMark('start');return await runOneImpl(r,x,options);}catch(e){
 if(!['done','skipped','pending','uncertain'].includes(x.status)){
  x.phase=x.status;x.status='uncertain';x.error=e.message;
  try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}
 }
 throw e;
}finally{traceMark('end');try{trace?.stop();if(trace)x.nativeTrace=trace.finish();}catch{}currentTrace=null;try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}}}
async function runOneImpl(r,x,options={}){
 if(!future(x.date,x.time)){mark(x,'skipped','Data planejada não é mais futura.');return;}
 if(!liveCard(r)||(await settleLiveState(r,x.state))!==x.state){mark(x,'skipped','Card ausente ou agenda alterada desde a prévia.');return;}
 let d=options.alreadyOpen?checkedLive(r):await openForExec(r);
 if(ownerOf(d)!=='mine'||!isOpenOpportunity(d)){mark(x,'skipped','Responsável ou status mudou.');if(!options.keepOpen)await closeForExec(r);return;}
 if(!noDraft(d))throw Error('Existe rascunho; não vou sobrescrever.');
 if(stageOf(d)!==x.stage){mark(x,'skipped','Etapa mudou desde a leitura.');if(!options.keepOpen)await closeForExec(r);return;}
 await settleLiveState(r,x.state);const slot=currentSlot(d),planned=x.date+' '+x.time;
 const collective=journal?.mode==='collective'||journal?.mode==='quick_followup';
 if(collective){const proof=batchProof(d,r,x);if(!proof.ok||!sameApproval(x.approval,proof.proof)){mark(x,'skipped',proof.ok?'Atividade mudou após aprovação coletiva; confira novamente.':proof.reason);if(!options.keepOpen)await closeForExec(r);return;}}
 if(replacesOld(x)){
  const old=approvedOldRow(d,r,x,slot);const others=activityRows(d,r).filter(a=>a.open);
  if(!slot||future(...slot.split(' '))!==(x.state==='ok')||!old||others.length!==1){mark(x,'skipped','Atividade anterior não identificada de modo único.');if(!options.keepOpen)await closeForExec(r);return;}
  const decision=collective?'approve':await askActivity(r,old,x,slot);
  if(decision==='skip'){mark(x,'skipped','Ignorada por escolha explícita no painel.');if(!options.keepOpen)await closeForExec(r);return;}
  await scanGate();await settleLiveState(r,x.state);d=checkedLive(r);const rechecked=approvedOldRow(d,r,x,slot);
  if(!rechecked||rechecked.key!==old.key||rechecked.text!==old.text||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage||activityRows(d,r).filter(a=>a.open).length!==1||!noDraft(d)||!future(x.date,x.time))throw Error('Atividade mudou durante a aprovação; nenhuma gravação iniciada neste card.');
  x.oldKey=old.key;x.oldSlot=slot;
 }else if(!currentNone(d)||activityRows(d,r).some(a=>a.open)){mark(x,'skipped','Card já possui atividade ou estado não confirmado.');if(!options.keepOpen)await closeForExec(r);return;}
 if(plannedSlotConflict(activityRows(d,r),x,x.oldKey?{key:x.oldKey}:null)){mark(x,'skipped','Já existe outra atividade no horário planejado.');if(!options.keepOpen)await closeForExec(r);return;}
 const c=x.channel||'note';if(!allowedChannel(c))throw Error('Canal não autorizado.');
 mutationContext(d,r,x.stage);
 if(userInteractionForms.has(one('#crm360-occ-interaction-form',d)))throw Error('Formulário editado. Confira o card antes de registrar.');
 if(x.oldKey)requireTask(d,r,x.oldKey);
 if(journal?.mode==='quick_followup'&&activeQuickChannel(d)!==c){const tab=channelTab(d,c);if(!tab||!activeQuickChannel(d)||!noDraft(d)||hasOtherModal())throw Error('Canal ou rascunho não confirmado; nada registrado.');tab.click();await until(()=>{const live=checkedLive(r);return activeQuickChannel(live)===c&&noDraft(live)&&fieldsFor(live,c)?true:null;},'canal '+QUICK_CHANNELS[c].label+' estabilizar',200);d=checkedLive(r);}
 let f=fieldsFor(d,c);if(!f)throw Error('Formulário do canal ou responsável do compromisso não confirmado.');
 const allowedDates=[f.da.value,f.ti.value],sourceForm=f.f;
 if(userInteractionForms.has(sourceForm)||(allowedDates[0]||allowedDates[1])&&allowedDates.join(' ')!==slot)throw Error('Revise a data ou hora já preenchida no CRM.');
 if(!alertVisible(f.da)||!alertVisible(f.ti)){if(!alertVisible(f.tg)||f.tg.disabled)throw Error('Controle Programar próximo passo indisponível.');f.tg.click();}
 await until(()=>{const d=checkedLive(r),f=fieldsFor(d,c);return f&&alertVisible(f.da)&&alertVisible(f.ti)&&!f.da.disabled&&!f.ti.disabled&&!f.da.readOnly&&!f.ti.readOnly?f:null;},'campos do próximo passo');
 await settleLiveState(r,x.state);d=checkedLive(r);f=fieldsFor(d,c);if(!f||!noDraft(d)||hasOtherModal()||!alertVisible(f.da)||!alertVisible(f.ti)||!future(x.date,x.time)||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage)throw Error('Estado mudou antes de preencher.');
 if(x.oldKey&&approvedOldRow(d,r,x,slot)?.key!==x.oldKey)throw Error('Atividade original mudou.');
 if(collective&&!sameApproval(x.approval,batchProof(d,r,x).proof))throw Error('Dados mudaram antes de preparar a nota.');
 if(f.f!==sourceForm||userInteractionForms.has(sourceForm)||quickEditedForms.has(one('#crm360-occ-edit-form',d)))throw Error('O formulário foi alterado durante a preparação.');
 mark(x,'preparing');setField(f.bo,x.note);setField(f.da,x.date);setField(f.ti,x.time);
 await scanGate();await settleLiveState(r,x.state);d=checkedLive(r);f=fieldsFor(d,c);
 if(!f||f.bo.value!==x.note||f.da.value!==x.date||f.ti.value!==x.time||!future(x.date,x.time)||currentSlot(d)!==slot||liveState(r)!==x.state||stageOf(d)!==x.stage||hasOtherModal()||!alertVisible(f.da)||!alertVisible(f.ti)||all('input[type=file]',f.f).some(e=>e.files?.length)||x.oldKey&&approvedOldRow(d,r,x,slot)?.key!==x.oldKey)throw Error('Dados divergiram antes de registrar.');
 if(collective&&!sameApproval(x.approval,batchProof(d,r,x).proof))throw Error('Dados mudaram antes de gravar; não repita sem revisar o rascunho.');
 // Persist the write intent BEFORE clicking. Never retry an uncertain write automatically.
 x.stageId=id(window.crm360CenterState?.bootstrap?.opportunity?.stage_id);
 x.preexistingKeys=activityRows(d,r).map(a=>a.key);const saveStarted=Date.now();mark(x,'save_requested');assertScan();mutationContext(d,r,x.stage,{filled:true});
 if(x.oldKey)requireTask(d,r,x.oldKey);
 if(f.f!==sourceForm||userInteractionForms.has(sourceForm)||!f.save.isConnected||f.ow.value!==ME_ID||f.da.value!==x.date||f.ti.value!==x.time||f.bo.value!==x.note)throw Error('Formulário mudou. Revise os campos.');
 // Pronto para concluir o anterior mesmo que o histórico ainda não mostre o novo (o número dele veio na resposta).
 const oldReady=d=>{
  const open=activityRows(d,r).filter(a=>a.open);
  if(approvedOldRow(d,r,x,x.oldSlot)?.key!==x.oldKey||open.some(a=>a.key!==x.oldKey&&a.key!==x.newKey)||![x.oldSlot,planned].includes(currentSlot(d))||!rescheduleFormClean(rescheduleNative(d,r),d))return false;
  if(!x.approvedOld)return true;
  const task=pendingTasks(d,r).find(t=>t.key===x.oldKey);return !!task&&taskSame(task,x.approvedOld);
 };
 const quick=journal?.mode==='quick_followup',saveWatch=quick?watchReply(r,x,'save_interaction'):null;let reply=null,fast=false;
 try{assertAgendaIntent(x);traceMark('save_click');f.save.click();if(saveWatch)reply=await saveWatch.result();}finally{saveWatch?.stop();}
 if(reply)x.saveReply=reply.reason;
 if(reply?.verdict==='refused'){x.saveProofMs=Date.now()-saveStarted;mark(x,'skipped','o CRM recusou e nada foi gravado. Veja o aviso do CRM; o texto continua no card');return;}
 if(reply?.verdict==='confirmed'){
  x.newKey=reply.key;
  fast=!!await replyApplied(r,d=>stageOf(d)===x.stage&&(x.oldKey?oldReady(d):currentSlot(d)===planned));
  if(!fast)delete x.newKey;
 }
 if(fast){
  x.saveProofMs=Date.now()-saveStarted;x.newProofMode='server_reply';
  traceMark('save_proof');mark(x,'save_observed');mark(x,'new_verified');d=checkedLive(r);
 }else{
  let savedProof;try{savedProof=await waitWriteProof(r,d=>{const found=stageOf(d)===x.stage&&exactNew(d,r,x);if(!found)x.proofDiagnostic=proofSummary(d,r,x);return !!found;},'confirmação do registro no histórico (não clique novamente)',500);}finally{x.saveProofMs=Date.now()-saveStarted;persistJournal();}
  traceMark('save_proof');mark(x,'save_observed');if(journal?.mode==='quick_followup'&&(savedProof?.fresh||(!x.oldKey&&await confirmReturn(r,x).catch(()=>false)))){x.reusedSaveProof=true;}else{if(x.serverConflict)throw Error('Servidor e histórico divergem. Confira o compromisso sem repetir.');d=await refreshOrReopen(r,Date.now()+40000,x);}d=checkedLive(r);
  const created=exactNew(d,r,x);if(stageOf(d)!==x.stage||!created||!taskIdentity(d,r,created.key))throw Error('Novo compromisso não localizado no card reaberto. Confira manualmente; não haverá novo registro.');
  x.newKey=created.key;x.newProofMode=created.proofMode;delete x.proofDiagnostic;mark(x,'new_verified');
 }
 let completionProof=null;
 if(x.oldKey){
  const old=approvedOldRow(d,r,x,x.oldSlot);
  if(!fast&&(!old||old.key!==x.oldKey||![x.oldSlot,planned].includes(currentSlot(d))||activityRows(d,r).filter(a=>a.open).length!==2))throw Error('Atividade antiga ou próxima ação mudou; confira manualmente.');
  // O CRM pode estar redesenhando o histórico neste instante: espera ele assentar em vez de travar o card.
  await scanGate();if(fast&&!await replyApplied(r,oldReady,12000))throw Error('O novo compromisso foi gravado, mas o anterior não apareceu para concluir. Conclua o anterior no card, sem registrar de novo.');
  d=checkedLive(r);const before=approvedOldRow(d,r,x,x.oldSlot);const again=exactNew(d,r,x);
  if(!before||before.key!==x.oldKey||(fast?!oldReady(d):again?.key!==x.newKey||activityRows(d,r).filter(a=>a.open).length!==2)||![x.oldSlot,planned].includes(currentSlot(d))||stageOf(d)!==x.stage||hasOtherModal()||!future(x.date,x.time))throw Error('Estado mudou antes da conclusão.');
  if(x.approvedOld){const tasks=pendingTasks(d,r);const approved=tasks.find(t=>t.key===x.oldKey);if(!approved||!taskSame(approved,x.approvedOld))throw Error('Atividade anterior não corresponde à aprovação. Novo registro preservado; confira manualmente.');}
  const completionStarted=Date.now();mark(x,'completion_requested');assertScan();mutationContext(d,r,x.stage);requireTask(d,r,x.oldKey);
  const doneWatch=quick?watchReply(r,x,'complete_activity'):null;let doneReply=null;
  try{assertAgendaIntent(x);traceMark('completion_click');before.e.click();if(doneWatch)doneReply=await doneWatch.result();}finally{doneWatch?.stop();}
  if(doneReply)x.completionReply=doneReply.reason;
  if(doneReply?.verdict==='refused')throw Error('O novo compromisso foi gravado, mas o CRM recusou concluir o anterior. Conclua o anterior no card, sem registrar de novo.');
  fast=doneReply?.verdict==='confirmed'&&!!await replyApplied(r,d=>stageOf(d)===x.stage&&currentSlot(d)===planned);
  if(fast){x.completionProofMs=Date.now()-completionStarted;traceMark('completion_wait_end');persistJournal();}
  else try{completionProof=await waitWriteProof(r,d=>{return stageOf(d)===x.stage&&currentSlot(d)===planned&&exactNew(d,r,x)?.key===x.newKey&&completedTaskProof(d,r,x.approvedOld||{key:x.oldKey})&&!busyInside(d);},'confirmação da conclusão e próxima ação',600);}finally{x.completionProofMs=Date.now()-completionStarted;traceMark('completion_wait_end');persistJournal();}
 }
 mark(x,'final_verification');
 if(fast){
  mark(x,'done');const localSaved=resultTouch(pid,r.id,options.outcome);replyRecheck(r,x);
  if(!options.keepOpen)await closeForExec(r,true);return localSaved;
 }
 // First follow-up was already verified after a fresh reopen, with no subsequent write.
 // Keep the second reopen for replacements (completion is a separate write).
 if(journal?.mode==='quick_followup'&&x.oldKey&&completionProof?.fresh){d=checkedLive(r);x.reusedCompletionProof=true;}else if(x.oldKey||journal?.mode!=='quick_followup'){d=await refreshOrReopen(r,Date.now()+40000,x);d=checkedLive(r);}else{d=checkedLive(r);x.redundantReopenAvoided=true;}

 const saved=exactNew(d,r,x);if(stageOf(d)!==x.stage||saved?.key!==x.newKey||currentSlot(d)!==planned||activityRows(d,r).filter(a=>a.open).length!==1||activityRows(d,r).some(a=>a.key===x.oldKey&&a.open)||!taskIdentity(d,r,x.newKey)||x.oldKey&&!completedTaskProof(d,r,x.approvedOld||{key:x.oldKey}))throw Error('Verificação final divergente. Revise manualmente.');
 mark(x,'done');const localSaved=resultTouch(pid,r.id,options.outcome);if(!options.keepOpen)await closeForExec(r,true);return localSaved;
}
async function startExecution(){
 if(priorPending())throw Error('Resolva a fila anterior antes de iniciar outra.');
 if(scanning||busy||drawer())throw Error('Feche o card atual e aguarde a operação.');
 if(!preparedCurrent()||!execConsent.checked)throw Error('Conclua a conferência e marque a autorização coletiva.');
 const chosen=prepared.results.filter(x=>x.ok&&x.include);
 if(!validBatchSize(chosen.length,+execLimit.value)||chosen.some(x=>!future(x.date,x.time)||!x.proof))throw Error('Conferência vencida ou seleção inválida. Gere novamente.');
 const items=chosen.map(x=>({id:x.id,state:x.state,stage:x.stage,date:x.date,time:x.time,note:x.note,approval:{...x.proof},status:'pending'}));
 const nextJournal={pipeline:pid,items,stop:'',started:Date.now(),limit:+execLimit.value,mode:'collective'};
 await executeJournal(nextJournal);
}
async function resumeExecution(){if(journal?.restored)throw Error('A autorização anterior expirou. Confira as pendências e faça uma nova prévia.');if(journal?.mode==='quick_followup')throw Error('Confira o acompanhamento no card; não retome automaticamente.');if(!journal||journal.pipeline!==pid||activePipeline()!==pid)throw Error('Leia o mesmo funil da fila salva.');if(journal.items.some(x=>!['pending','done','skipped'].includes(x.status)))throw Error('Existe operação incerta. Confira no CRM e encerre a fila após revisão; não será repetida automaticamente.');if(!execConsent.checked)throw Error('Marque a autorização para retomar.');if(journal.mode!=='collective'&&!confirm('Retomar somente itens ainda pendentes da fila?'))return;await executeJournal();}
async function executeJournal(nextJournal=null){if(scanning||busy||drawer())throw Error('Feche o card e aguarde outras operações.');if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível; piloto não iniciado.');await executionLock(async lock=>{if(!lock)throw Error('Outra aba está executando uma fila.');checkStorage();
 if(scanning||busy||drawer()||activePipeline()!==pid||!execConsent.checked)throw Error('Estado da fila mudou.');
 if(nextJournal){
  if(priorPending()||!preparedCurrent()||nextJournal.pipeline!==pid)throw Error('Prévia mudou. Confira a fila novamente.');
  journal=nextJournal;persistJournal();prepared=null;renderPrepared();
 }
 if(!journal||journal.restored)throw Error('Faça nova conferência.');
 const priorScan=lastScan;let x=null;const executionStarted=Date.now();scanning=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=Date.now();popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:journal.items.length,read:journal.items.filter(i=>['done','skipped'].includes(i.status)).length,manualPauses:0,manualResumes:0};journal.stop='';const controls=all('input,select,textarea',body);const was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});try{persistJournal();for(const item of journal.items){x=item;if(x.status!=='pending')continue;scanContext='Execução · #'+x.id;await scanGate();const r=rows.find(r=>r.id===x.id);if(!r||cardBlocked(pid,x.id,{ignoreAgenda:true})){mark(x,'skipped',!r?'Card não carregado.':'Pendência individual; não gravado.');lastScan.read=journal.items.filter(i=>['done','skipped'].includes(i.status)).length;updateProgress();continue;}await runOne(r,x);lastScan.read=journal.items.filter(i=>['done','skipped'].includes(i.status)).length;updateProgress();}say('Fila finalizada. Confira o relatório de execução.');}catch(e){journal.stop=e.message;if(x&&!['pending','done','skipped'].includes(x.status))x.error=e.message;try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}say('Execução interrompida: '+e.message+' · confira o card antes de prosseguir.');}finally{journal.lastRun={elapsedSeconds:Math.round((Date.now()-executionStarted)/1000),popupTemporaryCloses:popupClosed,verificationReopens:lastScan?.verificationReopens||0,gateCalls:lastScan?.gateCalls||0,gateWaitMs:lastScan?.gateWaitMs||0,openCalls:lastScan?.openCalls||0,openMs:lastScan?.openMs||0,closeCalls:lastScan?.closeCalls||0,closeMs:lastScan?.closeMs||0,manualPauses:lastScan?.manualPauses||0,manualResumes:lastScan?.manualResumes||0};try{persistJournal();}catch(e){fault('agenda','fila','gravar_pendencia','critica',e,{recoverable:true});}lastScan=priorScan;scanning=false;stopScan=false;pauseScan=false;popupAllowed=false;pausedAt=0;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});execConsent.checked=false;renderExecution();if(!drawer()&&activePipeline()===pid){const m=msg.textContent;try{scan();say(m+' · Indicadores relidos do Kanban.');}catch(e){say(m+' · Releia o Kanban manualmente.');}}else render();}});}
planBox.insertBefore(execBox,plList);


// load only the documented native pagination buttons, sequentially.
// No direct requests, no filter changes, no write operations or retries on elapsed time.
const LOAD_SELECTOR='button.crm360-kanban-load-more';
const LOAD_LIMIT=250;
function paginationBoard(){const b=one('#crm360-kanban-board');return alertVisible(b)?b:null;}
function paginationCards(b){return all('.crm360-card.crm360-kanban-card',b).filter(visible);}
function paginationIds(b){return paginationCards(b).map(c=>{const a=one('a.crm360-card-title.crm360-kanban-card-title',c),sig=all('.crm360-card-task-signal',c);const keys=[...new Set([c.getAttribute('data-opportunity-id'),a?.getAttribute('data-crm360-open-opportunity'),...sig.map(x=>x.getAttribute('data-opportunity-id'))].map(id).filter(Boolean))];return keys.length===1?keys[0]:'';});}
function paginationSnapshot(b){const ids=paginationIds(b);if(ids.some(x=>!x)||new Set(ids).size!==ids.length)throw Error('Cards sem ID único durante carregamento. Releia o Kanban.');return new Set(ids);}
function paginationButtons(b){return all(LOAD_SELECTOR,b).filter(alertVisible);}
function loadControl(b,board){const column=b.closest('.crm360-kanban-column'),stage=id(b.getAttribute('data-stage-id'));if(!stage||!column||!board.contains(column)||!b.closest('.crm360-kanban-load-more-wrap')||b.type!=='button')throw Error('Controle de Carregar mais não reconhecido com segurança.');if(paginationButtons(board).filter(e=>id(e.getAttribute('data-stage-id'))===stage).length!==1)throw Error('Mais de um controle para a mesma etapa.');return {column,stage};}
function canClickLoad(b){return alertVisible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest('[inert],[aria-hidden="true"],[aria-busy="true"]')&&getComputedStyle(b).pointerEvents!=='none'&&fold(b.innerText||b.textContent)==='carregar mais';}
async function loadFullBoard(){
 if(scanning||busy||drawer()||hasOtherModal())throw Error('Feche o card ou formulário aberto antes de carregar a carteira.');
 const start=activePipeline(),board=paginationBoard();if(!DEFAULTS[start]||!board)throw Error('Abra o Kanban Comercial ou Renovações.');
 if(!navigator.locks?.request)throw Error('Bloqueio entre abas indisponível; carregamento não iniciado.');
 await executionLock(async lock=>{
  if(!lock)throw Error('Outra aba está executando uma operação.');
  if(scanning||busy||drawer()||hasOtherModal()||activePipeline()!==start||paginationBoard()!==board)throw Error('A página mudou. Tente novamente.');
  scan();const beforeScan=lastScan;let expected=paginationSnapshot(board);const begun=Date.now();lastLoad={pipelineId:start,initial:expected.size,loaded:expected.size,clicks:0,completed:false,remainingButtons:paginationButtons(board).length};
  scanning=true;loadingBoard=true;stopScan=false;pauseScan=false;pausedAt=0;pausedTotal=0;scanStarted=begun;popupAllowed=autoPopup.checked;popupLimit=+popupCap.value;popupClosed=0;lastScan={requested:1,read:0,manualPauses:0,manualResumes:0};scanContext='Carregamento da carteira';
  const controls=all('input,select,textarea',body),was=controls.map(e=>e.disabled);controls.forEach(e=>{e.disabled=true;});loadAllBtn.disabled=true;
  function context(){assertScan();if(paginationBoard()!==board||drawer()||hasOtherModal())throw Error('Kanban ou janela mudou; carregamento interrompido.');const now=paginationSnapshot(board);if([...expected].some(k=>!now.has(k)))throw Error('Cards desapareceram (filtro ou atualização da carteira). Releia o Kanban.');lastLoad.loaded=now.size;lastLoad.remainingButtons=paginationButtons(board).length;return now;}
  const pending=new Map(),stages=new Map();let lastPage=-Infinity;
  const globalBusy=()=>board.matches('[aria-busy="true"]')||all('[aria-busy="true"]',board).some(e=>!e.closest('.crm360-kanban-column')&&alertVisible(e));
  let summary='',endSince=0,lastProgress=performance.now();
  lastLoad.peakParallel=0;
  try{
   while(true){
    const gateStart=performance.now();
    await scanGate();
    lastProgress+=performance.now()-gateStart;
    const now=context(),time=performance.now();
    if(now.size!==expected.size){endSince=0;lastProgress=time;}
    expected=now;
    const buttons=paginationButtons(board),byStage=new Map(),columns=new Set();
    for(const button of buttons){
     const {stage,column}=loadControl(button,board);
     if(columns.has(column)||stages.has(stage)&&stages.get(stage)!==column)throw Error('Fila de paginação ambígua ou substituída.');
     columns.add(column);stages.set(stage,column);byStage.set(stage,{button,column});
    }
    const blocked=globalBusy();
    // O crescimento de uma coluna nunca libera o próximo clique de outra.
    for(const [stage,job] of pending){
     const {column,baseline}=job;if(time-job.began>3000&&!job.slow){job.slow=true;traffic.caution('board');}
     if(!board.contains(column))throw Error('Coluna mudou durante o carregamento. Releia o Kanban.');
     const local=paginationSnapshot(column);
     if([...baseline].some(k=>!local.has(k)))throw Error('A coluna foi substituída ou filtrada.');
     const next=byStage.get(stage);
     if(blocked||busyInside(column)||local.size<=baseline.size||now.size<=job.total||next&&!canClickLoad(next.button)){
      job.stable=0;continue;
     }
     if(job.size!==local.size||!job.stable){job.size=local.size;job.stable=time;continue;}
     if(time-job.stable>=100){pending.delete(stage);lastProgress=time;}
    }
    if(!buttons.length&&!pending.size&&!busyInside(board)){
     if(!endSince)endSince=time;
     if(time-endSince>=600){
      lastLoad.completed=true;summary=`Carregamento concluído: ${now.size} cards no filtro atual. Nenhum botão Carregar mais visível.`;break;
     }
    }else endSince=0;
    if(time-lastProgress>45000){traffic.failure(2,'','board');throw Error('Sem novos cards há 45 s. Confira o Kanban antes de retomar.');}
    if(!blocked)for(const [stage,{button,column}] of byStage){
     traffic.guard('board');
     const slowPage=traffic.slow('board')||traffic.slow('native');
     if(pending.size>=(slowPage?1:2)||time-lastPage<(slowPage?1500:250))break;
     if(pending.has(stage)||!canClickLoad(button)||busyInside(column)||[...pending.values()].some(j=>j.column===column))continue;
     if(lastLoad.clicks>=LOAD_LIMIT)throw Error('Limite de páginas atingido. Clique em Carregar carteira novamente para continuar.');
     assertScan();
     if(pauseScan||alertDialogs().length||globalBusy())break;
     if(!board.contains(button)||loadControl(button,board).column!==column||id(button.dataset.stageId)!==stage)continue;
     const before=context();
     if(!canClickLoad(button))continue;
     expected=before;
     lastPage=time;pending.set(stage,{column,began:time,baseline:paginationSnapshot(column),total:before.size,stable:0});
     button.click();lastLoad.clicks++;lastProgress=performance.now();
     lastLoad.peakParallel=Math.max(lastLoad.peakParallel,pending.size);
    }
    lastLoad.inFlight=pending.size;
    await domSettle(140);
   }
  }catch(e){lastLoad.stopReason=e.message;summary='Carregamento interrompido: '+e.message;}
  finally{lastLoad.elapsedSeconds=Math.round((Date.now()-begun)/1000);lastLoad.popupTemporaryCloses=popupClosed;lastLoad.manualPauses=lastScan.manualPauses;lastLoad.manualResumes=lastScan.manualResumes;lastScan=beforeScan;loadingBoard=false;scanning=false;stopScan=false;pauseScan=false;pausedAt=0;popupAllowed=false;scanContext='';controls.forEach((e,i)=>{e.disabled=was[i];});loadAllBtn.disabled=false;bar.max=1;bar.value=lastLoad.completed?1:0;progress.textContent=`Carteira: ${lastLoad.loaded} cards · ${lastLoad.clicks} páginas · ${lastLoad.completed?'concluído':'interrompido'}`;if(activePipeline()===start&&!drawer()){try{scan();}catch(e){summary+=' · Releia o Kanban: '+e.message;}}if(activePipeline()===start)dayRender();say(summary);}
 });
}

function issueCode(message){
 const m=fold(message);
 if(/http 403/.test(m))return 'access_denied';
 for(const [rx,code] of [
  [/sem resposta do servidor/,'proof_unavailable'],
  [/conferencia esta pausada/,'proof_paused'],
  [/demorou para responder|prazo de confirma|timeout/,'timeout'],
  [/outra aba|outra operacao/,'lock_busy'],[/sessao expirada/,'session_expired'],
  [/falha de rede/,'network'],[/rascunho|edicao pendente/,'draft'],
  [/pendencia de execucao/,'pending_review'],[/responsavel/,'owner_check'],
  [/tag/,'tag_check'],[/diverg/,'mismatch'],[/ocupado|janela|modal/,'busy']
 ])if(rx.test(m))return code;
 return 'precondition_or_ui';
}
// Histórico apenas para diagnóstico. Nunca restaurar uma fila a partir desta chave.
function recentRuns(p){
 try{
  const a=JSON.parse(sessionStorage.getItem('sphubs-diag-runs-v1-'+p)||'[]');
  return Array.isArray(a)?a.filter(l=>l?.pipeline===p&&Array.isArray(l.items)&&l.items.every(validRecord)).slice(-12):[];
 }catch{return [];}
}
function rememberRun(log,source){
 try{
  if(!log?.items?.length||!DEFAULTS[log.pipeline])return;
  const clean=logOnly(log),p=clean.pipeline;
  clean.source=source;
  const a=recentRuns(p).filter(l=>l.source!==source||(l.startedAt||l.started)!==(clean.startedAt||clean.started));
  sessionStorage.setItem('sphubs-diag-runs-v1-'+p,JSON.stringify([...a,clean].slice(-12)));
 }catch{} // Nunca interromper uma gravação por falha do diagnóstico.
}
function exportReport(){
 const p=activePipeline();
 if(!DEFAULTS[p])throw Error('Abra um funil do Kanban.');
 const aliases=new Map();
 function card(k){
  if(!id(k))return undefined;
  if(!aliases.has(k))aliases.set(k,'C'+(aliases.size+1));
  return aliases.get(k);
 }
 function item(i){
  const out={card:card(i.id),...safeFields(i,'status phase issue total completed updatedAt reviewedAt channel state elapsedMs openMs serverConfirmed serverConflict saveProofMs completionProofMs newProofMode reusedSaveProof reusedCompletionProof saveReply completionReply recheck')};
  if(i.steps?.length)out.steps=i.steps.map(t=>{
   const step=safeFields(t,'kind issue elapsedMs writeConfirmed serverConfirmed confirmationMode historyStatusAtConfirmation verificationMs interactionMs verificationReopens liveProofMs modalMs closeMs discardWarning dirtyAfterPost');
   if(t.historyRefresh)step.refresh=safeFields(t.historyRefresh,'result source ms reloaded');
   return step;
  });
  return out;
 }
 const runs=new Map();
 function include(log,source){
  if(log?.pipeline!==p||!log.items?.length)return;
  const l=logOnly(log),key=source+':'+(l.startedAt||l.started);
  const run={source,...safeFields(l,'mode started startedAt finishedAt preflightMs popupTemporaryCloses'),items:l.items.map(item)};
  if(l.lastRun)run.timing=l.lastRun;
  const prior=runs.get(key);
  if(prior?.items.some(i=>i.issue)&&run.items.some(i=>['manual_review','done','skipped'].includes(i.status)||i.reviewedAt)&&!run.items.some(i=>i.issue))run.beforeReview=prior.items.filter(i=>i.issue);
  runs.set(key,run);
 }
 for(const l of recentRuns(p))include(l,l.source==='agenda'?'agenda':'san');
 include(currentSanLog(),'san');include(journal,'agenda');
 const data={format:'sphubs-diagnostico',version:VERSION,pipelineId:p,generatedAt:new Date().toISOString(),
  traffic:traffic.snapshot(),health:{jquery:typeof window.jQuery==='function',webLocks:!!navigator.locks?.request,board:!!one('#crm360-kanban-board'),storageFault:!!storageFault},
  silentMode:{enabled:silentModule.enabled,manualCloseRequests:silentModule.clicks-silentModule.snoozes,manualSnoozeRequests:silentModule.snoozes,...silentModule.metrics}};
 if(pid===p&&rows.length){
  const states={overdue:0,none:0,ok:0,unknown:0};
  for(const r of rows)states[Object.hasOwn(states,r.state)?r.state:'unknown']++;
  data.board={cards:rows.length,states,autoRead:rows.filter(r=>observations.has(reviewKey(r))).length,selected:selection.size,marked:boardPid===p?boardSelection.size:0};
  const scan=safeFields(lastScan,'requested read manualPauses manualResumes popupTemporaryCloses verificationReopens elapsedSeconds');
  if(Object.keys(scan).length)data.lastScan=scan;
 }
 if(lastLoad?.pipelineId===p)data.lastLoad=safeFields(lastLoad,'clicks initial loaded elapsedSeconds completed peakParallel remainingButtons');
 if(runs.size)data.operations=[...runs.values()];
 const attempts=read(sessionStorage,QUICK_ATTEMPT_KEY).entries;
 if(Array.isArray(attempts)){
  const list=attempts.filter(v=>v?.pipeline===p).slice(-20).map(v=>({card:card(v.id),...safeFields(v,'kind at status category')}));
  if(list.length)data.attempts=list;
 }
 const holds=holdEntries().filter(e=>e.pipeline===p);
 if(holds.length)data.pending=holds.map(e=>({source:e.source,where:e.where,blocked:e.blocked,...item(e.item)}));
 const archived=holdArchive().filter(e=>e.pipeline===p&&!e.blocked&&e.reviewedAt).slice(-12);
 if(archived.length)data.reviewed=archived.map(e=>({source:e.source==='san'?'san':'agenda',...safeFields(e,'reviewedAt'),...item(e.item)}));
 const captures=diagRecords.filter(c=>c.pipelineId===p);
 if(sentinel.missing.length)data.sentinel={checked:sentinel.checked,missing:sentinel.missing.map(x=>x.label)};
 // 0.9.1.0: falhas registradas (sem dados do cliente), as 30 mais recentes.
 {const fl=faultList().slice(-30).map(({k,...x})=>x);if(fl.length)data.faults=fl;}
 // 0.9.3.0: histórico comercial só em contagens (sem ids de card).
 data.events=evSummary();
 if(captures.length)data.captures=captures.map(c=>({...safeFields(c,'kind at drawerOpen ownerCategory'),controls:c.controls,menus:c.menus}));
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 const a=el('a',undefined,document.body);a.href=url;a.download='SPHubs_DIAGNOSTICO_v'+VERSION+'_funil_'+p+'.json';
 a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 say('Diagnóstico único do funil baixado. Não inclui nomes, mensagens ou IDs reais.');
}

toggle.onclick=()=>{if(rescheduleActive&&body.hidden)return;body.hidden=!body.hidden;msg.hidden=body.hidden;nav.hidden=body.hidden;toolbar.hidden=body.hidden;syncNav();syncRun();syncMini();toggle.textContent=body.hidden?'Abrir':'Recolher';};search.oninput=render;filter.onchange=render;ownerFilter.onchange=render;scanScope.onchange=render;for(const e of [owner,adv,days,attempts,late,evidence])e.onchange=updateVerdict;

// presentation only; all original controls are moved, not duplicated.
el('style',`.panel{width:min(570px,calc(100vw - 24px));max-height:min(92vh,calc(100dvh - 24px));padding:13px;border-radius:13px}.panel.wide{width:min(800px,calc(100vw - 24px))}.nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:8px;flex-shrink:0}.nav button{padding:8px 3px;font-size:12px;background:#1b2b40;white-space:nowrap}.nav button[aria-selected=true]{background:#375c86;border-color:#92b9e7;color:white;font-weight:bold}.tabView{display:grid;gap:9px;align-content:start}.section{padding:10px}.primary{background:#326c9d;border-color:#679bd0;font-weight:bold}.primary:hover{background:#4080b7}.toolbar{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:7px;flex-shrink:0}.toolbar button{padding:6px}.runControls{margin-top:6px;display:grid;gap:5px;flex-shrink:0}.runControls progress{height:7px;accent-color:#68b997}.runControls .row button{padding:5px}.smallTitle{font-size:13px;font-weight:bold;color:#dceafa}.counter{background:#1f3550;border:1px solid #496788;border-radius:7px;padding:8px;font-weight:bold}.section summary{cursor:pointer;color:#e2edfc}table th:first-child,table td:first-child{width:32px}table th:last-child,table td:last-child{width:76px}table td button{font-size:11px;white-space:normal;width:100%}table input[type=checkbox]{accent-color:#6aa6e4}input[type=checkbox]:disabled{opacity:.42}.section p{overflow-wrap:anywhere}.tabView .section{min-width:0}.muted{line-height:1.4}.wide #unused{display:none}`,sh);
const nav=el('nav',undefined,panel,'nav');nav.setAttribute('aria-label','Áreas do gerenciador');nav.hidden=true;
const toolbar=top;toolbar.className='toolbar';toolbar.hidden=true;panel.insertBefore(toolbar,body);
panel.insertBefore(nav,body);
const runControls=el('div',undefined,panel,'runControls');runControls.hidden=true;panel.insertBefore(runControls,body);
const runButtons=el('div',undefined,runControls,'row');runButtons.append(batchRow.children[1]);runButtons.append(batchRow.children[1]);runControls.append(progress,bar);progress.style.fontSize='11px';runButtons.lastElementChild.textContent='Parar operação';
const IDLE_PROGRESS='Nenhuma varredura em andamento.';
