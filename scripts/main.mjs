import {LEVELS, normalize, lose, mend, penalty, naturalD20, kindOf, fullRepair, equipmentAC, applyWeaponPenalty} from './rules.mjs';
const MOD='averis-durability-system', FLAG='durability', EFFECT='acPenalty';
// D&D5e 5.3.3 uses postRollAttack(rolls, {subject: activity}) and transfer-effect suppression on unequipped equipment.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dialog=()=>foundry.applications.api.DialogV2;
const gm=()=>game.user.isGM;
const queues=new Map(), actorQueues=new Map(), seen=new WeakSet();
const state=item=>normalize(item.getFlag(MOD,FLAG),game.settings.get(MOD,'defaultMax'));
const rarity=item=>item.system?.rarity||'';
const fail=e=>{console.error(MOD,e);ui.notifications.error(`Averis Durability: ${e.message??e}`);};
function enqueue(item,fn){const key=item.uuid;const task=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(fn);queues.set(key,task);task.finally(()=>{if(queues.get(key)===task)queues.delete(key);}).catch(()=>{});return task;}
// One module-owned effect on the actor avoids item attunement suppression and double stacking.
function actorOf(item){return item.actor??(item.parent?.documentName==='Actor'?item.parent:null);}
const ownedAC=e=>e.getFlag(MOD,EFFECT)===true;
async function syncActorAC(actor){
  if(!actor?.isOwner||!actor.system?.attributes?.ac)return;
  const key=actor.uuid;
  const task=(actorQueues.get(key)??Promise.resolve()).catch(()=>{}).then(async()=>{
    // Clean up earlier versions' item-owned transfer effects, never external effects.
    for(const item of Array.from(actor.items??[])){
      const old=Array.from(item.effects??[]).filter(ownedAC);
      if(old.length)await item.deleteEmbeddedDocuments('ActiveEffect',old.map(e=>e.id));
    }
    const total=equipmentAC(actor.items,state);
    const effects=Array.from(actor.effects??[]).filter(ownedAC);
    if(!total){if(effects.length)await actor.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));return;}
    const field=actor.system.attributes.ac.calc==='flat'?'system.attributes.ac.flat':'system.attributes.ac.bonus';
    const data={name:'Durability: Armor & Shield AC',img:'icons/svg/shield.svg',transfer:false,disabled:false,changes:[{key:field,mode:CONST.ACTIVE_EFFECT_MODES.ADD,value:String(total),priority:20}],flags:{[MOD]:{[EFFECT]:true}}};
    if(effects[0]){const e=effects[0],change=e.changes?.[0];if(e.disabled||e.transfer||e.changes?.length!==1||change?.key!==field||Number(change?.value)!==total||change?.mode!==CONST.ACTIVE_EFFECT_MODES.ADD)await e.update(data);}
    else await actor.createEmbeddedDocuments('ActiveEffect',[data]);
    if(effects.length>1)await actor.deleteEmbeddedDocuments('ActiveEffect',effects.slice(1).map(e=>e.id));
  });
  actorQueues.set(key,task);try{await task;}finally{if(actorQueues.get(key)===task)actorQueues.delete(key);}
}
async function syncAC(item){
  const actor=actorOf(item);
  if(actor)return syncActorAC(actor);
  const old=Array.from(item.effects??[]).filter(ownedAC);
  if(old.length)await item.deleteEmbeddedDocuments('ActiveEffect',old.map(e=>e.id));
}
async function gmRepair(item){
  if(!gm()||!item?.isOwner||!kindOf(item))return;
  return enqueue(item,async()=>{const old=state(item);if(!old.enabled)return ui.notifications.warn('Enable tracking first.');return persist(item,fullRepair(old),'GM instant full repair');});
}
async function repairAll(actor){
  if(!gm()||!actor?.isOwner)return;
  let count=0;
  for(const item of Array.from(actor.items??[]).filter(kindOf)){
    const s=state(item);if(!s.enabled||(!s.level&&s.current===s.max))continue;
    await gmRepair(item);count++;
  }
  await syncActorAC(actor);ui.notifications.info('GM repaired '+count+' equipment item(s).');
}
async function persist(item,next,reason,{automatic=false}={}){
  if(!kindOf(item)||!item.isOwner||(!gm()&&!automatic))throw Error('GM permission required.');
  const s=normalize(next);await item.setFlag(MOD,FLAG,s);
  try{await syncAC(item);}catch(e){ui.notifications.warn('Durability saved, but AC synchronization failed. Use Resync Effects from the Actor Durability window.');console.error(MOD,e);}
  if(reason){const line=`${item.name}: ${LEVELS[s.level]} (${s.current}/${s.max}) — ${reason}`;ui.notifications.info(line);if(game.settings.get(MOD,'chatLog'))try{await ChatMessage.create({content:`<div class="ads-chat"><strong>Averis Durability</strong><p>${esc(line)}</p><p>${esc(penalty(kindOf(item),s.level))}</p></div>`,speaker:ChatMessage.getSpeaker({actor:item.actor})});}catch(e){console.warn(MOD,e);}}
  return s;
}
async function damage(item,reason='Manual damage',automatic=false){return enqueue(item,async()=>{
  const s=state(item);if(!s.enabled)return ui.notifications.warn('Enable Durability on this item first.');
  if(s.level===4)return ui.notifications.warn('This item is already Broken.');
  const next=lose(s,kindOf(item));await persist(item,next,reason,{automatic});
  if(next.level===3&&next.current===0)ui.notifications.warn(`${item.name}: Battleworn and depleted. GM decides if it breaks.`);
  return next;
});}
const option=(v,label,selected)=>`<option value="${esc(v)}"${selected?' selected':''}>${esc(label)}</option>`;
async function openItem(item){
  if(!kindOf(item)||!item?.isOwner)return;
  const s=state(item),kind=kindOf(item),locked=!gm();
  const summary=`<div class="ads-panel"><p><strong>${esc(item.name)}</strong> · ${esc(kind)} · ${esc(rarity(item)||'No rarity')}</p><p class="ads-stage">${s.enabled?`${LEVELS[s.level]} · ${s.current}/${s.max} Durability`:'Not tracked'}</p><progress value="${s.current}" max="${s.max}"></progress><p>${esc(penalty(kind,s.level))}</p>`;
  if(locked){await dialog().prompt({window:{title:'Averis Durability'},content:summary+'</div>',rejectClose:false,ok:{label:'Close'}});return;}
  const content=summary+`<div class="form-group"><label>Enable tracking</label><input name="enabled" type="checkbox" ${s.enabled?'checked':''}></div><div class="form-group"><label>Maximum Durability</label><input name="max" type="number" min="3" max="100" value="${s.max}"></div><div class="form-group"><label>Current Durability</label><input name="current" type="number" min="0" max="100" value="${s.current}"></div><div class="form-group"><label>Damage Level</label><select name="level">${LEVELS.map((n,i)=>option(i,n,i===s.level)).join('')}</select></div><p class="hint">Save enables or changes tracking. GM Full Repair restores maximum Durability and Intact immediately, without requirements. Repair (Rules) retains the normal campaign procedure.</p></div>`;
  const action=await dialog().wait({window:{title:'Averis Durability System'},content,rejectClose:false,buttons:[
    {action:'save',label:'Save',default:true,callback:(_e,b)=>({action:'save',enabled:b.form.elements.enabled.checked,max:b.form.elements.max.value,current:b.form.elements.current.value,level:b.form.elements.level.value})},
    {action:'damage',label:kind==='weapon'?'Natural 1':'Critical Hit'}, {action:'gm-repair',label:'GM Full Repair'}, {action:'mend',label:'Mending'}, {action:'repair',label:'Repair (Rules)'}, {action:'close',label:'Close'}]});
  if(!action||action==='close')return;
  if(action.action==='save'){await enqueue(item,()=>persist(item,action,'GM configuration'));}
  else if(action==='damage')await damage(item,kind==='weapon'?'Natural 1':'Critical Hit');
  else if(action==='mend'){await enqueue(item,async()=>{const n=mend(state(item),rarity(item));if(!n)return ui.notifications.warn('Mending restores 1 Durability only on a Common, Intact item with missing Durability.');await persist(item,n,'Mending');});}
  else if(action==='gm-repair')await gmRepair(item);
  else if(action==='repair')await repair(item);
}
async function repair(item){
  if(!gm())return;
  const s=state(item);if(!s.enabled)return ui.notifications.warn('Enable tracking first.');
  const content=`<div class="ads-panel"><p>Choose the result of the repair. The GM adjudicates the repair amount and consumes materials/payment outside this module.</p><div class="form-group"><label>Method</label><select name="method"><option value="kit">Matching-rarity Repair Kit</option><option value="smith">Blacksmith / Armorsmith (1 day)</option></select></div><div class="form-group"><label>Kit rarity (if used)</label><select name="rarity">${['common','uncommon','rare','veryRare','legendary','artifact'].map(r=>option(r,r,r===rarity(item))).join('')}</select></div><div class="form-group"><label>Resulting Damage Level</label><select name="level">${LEVELS.slice(0,s.level+1).map((n,i)=>option(i,n,i===s.level)).join('')}</select></div><div class="form-group"><label>Resulting Durability</label><input name="current" type="number" min="0" max="${s.max}" value="${s.max}"></div><div class="form-group"><label>Repair requirements met</label><input name="confirmed" type="checkbox"></div></div>`;
  const v=await dialog().input({window:{title:'Repair equipment'},content,rejectClose:false,ok:{label:'Apply repair',callback:(_e,b)=>({method:b.form.elements.method.value,rarity:b.form.elements.rarity.value,level:Number(b.form.elements.level.value),current:Number(b.form.elements.current.value),confirmed:b.form.elements.confirmed.checked})}});
  if(!v)return;if(!v.confirmed)return ui.notifications.warn('Confirm the kit or completed 1-day repair first.');
  if(v.method==='kit'&&(!rarity(item)||v.rarity!==rarity(item)))return ui.notifications.warn('Repair Kit rarity must match the item.');
  await enqueue(item,async()=>{const old=state(item),next=normalize({...old,current:v.current,level:v.level});if(next.level>old.level||(next.level===old.level&&next.current<old.current))return ui.notifications.warn('Repair cannot worsen equipment.');await persist(item,next,v.method==='kit'?'Matching-rarity Repair Kit':'Completed 1-day smith repair');});
}
async function openActor(actor){
  if(!actor?.isOwner)return;
  const items=Array.from(actor.items??[]).filter(kindOf);
  if(!items.length)return ui.notifications.info('No supported equipment on this actor.');
  const content=`<div class="ads-panel"><p>Choose a weapon, armor or shield to view or manage its durability.</p><div class="ads-list">${items.map(i=>{const s=state(i);return `<p><strong>${esc(i.name)}</strong> — ${s.enabled?`${LEVELS[s.level]} · ${s.current}/${s.max}`:'Not tracked'}</p>`;}).join('')}</div><div class="form-group"><label>Equipment</label><select name="itemId">${items.map(i=>option(i.id,i.name,false)).join('')}</select></div></div>`;
  const buttons=[{action:'open',label:'Open equipment',default:true,callback:(_e,b)=>({action:'open',id:b.form.elements.itemId.value})}];
  if(gm())buttons.push({action:'repair-selected',label:'GM Repair Selected',callback:(_e,b)=>({action:'repair-selected',id:b.form.elements.itemId.value})},{action:'repair-all',label:'GM Repair All'},{action:'resync',label:'Resync Effects'});
  buttons.push({action:'close',label:'Close'});
  const result=await dialog().wait({window:{title:`Durability — ${actor.name}`},content,rejectClose:false,buttons});
  if(result?.action==='open')await openItem(actor.items.get(result.id));
  else if(gm()&&result?.action==='repair-selected'){await gmRepair(actor.items.get(result.id));await openActor(actor);}
  else if(gm()&&result==='repair-all'){await repairAll(actor);await openActor(actor);}
  else if(gm()&&result==='resync'){await syncActorAC(actor);ui.notifications.info('Durability effects synchronized.');await openActor(actor);}
}
// Native sheet header buttons, not attack or activity dialogs.
function headerButton(app,document,kind,fn){
  const root=app.element?.querySelector?app.element:app.element?.[0];if(!root?.querySelector||!document?.isOwner)return;
  const header=root.querySelector('.window-header');if(!header||header.querySelector('.ads-header-button'))return;
  const b=globalThis.document.createElement('button');b.type='button';b.className='header-control icon fa-solid fa-hammer ads-header-button';b.title='Averis Durability';b.setAttribute('aria-label','Averis Durability');
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();Promise.resolve(fn(document)).catch(fail);});
  const close=header.querySelector('[data-action="close"]');if(close?.parentElement===header)header.insertBefore(b,close);else header.append(b);
}
Hooks.once('init',()=>{
  game.settings.register(MOD,'defaultMax',{name:'Default Durability',hint:'Minimum 3. Override per equipment item to reflect quality.',scope:'world',config:true,type:Number,range:{min:3,max:100,step:1},default:3});
  game.settings.register(MOD,'autoWeapon',{name:'Automatic weapon Natural 1',hint:'On the rolling client, tracked weapons lose 1 Durability on an actual selected d20 result of 1. Disable if another automation tracks this.',scope:'world',config:true,type:Boolean,default:false});
  game.settings.register(MOD,'chatLog',{name:'Show changes in chat',scope:'world',config:true,type:Boolean,default:true});
  game.modules.get(MOD).api={openItem,openActor,getState:state,damage:(item)=>gm()?damage(item):Promise.reject(Error('GM only')),repair:gmRepair,repairAll,resync:(actor)=>gm()?syncActorAC(actor):Promise.reject(Error('GM only'))};
});
Hooks.on('renderItemSheetV2',app=>{const item=app.document??app.item;if(item?.documentName==='Item'&&kindOf(item))headerButton(app,item,'item',openItem);});
Hooks.on('renderActorSheetV2',app=>{const actor=app.document??app.actor;if(actor?.documentName==='Actor')headerButton(app,actor,'actor',openActor);});
Hooks.on('renderItemSheet',app=>{const item=app.document??app.item;if(item?.documentName==='Item'&&kindOf(item))headerButton(app,item,'item',openItem);});
Hooks.on('renderActorSheet',app=>{const actor=app.document??app.actor;if(actor?.documentName==='Actor')headerButton(app,actor,'actor',openActor);});
// A single owner handles each document mutation; hooks do not modify unrelated effects.
function shouldSync(userId,actor){return userId===game.user.id&&actor?.isOwner;}
Hooks.on('updateItem',(item,changes,_options,userId)=>{
  const actor=actorOf(item);if(!shouldSync(userId,actor)||!['armor','shield'].includes(kindOf(item)))return;
  if(foundry.utils.getProperty(changes,'system.equipped')!==undefined||Object.hasOwn(changes,'system.equipped')||foundry.utils.getProperty(changes,'system.type.value')!==undefined)syncActorAC(actor).catch(fail);
});
for(const event of ['createItem','deleteItem'])Hooks.on(event,(item,_options,userId)=>{const actor=actorOf(item);if(shouldSync(userId,actor)&&['armor','shield'].includes(kindOf(item)))syncActorAC(actor).catch(fail);});
Hooks.on('updateActor',(actor,changes,_options,userId)=>{if(shouldSync(userId,actor)&&(foundry.utils.getProperty(changes,'system.attributes.ac.calc')!==undefined||Object.hasOwn(changes,'system.attributes.ac.calc')))syncActorAC(actor).catch(fail);});
function actualWeapon(subject){const item=subject?.item;return item?.actor?.items?.get(item.id)??item;}
function weaponRollState(process){const item=actualWeapon(process?.subject);return kindOf(item)==='weapon'?state(item):null;}
for(const [type,hook] of [['attack','Attack'],['damage','Damage']]){
  Hooks.on('dnd5e.preRoll'+hook,process=>{const s=weaponRollState(process);if(s?.enabled&&s.level===4){ui.notifications.warn('Broken weapon: roll blocked.');return false;}});
  Hooks.on('dnd5e.postBuild'+hook+'RollConfig',(process,roll,index)=>{
    const s=weaponRollState(process);if(!s?.enabled||!s.level||s.level===4)return;
    const base=process.rolls?.findIndex(r=>r.base===true)??-1;
    applyWeaponPenalty(roll,s.level,type,type==='attack'||index===(base<0?0:base));
  });
}
// Resync already tracked world actors and old module effects on the active GM's client.
Hooks.once('ready',async()=>{
  if(!gm()||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id))return;
  for(const actor of game.actors??[]){
    if(Array.from(actor.items??[]).some(i=>['armor','shield'].includes(kindOf(i))&&(state(i).enabled||Array.from(i.effects??[]).some(ownedAC)))||Array.from(actor.effects??[]).some(ownedAC)){
      try{await syncActorAC(actor);}catch(e){console.error(MOD,e);}
    }
  }
});
Hooks.on('dnd5e.postRollAttack',(rolls,data)=>{
  const item=data?.subject?.item;if(!item||!Array.isArray(rolls))return;
  const fresh=rolls.filter(r=>r&&typeof r==='object'&&!seen.has(r));fresh.forEach(r=>seen.add(r));
  if(kindOf(item)==='weapon'&&item.isOwner&&state(item).enabled){for(const r of fresh)if(naturalD20(r)===1){if(game.settings.get(MOD,'autoWeapon'))damage(item,'Natural 1',true).catch(fail);else ui.notifications.warn(`${item.name}: Natural 1 — GM can record durability loss.`);}}
  if(fresh.some(r=>r.isCritical===true||naturalD20(r)===20))ui.notifications.info('Critical attack: GM records armor/shield damage only if the attack hit.');
});
Hooks.on('dnd5e.preUseActivity',(activity)=>{const item=activity?.item;if(!item||!kindOf(item))return;const s=state(item);if(s.enabled&&s.level===4){ui.notifications.warn(`${item.name} is Broken and unusable.`);return false;}});
