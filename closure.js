export function initClosure(app){
  const {THREE,$,state:S,api:A}=app;
  const {V,clamp,lerp}=app.utils;
  const pause=app.utils.pause||(()=>new Promise(resolve=>setTimeout(resolve,0)));
  const size=()=>Math.max(1,Number(S.size)||1);
  const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
  const cancelled=()=>Object.assign(Error('Операция отменена.'),{name:'AbortError'});
  const busy=()=>!!A.busy?.();

  const value=(id,fallback=0)=>{
    const raw=$(id)?.value;
    const n=raw===''||raw===undefined?NaN:Number(raw);
    return Number.isFinite(n)?n:fallback;
  };

  const definitions=[
    ['closureSide','Сторона крепления: справа / слева',0,1,1,1,'','fastexParams'],
    ['closureHeight','Положение по высоте',10,90,46,1,'%','fastexParams'],
    ['closureSize','Базовая высота от высоты кромки',10,65,32,1,'%','fastexParams'],
    ['closureWidthRatio','Базовая ширина относительно высоты',50,160,85,5,'%','fastexParams'],
    ['closureScale','Масштаб основания',100,180,159,1,'%','fastexParams'],
    ['closureWide','Расширение основания',100,350,225,5,'%','fastexParams'],
    ['closureRoundness','Скругление основания',15,49,42,1,'%','fastexParams'],
    ['closureOffset','Смещение наружу',-8,12,3.3,.1,'мм','fastexParams'],
    ['closureRotationX','Поворот крепления X',-180,180,-2,.5,'°','fastexParams'],
    ['closureRotationY','Поворот крепления Y',-180,180,1.5,.5,'°','fastexParams'],
    ['closureRotationZ','Поворот крепления Z',-180,180,0,.5,'°','fastexParams'],
    ['closureSkin','Внутренняя стенка под карманом',.5,4,.5,.1,'мм','fastexParams'],
    ['closureFloor','Толщина основания',.6,3,.6,.1,'мм','fastexParams'],
    ['closureDepth','Заглубление дна кармана',.8,6,2.4,.1,'мм','fastexParams'],
    ['closureRimDepth','Высота бортика от дна',.2,8,2.3,.1,'мм','fastexParams'],
    ['closurePocketHeight','Высота кармана: 0 — автоматически',0,140,0,.5,'мм','fastexParams'],
    ['closureWall','Толщина бортика',.8,4,.8,.1,'мм','fastexParams'],
    ['closureHeadWidthScale','Ширина шляпки',10,100,94,1,'%','fastexParams'],
    ['closureHeadHeightScale','Высота шляпки',10,100,65,1,'%','fastexParams'],
    ['closureHeadRoundness','Скругление шляпки',1,49,49,1,'%','fastexParams'],
    ['closureHeadNotchDepth','Глубина выемок шляпки',0,40,15,1,'%','fastexParams'],
    ['closureHead','Толщина шляпки',.6,3,1.8,.1,'мм','fastexParams'],
    ['closureLip','Свес шляпки относительно ножки',.6,4,2,.1,'мм','fastexParams'],
    ['closureNeck','Максимальная ширина ножки от кармана',20,75,75,1,'%','fastexParams'],
    ['closureRelease','Ширина выемок освобождения',15,55,25,1,'%','fastexParams'],
    ['closureRadius','Радиус изгиба крепления',65,500,96,1,'мм','fastexParams'],
    ['closureMargin','Защитное поле застёжки',1,10,3,.5,'мм','fastexParams'],
    ['springSlots','Количество вертикальных прорезей',3,15,5,2,'','fastexParams'],
    ['springSlotWidth','Ширина прорезей',.5,3,1.8,.1,'мм','fastexParams'],
    ['springPitch','Горизонтальный шаг прорезей',1.5,8,4.75,.25,'мм','fastexParams'],
    ['springOpeningHeight','Высота участка прорези',3,80,12,.5,'мм','fastexParams'],
    ['springBridgeHeight','Высота полнотелой перемычки',1,40,6,.5,'мм','fastexParams'],
    ['springPatternOffset','Сдвиг узора вверх / вниз',-100,100,-67.5,.5,'мм','fastexParams'],
    ['springOddBottom','Нечётные: недорез снизу',0,40,0,.5,'мм','fastexParams'],
    ['springOddTop','Нечётные: недорез сверху',0,40,9,.5,'мм','fastexParams'],
    ['springEvenBottom','Чётные: недорез снизу',0,40,6,.5,'мм','fastexParams'],
    ['springEvenTop','Чётные: недорез сверху',0,40,0,.5,'мм','fastexParams'],
    ['springGuard','Защитное поле пружины',1,10,3,.5,'мм','fastexParams']
  ];

  const segmentDefinitions=[
    {id:'holeSegmentBackRight',key:'backRight',label:'Затылок справа',front:-1,right:1},
    {id:'holeSegmentBackLeft',key:'backLeft',label:'Затылок слева',front:-1,right:-1},
    {id:'holeSegmentFrontRight',key:'frontRight',label:'Лоб справа',front:1,right:1},
    {id:'holeSegmentFrontLeft',key:'frontLeft',label:'Лоб слева',front:1,right:-1}
  ];

  const surfaces=[
    {key:'outer',suffix:'Outer',label:'Наружная поверхность'},
    {key:'inner',suffix:'Inner',label:'Внутренняя поверхность'}
  ];
  const surfaceFields=surfaces.flatMap(surface=>segmentDefinitions.map(item=>({
    ...item,legacyId:item.id,id:item.id+surface.suffix,surface:surface.key
  })));
  const segmentIds=new Set([
    ...segmentDefinitions.map(item=>item.id),
    ...surfaceFields.map(item=>item.id)
  ]);
  const segmentNames=Object.fromEntries(segmentDefinitions.map(item=>[item.key,item.label]));
  const previousSegments={};
  const hadSurfaceMatrix=$('holeSegmentsPanel')?.dataset.surfaceMatrix==='1';
  const legacyHoleSide=$('holeSide')?.value||'outer';

  for(const item of surfaceFields){
    const current=$(item.id);
    const legacy=$(item.legacyId);
    const enabled=current
      ?Number(current.value)!==0
      :S.perforationSurfaceSegments?.[item.surface]?.[item.key]??
        (legacy?Number(legacy.value)!==0:S.perforationSegments?.[item.key]??true);
    previousSegments[item.id]=enabled&&(
      hadSurfaceMatrix||legacyHoleSide==='both'||legacyHoleSide===item.surface
    );
  }

  const closurePreset=Object.fromEntries(definitions.map(d=>[d[0],d[4]]));

  Object.assign(closurePreset,{
    holeDiameter:8.25,
    holePitch:22,
    holeWeb:3.75,
    holeMargin:12.75,
    holePhase:0,
    holeQuality:12,
    holeMax:20,
    ...Object.fromEntries(surfaceFields.map(item=>[item.id,1]))
  });

  S.closurePreview?.dispose?.();

  const controller=new AbortController();
  const signal=controller.signal;
  const config=app.config;

  config.preset||={};
  config.defaults||={};
  config.definitions||=[];
  config.numericIds||=[];
  config.fastIds||=[];

  Object.assign(config.preset,closurePreset);

  const previous={};
  const oldIds=new Set(config.fastIds.filter(id=>!segmentIds.has(id)));

  for(const d of config.definitions){
    if(d[7]==='fastexParams')oldIds.add(d[0]);
  }

  for(const [id] of definitions){
    if($(id))previous[id]=value(id,NaN);
  }

  for(let i=config.definitions.length-1;i>=0;i--){
    if(oldIds.has(config.definitions[i][0])||segmentIds.has(config.definitions[i][0])){
      config.definitions.splice(i,1);
    }
  }

  for(const name of ['numericIds','fastIds']){
    const list=config[name];
    for(let i=list.length-1;i>=0;i--){
      if(oldIds.has(list[i])||segmentIds.has(list[i]))list.splice(i,1);
    }
  }

  for(const id of oldIds)delete config.defaults[id];
  for(const item of segmentDefinitions){
    delete config.defaults[item.id];
    delete config.preset[item.id];
  }

  const P={
    group:null,
    handle:null,
    token:0,
    timer:null,
    running:false,
    attempted:false,
    disposed:false,
    dispose:null
  };

  S.closurePreview=P;

  const container=$('fastexParams');
  if(!container)throw Error('Не найден контейнер fastexParams.');
  container.replaceChildren();

  const toolbar=document.createElement('div');
  toolbar.innerHTML=`
    <label class="toggle">
      <input id="closurePreviewThrough" type="checkbox">
      Показывать сквозь оболочку
    </label>
    <label class="toggle">
      <input id="closurePreviewPocket" type="checkbox">
      Показывать материал кармана
    </label>
  `;
  container.append(toolbar);

  function createSection(title){
    const section=document.createElement('details');
    section.className='section';
    section.open=true;
    section.style.marginTop='12px';

    const summary=document.createElement('summary');
    summary.textContent=title;

    const content=document.createElement('div');
    content.className='content';

    section.append(summary,content);
    container.append(section);
    return content;
  }

  const claspContainer=createSection('Застёжка');
  const springContainer=createSection('Пружина');

  for(const d of definitions){
    const [id,label,min,max,fallback,step,unit]=d;
    const initial=Number.isFinite(previous[id])
      ?Number(clamp(min+Math.round((previous[id]-min)/step)*step,min,max).toFixed(6))
      :fallback;

    config.definitions.push(d);
    config.numericIds.push(id);
    config.fastIds.push(id);
    config.defaults[id]=fallback;

    const element=document.createElement('div');
    element.className='param';
    element.innerHTML=`
      <div class="param-head">
        <label for="${id}Number">${label}</label>
        <span class="value">
          <input id="${id}Number" type="number"
            min="${min}" max="${max}" step="${step}"
            value="${initial}" aria-label="${label}">
          <span>${unit}</span>
        </span>
      </div>
      <input id="${id}" type="range"
        min="${min}" max="${max}" step="${step}"
        value="${initial}" aria-label="${label}">
    `;
    (id.startsWith('spring')?springContainer:claspContainer).append(element);
  }

  function installButton(host,id,text){
    const button=document.createElement('button');
    button.id=id;
    button.type='button';
    button.textContent=text;
    host.append(button);
  }

  installButton(claspContainer,'closureInstallClasp','Врезать застёжку');
  installButton(springContainer,'closureInstallSpring','Врезать пружину');

  const footer=document.createElement('div');
  footer.innerHTML=`
    <progress id="closurePreviewProgress" max="100" value="0" hidden></progress>
    <p id="closurePreviewInfo" class="note"></p>
  `;
  container.append(footer);

  $('holeSegmentsPanel')?.remove();

  const legacySideField=$('holeSide');
  const legacySideStyles=new Map();

  if(legacySideField){
    const wrapper=legacySideField.closest('.param');
    const nodes=wrapper&&wrapper.querySelectorAll('input,select,textarea,button').length===1
      ?[wrapper]
      :[legacySideField,...(legacySideField.labels||[])];

    for(const node of new Set(nodes)){
      legacySideStyles.set(node,[
        node.style.getPropertyValue('display'),
        node.style.getPropertyPriority('display')
      ]);
      node.style.setProperty('display','none','important');
    }
  }

  const segmentPanel=document.createElement('fieldset');
  segmentPanel.id='holeSegmentsPanel';
  segmentPanel.dataset.surfaceMatrix='1';
  segmentPanel.style.minWidth='0';
  segmentPanel.innerHTML=`
    <legend>Где сделать отверстия</legend>
    <table style="width:100%;text-align:center">
      <thead>
        <tr><th scope="col">Зона</th><th scope="col">Снаружи</th><th scope="col">Внутри</th></tr>
      </thead>
    </table>
    <p class="note">Правая и левая стороны — со стороны человека в шлеме.</p>
  `;
  ($('perforationParams')||container).append(segmentPanel);

  const zoneRows=segmentPanel.querySelector('table').createTBody();

  function zoneRow(label){
    const row=zoneRows.insertRow();
    const heading=document.createElement('th');
    heading.scope='row';
    heading.style.textAlign='left';
    heading.textContent=label;
    row.append(heading);
    return row;
  }

  for(const key of ['frontLeft','frontRight','backLeft','backRight']){
    const row=zoneRow(segmentNames[key]);

    for(const surface of surfaces){
      const item=surfaceFields.find(entry=>entry.surface===surface.key&&entry.key===key);
      const initial=previousSegments[item.id]?1:0;
      const label=surface.label+': '+item.label;

      config.definitions.push([item.id,label,0,1,1,1,'','perforationParams']);
      config.numericIds.push(item.id);
      config.defaults[item.id]=1;

      row.insertCell().innerHTML=`
        <input id="${item.id}Toggle" type="checkbox" aria-label="${label}"${initial?' checked':''}>
        <input id="${item.id}" type="hidden" value="${initial}">
        <input id="${item.id}Number" type="hidden" value="${initial}">
      `;
    }
  }

  for(const [action,label] of [['All','Все зоны'],['None','Ни одной']]){
    const row=zoneRow(label);

    for(const surface of surfaces){
      const id='holeSegments'+action+surface.suffix;
      const cell=row.insertCell();
      installButton(cell,id,action==='All'?'Выбрать':'Снять');
      cell.firstElementChild.setAttribute('aria-label',label+': '+surface.label);
    }
  }

  for(const d of config.definitions){
    const id=d[0];
    if(d[7]!=='perforationParams'||!(id in closurePreset))continue;

    d[4]=closurePreset[id];

    if(id==='holeDiameter')d[3]=120;
    if(id==='holePitch')d[3]=Math.max(180,Number(d[3])||0);

    if(id==='holeMax'){
      d[1]='Лимит отверстий (0 — до 1000)';
      d[2]=0;
      d[3]=1000;
      d[5]=1;
    }

    config.defaults[id]=d[4];

    for(const suffix of ['','Number']){
      const field=$(id+suffix);
      if(!field)continue;
      field.min=String(d[2]);
      field.max=String(d[3]);
      field.step=String(d[5]);
      const n=field.value===''?d[4]:Number(field.value);
      field.defaultValue=String(d[4]);
      field.value=String(Number.isFinite(n)?clamp(n,d[2],d[3]):d[4]);
    }

    const label=document.querySelector(`label[for="${id}Number"]`);
    if(label)label.textContent=d[1];
  }

  function selectedSurfaceSegments(side='both'){
    const selection={inner:{},outer:{}};

    for(const item of surfaceFields){
      selection[item.surface][item.key]=
        (side==='both'||side===item.surface)&&value(item.id,1)!==0;
    }

    return selection;
  }

  function surfaceSide(selection){
    const inner=Object.values(selection.inner).some(Boolean);
    const outer=Object.values(selection.outer).some(Boolean);
    return inner===outer?'both':inner?'inner':'outer';
  }

  function selectedSegments(side='both'){
    const masks=selectedSurfaceSegments(side);

    return Object.fromEntries(segmentDefinitions.map(item=>[
      item.key,masks.inner[item.key]||masks.outer[item.key]
    ]));
  }

  function surfaceReport(selection,counts={}){
    if(!selection)return '';

    return surfaces.map(surface=>{
      const names=segmentDefinitions.filter(item=>selection[surface.key]?.[item.key])
        .map(item=>item.label.toLowerCase()).join(', ');

      return surface.label+': '+(names||'выключена')+
        (counts[surface.key]===undefined?'':' — '+counts[surface.key])+'.';
    }).join('\n');
  }

  function syncSegmentControls(){
    const selection=selectedSurfaceSegments();

    S.perforationSurfaceSegments=selection;
    S.perforationSegments=selectedSegments();

    if(legacySideField){
      const side=surfaceSide(selection);
      if(!legacySideField.options||
        Array.from(legacySideField.options).some(option=>option.value===side)){
        legacySideField.value=side;
      }
    }

    for(const item of surfaceFields){
      const active=selection[item.surface][item.key];
      const toggle=$(item.id+'Toggle');
      const number=$(item.id+'Number');

      if(toggle)toggle.checked=active;
      if(number)number.value=active?'1':'0';
    }
  }

  function segmentFrame(){
    const f=constructionFrame();
    const front=f.U.clone();
    front.z=0;

    const right=f.T.clone();
    right.z=0;

    if(front.lengthSq()<1e-12||right.lengthSq()<1e-12){
      throw Error('Не удалось определить направления сегментов перфорации.');
    }

    front.normalize().negate();
    right.addScaledVector(front,-right.dot(front));

    if(right.lengthSq()<1e-12){
      throw Error('Некорректные оси сегментов перфорации.');
    }

    right.normalize();

    const center=f.center.clone();
    const frontBoundary=Number(f.cut.frontCavityBoundary);
    const backBoundary=Number(f.cut.backCavityBoundary);

    if(Number.isFinite(frontBoundary)&&Number.isFinite(backBoundary)){
      const middle=(frontBoundary+backBoundary)/2;
      const normal=f.U.clone().normalize();
      const horizontalLength=Math.hypot(normal.x,normal.y);

      if(horizontalLength>1e-10){
        const shift=(middle-normal.dot(center))/horizontalLength;
        center.addScaledVector(V(normal.x,normal.y,0).normalize(),shift);
      }
    }

    return {center,front,right};
  }

  function segmentForPoint(point,frame){
    const relative=point.clone().sub(frame.center);
    const front=frame.front.dot(relative)>=0;
    const right=frame.right.dot(relative)>=0;
    return front
      ?right?'frontRight':'frontLeft'
      :right?'backRight':'backLeft';
  }

  function cutterWithinSelectedSegments(start,end,radius,frame,selection){
    if(segmentDefinitions.every(item=>selection[item.key]))return true;

    const a=start.clone().sub(frame.center);
    const b=end.clone().sub(frame.center);
    const axis=end.clone().sub(start);
    const length=axis.length();

    if(!(length>0))return false;
    axis.multiplyScalar(1/length);

    const frontRadius=radius*Math.sqrt(Math.max(0,1-frame.front.dot(axis)**2));
    const rightRadius=radius*Math.sqrt(Math.max(0,1-frame.right.dot(axis)**2));
    const af=frame.front.dot(a);
    const bf=frame.front.dot(b);
    const ar=frame.right.dot(a);
    const br=frame.right.dot(b);
    const epsilon=Math.max(1e-7,size()*1e-8);

    for(const item of segmentDefinitions){
      if(selection[item.key])continue;

      const frontMaximum=Math.max(item.front*af,item.front*bf)+frontRadius;
      const rightMaximum=Math.max(item.right*ar,item.right*br)+rightRadius;

      if(frontMaximum>-epsilon&&rightMaximum>-epsilon)return false;
    }

    return true;
  }

  function info(text,error=false){
    const field=$('closurePreviewInfo');
    if(!field)return;
    field.textContent=text;
    field.style.color=error?'#ffaaaa':'var(--muted)';
  }

  function progressUI(prefix,message){
    const bar=$(prefix+'Progress');
    const text=$(prefix+'Info');

    if(bar){
      bar.hidden=false;
      bar.value=message.value;
    }

    if(text)text.textContent=message.text;
  }

  function installed(){
    return {
      clasp:!!S.fastexData?.installed?.clasp,
      spring:!!S.fastexData?.installed?.spring
    };
  }

  function configuration(){
    if(!S.solidData)throw Error('Сначала постройте объём.');

    const p={
      side:value('closureSide',1)===1?1:-1,
      height:value('closureHeight',46)/100,
      size:value('closureSize',32)/100,
      widthRatio:value('closureWidthRatio',85)/100,
      scale:value('closureScale',159)/100,
      wide:value('closureWide',225)/100,
      roundness:value('closureRoundness',42)/100,
      offset:value('closureOffset',3.3),
      rotationX:value('closureRotationX',-2),
      rotationY:value('closureRotationY',1.5),
      rotationZ:value('closureRotationZ',0),
      skin:value('closureSkin',.5),
      floor:value('closureFloor',.6),
      depth:value('closureDepth',2.4),
      rimDepth:value('closureRimDepth',2.3),
      pocketHeightOverride:value('closurePocketHeight',0),
      wall:value('closureWall',.8),
      lip:value('closureLip',2),
      head:value('closureHead',1.8),
      headWidthScale:value('closureHeadWidthScale',94)/100,
      headHeightScale:value('closureHeadHeightScale',65)/100,
      headRoundness:value('closureHeadRoundness',49)/100,
      headNotchDepth:value('closureHeadNotchDepth',15)/100,
      neck:value('closureNeck',75)/100,
      release:value('closureRelease',25)/100,
      radius:value('closureRadius',96),
      margin:value('closureMargin',3),
      springSlots:Math.round(value('springSlots',5)),
      springWidth:value('springSlotWidth',1.8),
      springPitch:value('springPitch',4.75),
      springOpeningHeight:value('springOpeningHeight',12),
      springBridgeHeight:value('springBridgeHeight',6),
      springPatternOffset:value('springPatternOffset',-67.5),
      springOddBottom:value('springOddBottom',0),
      springOddTop:value('springOddTop',9),
      springEvenBottom:value('springEvenBottom',6),
      springEvenTop:value('springEvenTop',0),
      springGuard:value('springGuard',3)
    };

    if(!Object.values(p).every(Number.isFinite)){
      throw Error('Некорректные параметры застёжки или пружины.');
    }

    return p;
  }

  function ensureBase(){
    A.requireCurrentCalibration?.();
    if(S.arcsDirty||S.timer)throw Error('Сначала обновите дуги.');
    A.ensureClosureBase?.();
    if(!S.splitData?.whole)throw Error('Сначала постройте объём.');
    return S.splitData;
  }

  function constructionFrame(){
    const data=ensureBase();
    if(A.constructionFrame)return A.constructionFrame(data);

    const cut=data.cut;
    let center=(
      S.hullData?.center||
      S.solidData?.sourceMeshData?.hullCenter||
      S.meshData?.hullCenter
    )?.clone();

    if(!finitePoint(center)){
      center=V();
      for(const point of data.source.points)center.add(point);
      center.multiplyScalar(1/data.source.points.length);
    }

    const U=cut.normal.clone().normalize();
    const T=V(U.y,-U.x,0).normalize();
    if(T.x<0)T.negate();

    return {
      cut,center,U,T,
      matrix:new THREE.Matrix4().makeBasis(U,T,V(0,0,1)).setPosition(center),
      coordinate:cut.coordinate-U.dot(center)
    };
  }

  let boundaryCache=null;

  function boundaryReference(){
    const raw=S.meshData;
    const repaired=S.solidData?.sourceMeshData;

    if(boundaryCache?.raw===raw&&boundaryCache?.repaired===repaired){
      return boundaryCache;
    }

    const mesh=raw?.s?.columns?raw:repaired;
    const lowerActive=!!(raw?.lowerActive||repaired?.lowerActive);

    if(!lowerActive){
      boundaryCache={raw,repaired,lowerActive:false,samples:[]};
      return boundaryCache;
    }

    const columns=Math.round(Number(mesh?.s?.columns)||0);
    const center=(mesh?.hullCenter||S.hullData?.center||S.meshData?.hullCenter)?.clone();

    if(columns<3||!finitePoint(center)||!mesh?.points||mesh.points.length<columns){
      throw Error('Не удалось определить границу верхнего и шейного элементов. Обновите поверхность.');
    }

    const samples=[];

    for(let i=0;i<columns;i++){
      const point=mesh.points[i];
      if(!finitePoint(point))continue;
      const angle=(Math.atan2(point.y-center.y,point.x-center.x)+Math.PI*2)%(Math.PI*2);
      samples.push({angle,z:point.z});
    }

    samples.sort((a,b)=>a.angle-b.angle);
    const clean=[];

    for(const item of samples){
      if(clean.length&&Math.abs(clean.at(-1).angle-item.angle)<1e-10){
        clean.at(-1).z=(clean.at(-1).z+item.z)*.5;
      }else{
        clean.push({...item});
      }
    }

    if(clean.length<3)throw Error('Некорректный контур верхнего элемента.');

    boundaryCache={raw,repaired,lowerActive:true,center,samples:clean};
    return boundaryCache;
  }

  function boundaryHeight(point){
    const reference=boundaryReference();
    if(!reference.lowerActive)return -Infinity;

    const {center,samples}=reference;
    const tau=Math.PI*2;
    let angle=(Math.atan2(point.y-center.y,point.x-center.x)+tau)%tau;
    let low=0;
    let high=samples.length;

    while(low<high){
      const middle=(low+high)>>1;
      if(samples[middle].angle<=angle)low=middle+1;
      else high=middle;
    }

    const b=samples[low%samples.length];
    const a=samples[(low-1+samples.length)%samples.length];
    let aa=a.angle;
    let bb=b.angle;

    if(bb<=aa)bb+=tau;
    if(angle<aa)angle+=tau;

    return lerp(a.z,b.z,clamp((angle-aa)/(bb-aa),0,1));
  }

  function regionForPoint(point){
    return point.z<boundaryHeight(point)-size()*1e-8?'lower':'upper';
  }

  function splitSurfaceRegion(source,upper){
    if(!boundaryReference().lowerActive)return upper?source:null;

    const epsilon=Math.max(1e-8,size()*1e-9);
    const values=source.points.map(point=>{
      const d=point.z-boundaryHeight(point);
      return Math.abs(d)<=epsilon?0:(upper?d:-d);
    });

    const points=[];
    const offsets=[];
    const indices=[];
    const originals=new Map();
    const crossings=new Map();

    function original(i){
      if(originals.has(i))return originals.get(i);
      const j=points.length;
      points.push(source.points[i].clone());
      offsets.push(source.offsets[i].clone());
      originals.set(i,j);
      return j;
    }

    function intersection(a,b){
      if(values[a]===0)return original(a);
      if(values[b]===0)return original(b);

      const key=a<b?`${a}:${b}`:`${b}:${a}`;
      if(crossings.has(key))return crossings.get(key);

      const t=clamp(values[a]/(values[a]-values[b]),0,1);
      const j=points.length;
      points.push(source.points[a].clone().lerp(source.points[b],t));
      offsets.push(source.offsets[a].clone().lerp(source.offsets[b],t));
      crossings.set(key,j);
      return j;
    }

    for(let k=0;k<source.indices.length;k+=3){
      const triangle=source.indices.slice(k,k+3);
      const polygon=[];

      for(let i=0;i<3;i++){
        const a=triangle[i];
        const b=triangle[(i+1)%3];
        const insideA=values[a]>=0;
        const insideB=values[b]>=0;
        if(insideA)polygon.push(original(a));
        if(insideA!==insideB)polygon.push(intersection(a,b));
      }

      const clean=polygon.filter((v,i)=>i===0||v!==polygon[i-1]);
      if(clean.length>1&&clean[0]===clean.at(-1))clean.pop();

      for(let i=1;i+1<clean.length;i++){
        const a=clean[0];
        const b=clean[i];
        const c=clean[i+1];
        if(a===b||b===c||a===c)continue;

        const area=V().subVectors(points[b],points[a])
          .cross(V().subVectors(points[c],points[a])).lengthSq();

        if(area>1e-28)indices.push(a,b,c);
      }
    }

    if(!indices.length)return null;

    const compact=A.compactPatch(points,offsets,indices);
    compact.topology=A.topology(compact.points,compact.indices);

    if(!compact.topology.valid){
      throw Error('Не удалось выделить поверхность элемента шлема.');
    }

    return compact;
  }

  function sideSegments(source,f,boundary,side){
    return A.planeSegments(source,f.U,boundary).filter(segment=>{
      const midpoint=segment[0].point.clone().add(segment[1].point)
        .multiplyScalar(.5).sub(f.center);
      return side*f.T.dot(midpoint)>size()*1e-8;
    });
  }

  function sectionRange(segments,withOffsets=false){
    if(!segments.length)return null;
    let low=Infinity;
    let high=-Infinity;

    for(const segment of segments){
      for(const hit of segment){
        low=Math.min(low,hit.point.z);
        high=Math.max(high,hit.point.z);
        if(withOffsets){
          low=Math.min(low,hit.point.z+hit.offset.z);
          high=Math.max(high,hit.point.z+hit.offset.z);
        }
      }
    }

    return Number.isFinite(low+high)?{low,high}:null;
  }

  function heightHit(segments,z,f,side){
    const hits=[];

    for(const [a,b] of segments){
      const dz=b.point.z-a.point.z;
      if(Math.abs(dz)<size()*1e-11)continue;
      const t=(z-a.point.z)/dz;
      if(t<0||t>1)continue;
      hits.push({
        point:a.point.clone().lerp(b.point,t),
        offset:a.offset.clone().lerp(b.offset,t)
      });
    }

    if(!hits.length){
      const candidates=segments.flat().sort((a,b)=>
        Math.abs(a.point.z-z)-Math.abs(b.point.z-z)
      );
      if(!candidates.length)throw Error('Не найдена точка установки.');
      return {
        point:candidates[0].point.clone(),
        offset:candidates[0].offset.clone()
      };
    }

    hits.sort((a,b)=>side*f.T.dot(b.point.clone().sub(a.point)));
    return hits[0];
  }

  function sag(x,y,radius){
    const q=(x*x+y*y)/(radius*radius);
    if(q>=1)throw Error('Увеличьте радиус изгиба застёжки.');
    return -(x*x+y*y)/(radius*(1+Math.sqrt(1-q)));
  }

  const pack=data=>A.packData(data);

  function packLayer(source,fraction=1){
    if(!source?.indices?.length)return null;
    if(!(fraction>0))throw Error('Некорректная толщина слоя.');

    const layer=A.closedLayer(
      source.points,
      source.points.map((point,i)=>point.clone().addScaledVector(source.offsets[i],fraction)),
      source.indices,
      source.topology||A.topology(source.points,source.indices),
      0
    );

    if(A.signedVolume(layer.points,layer.indices)<0)A.reverse(layer.indices);
    return pack(layer);
  }

  function clipPolygon(polygon,distance){
    if(!polygon.length)return [];
    const result=[];

    for(let i=0;i<polygon.length;i++){
      const a=polygon[i];
      const b=polygon[(i+1)%polygon.length];
      const da=distance(a);
      const db=distance(b);
      const insideA=da>=0;
      const insideB=db>=0;

      if(insideA)result.push(a);

      if(insideA!==insideB){
        const t=clamp(da/(da-db),0,1);
        result.push([
          lerp(a[0],b[0],t),
          lerp(a[1],b[1],t),
          lerp(a[2],b[2],t)
        ]);
      }
    }

    return result;
  }

  function springHeightLimits(protectedMesh,f,p){
    const limits=Array(p.springSlots).fill(-Infinity);
    if(!protectedMesh?.indices?.length)return limits;

    const inverse=f.matrix.clone().invert();
    const positions=protectedMesh.positions;
    const indices=protectedMesh.indices;
    const points=new Array(positions.length/3);

    for(let i=0;i<points.length;i++){
      const point=V(positions[i*3],positions[i*3+1],positions[i*3+2]).applyMatrix4(inverse);
      points[i]=[point.x,point.y,point.z];
    }

    const middle=(p.springSlots-1)/2;
    const padding=Math.max(.002,size()*1e-6);
    const clearance=Math.max(.02,size()*1e-5);

    for(let column=0;column<p.springSlots;column++){
      const coordinate=f.coordinate+(column-middle)*p.springPitch;
      const x0=coordinate-p.springWidth/2-padding;
      const x1=coordinate+p.springWidth/2+padding;
      let maximum=-Infinity;

      for(let k=0;k<indices.length;k+=3){
        const a=points[indices[k]];
        const b=points[indices[k+1]];
        const c=points[indices[k+2]];

        if(Math.max(a[0],b[0],c[0])<x0||Math.min(a[0],b[0],c[0])>x1)continue;

        if(p.side>0
          ?Math.min(a[1],b[1],c[1])>padding
          :Math.max(a[1],b[1],c[1])<-padding)continue;

        let polygon=[a,b,c];
        polygon=clipPolygon(polygon,point=>point[0]-x0);
        polygon=clipPolygon(polygon,point=>x1-point[0]);
        polygon=clipPolygon(polygon,point=>padding-p.side*point[1]);

        for(const point of polygon)maximum=Math.max(maximum,point[2]);
      }

      if(Number.isFinite(maximum)){
        limits[column]=maximum+f.matrix.elements[14]+clearance;
      }
    }

    return limits;
  }

  function prepare(options={clasp:true,spring:true}){
    const data=ensureBase();
    const p=configuration();
    const f=constructionFrame();
    const source=data.source;
    const upperSource=splitSurfaceRegion(source,true);

    if(!upperSource)throw Error('Не найдена поверхность верхнего элемента.');

    const warnings=[];
    const guards=[];
    const frames=[];
    const far=size()*8;

    const payload={
      mode:'closure',
      size:size(),
      enabled:{clasp:!!options.clasp,spring:!!options.spring},
      params:p,
      gap:f.cut.gap,
      coordinate:f.coordinate,
      constructionMatrix:f.matrix.toArray(),
      slots:[]
    };

    if(options.clasp){
      if(p.skin>=S.solidData.thickness){
        throw Error('Внутренняя стенка должна быть тоньше оболочки.');
      }

      if(!(f.cut.gap>0)){
        throw Error('Ширина раскрываемой прорези должна быть больше нуля.');
      }

      const segments=sideSegments(upperSource,f,f.cut.coordinate,p.side);
      const range=sectionRange(segments);
      if(!range)throw Error('Не найдена сторона застёжки.');

      const baseHeight=(range.high-range.low)*p.size;
      const automaticHeight=baseHeight*p.scale;

      p.pocketHeight=p.pocketHeightOverride>0
        ?p.pocketHeightOverride
        :automaticHeight-2*p.wall;
      p.outerHeight=p.pocketHeight+2*p.wall;
      p.outerWidth=baseHeight*p.widthRatio*p.scale*p.wide;
      p.pocketWidth=p.outerWidth-2*p.wall;
      p.clearance=1;
      p.rimTop=-p.depth+p.rimDepth;
      p.cornerRadius=Math.min(p.outerWidth,p.outerHeight)*p.roundness;

      const maximumHeadWidth=p.pocketWidth-2*p.clearance;
      const maximumHeadHeight=p.pocketHeight-2*p.clearance;

      if(p.pocketWidth<=2||p.pocketHeight<=2||maximumHeadWidth<=0||maximumHeadHeight<=0){
        throw Error('Карман слишком мал. Увеличьте основание.');
      }

      p.headWidth=maximumHeadWidth*p.headWidthScale;
      p.headHeight=maximumHeadHeight*p.headHeightScale;
      p.headCornerRadius=Math.min(p.headWidth,p.headHeight)*p.headRoundness;
      p.stemHeight=p.headHeight-2*p.lip;
      p.stemWidth=Math.min(p.headWidth-2*p.lip,p.pocketWidth*p.neck);
      p.headGapX=(p.pocketWidth-p.headWidth)/2;
      p.headGapY=(p.pocketHeight-p.headHeight)/2;

      if(![
        p.headWidth,p.headHeight,p.headCornerRadius,p.stemWidth,p.stemHeight
      ].every(Number.isFinite)||Math.min(
        p.headWidth,p.headHeight,p.stemWidth,p.stemHeight
      )<=1){
        throw Error('Шляпка слишком мала. Увеличьте её размеры или уменьшите свес.');
      }

      if(p.stemWidth<=f.cut.gap+2){
        throw Error('Ножка слишком узкая относительно прорези.');
      }

      const hit=heightHit(segments,lerp(range.low,range.high,p.height),f,p.side);

      if(hit.offset.lengthSq()<1e-16){
        throw Error('Нулевая толщина в точке установки.');
      }

      const Z=hit.offset.clone().normalize();
      const X=f.U.clone().addScaledVector(Z,-f.U.dot(Z));

      if(X.lengthSq()<1e-8){
        throw Error('Не определено направление застёжки.');
      }

      X.normalize();
      const Y=Z.clone().cross(X).normalize();
      const bottom=-p.depth-p.floor;
      const lift=hit.offset.length()-p.head+p.offset;
      const mountingCenter=hit.point.clone().addScaledVector(Z,lift);

      const rotation=new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(p.rotationX),
          THREE.MathUtils.degToRad(p.rotationY),
          THREE.MathUtils.degToRad(p.rotationZ),
          'XYZ'
        )
      );

      const matrix=new THREE.Matrix4().makeBasis(X,Y,Z)
        .setPosition(mountingCenter).multiply(rotation);

      const query=A.patchQuery(source);
      let minimumInner=Infinity;
      let minimumZ=Infinity;
      let maximumZ=-Infinity;

      try{
        const r=p.cornerRadius;
        const hx=p.outerWidth/2;
        const hy=p.outerHeight/2;

        for(let iy=0;iy<=12;iy++){
          for(let ix=0;ix<=16;ix++){
            const x=lerp(-hx,hx,ix/16);
            const y=lerp(-hy,hy,iy/12);
            const qx=Math.max(Math.abs(x)-(hx-r),0);
            const qy=Math.max(Math.abs(y)-(hy-r),0);
            if(qx*qx+qy*qy>r*r+1e-8)continue;

            const h=sag(x,y,p.radius);
            const point=V(x,y,bottom+h).applyMatrix4(matrix);
            const sample=A.closestSample(query,point);

            if(sample?.offset?.lengthSq()>1e-16){
              minimumInner=Math.min(
                minimumInner,
                point.clone().sub(sample.point).dot(sample.offset.clone().normalize())
              );
            }

            for(const level of [bottom+h,Math.max(p.head,p.rimTop)+h]){
              const world=V(x,y,level).applyMatrix4(matrix);
              minimumZ=Math.min(minimumZ,world.z);
              maximumZ=Math.max(maximumZ,world.z);
            }
          }
        }
      }finally{
        query.dispose();
      }

      if(minimumInner<p.skin){
        warnings.push(
          'Расчётная стенка под карманом: '+minimumInner.toFixed(2)+
          ' мм. При пересечении увеличьте смещение наружу.'
        );
      }

      if(minimumZ<range.low||maximumZ>range.high){
        warnings.push('Застёжка приближается к границе верхнего элемента.');
      }

      payload.claspMatrix=matrix.toArray();
      payload.minimumInner=minimumInner;

      guards.push({
        matrix:matrix.toArray(),
        min:[
          -p.outerWidth/2-p.margin,
          -p.outerHeight/2-p.margin,
          bottom-S.solidData.thickness-5
        ],
        max:[
          p.outerWidth/2+p.margin,
          p.outerHeight/2+p.margin,
          Math.max(p.head,p.rimTop)+5
        ]
      });

      guards.push({
        matrix:f.matrix.toArray(),
        min:[
          f.coordinate-f.cut.gap/2-p.margin,
          p.side>0?0:-far,
          -far
        ],
        max:[
          f.coordinate+f.cut.gap/2+p.margin,
          p.side>0?far:0,
          far
        ]
      });

      frames.push({
        point:hit.point.clone().addScaledVector(Z,hit.offset.length()+p.offset+2),
        color:0xffc16f
      });
    }

    if(options.spring){
      if(p.springSlots<3||p.springSlots%2!==1){
        throw Error('Количество прорезей должно быть нечётным.');
      }

      if(p.springWidth<=0||p.springWidth>=p.springPitch){
        throw Error('Шаг прорезей должен превышать их ширину.');
      }

      if(p.springOpeningHeight<=0||p.springBridgeHeight<=0){
        throw Error('Высота прорези и перемычки должна быть положительной.');
      }

      const central=sectionRange(sideSegments(upperSource,f,f.cut.coordinate,-p.side));
      if(!central)throw Error('Не найдена сторона пружины на верхнем элементе.');

      const lowerSource=splitSurfaceRegion(source,false);

      if(boundaryReference().lowerActive&&!lowerSource){
        throw Error('Не удалось выделить шейный элемент для защиты от прорезей.');
      }

      payload.springProtected=lowerSource?packLayer(lowerSource,1):null;
      const heightLimits=springHeightLimits(payload.springProtected,f,p);

      payload.springHeightLimits=heightLimits.map(height=>
        Number.isFinite(height)?height:null
      );

      const middle=(p.springSlots-1)/2;
      const half=middle*p.springPitch+p.springWidth/2;
      const required=half+p.springGuard;
      const availableFront=f.cut.coordinate-f.cut.frontCavityBoundary;
      const availableBack=f.cut.backCavityBoundary-f.cut.coordinate;

      if(half>Math.min(availableFront,availableBack)){
        warnings.push(
          'Прорези выходят за полнотелую зону. Рекомендуемая ширина каждой кромки — от '+
          Math.max(1,required-f.cut.gap/2).toFixed(1)+' мм.'
        );
      }

      const period=p.springOpeningHeight+p.springBridgeHeight;
      const origin=(central.low+central.high)/2-p.springOpeningHeight/2+p.springPatternOffset;

      let minimumSlotZ=Infinity;
      let maximumSlotZ=-Infinity;

      for(let column=0;column<p.springSlots;column++){
        const shift=(column-middle)*p.springPitch;
        const sections=[];

        for(let sample=0;sample<=8;sample++){
          const displacement=shift-p.springWidth/2+p.springWidth*sample/8;
          sections.push(sectionRange(
            sideSegments(upperSource,f,f.cut.coordinate+displacement,-p.side),
            true
          ));
        }

        if(sections.some(section=>!section)){
          throw Error('Колонка '+(column+1)+' выходит за верхний элемент.');
        }

        const odd=column%2===0;
        const bottomInset=odd?p.springOddBottom:p.springEvenBottom;
        const topInset=odd?p.springOddTop:p.springEvenTop;
        const boundaryLow=Math.min(...sections.map(section=>section.low));
        const boundaryHigh=Math.max(...sections.map(section=>section.high));
        const commonLow=Math.max(...sections.map(section=>section.low));
        const commonHigh=Math.min(...sections.map(section=>section.high));
        const heightLimit=heightLimits[column];

        const allowedLow=Math.max(
          bottomInset>0?commonLow+bottomInset:boundaryLow,
          heightLimit
        );
        const allowedHigh=topInset>0?commonHigh-topInset:boundaryHigh;

        if(allowedHigh-allowedLow<=.1){
          throw Error(
            'В колонке '+(column+1)+
            ' недостаточно высоты над шейным элементом. Уменьшите недорезы или измените положение пружины.'
          );
        }

        const phase=origin+(column%2?period/2:0);
        const first=Math.floor((allowedLow-phase)/period)-1;
        const last=Math.ceil((allowedHigh-phase)/period)+1;
        const intervals=[];

        for(let k=first;k<=last;k++){
          const z0=Math.max(allowedLow,phase+k*period);
          const z1=Math.min(allowedHigh,phase+k*period+p.springOpeningHeight);

          if(z1-z0>.05){
            intervals.push({z0,z1,opensBottom:false,opensTop:false});
          }
        }

        if(!intervals.length){
          throw Error('В колонку '+(column+1)+' не попадают прорези. Измените сдвиг узора.');
        }

        if(bottomInset===0){
          intervals[0].z0=Math.max(boundaryLow-.5,heightLimit);
          intervals[0].opensBottom=!Number.isFinite(heightLimit);
        }

        if(topInset===0){
          intervals.at(-1).z1=boundaryHigh+.5;
          intervals.at(-1).opensTop=true;
        }

        for(const interval of intervals){
          if(interval.z1-interval.z0<=.05)continue;
          minimumSlotZ=Math.min(minimumSlotZ,interval.z0);
          maximumSlotZ=Math.max(maximumSlotZ,interval.z1);
          payload.slots.push({column,coordinate:f.coordinate+shift,...interval});
        }
      }

      if(!payload.slots.length){
        throw Error('Не удалось сформировать прорези верхнего элемента.');
      }

      guards.push({
        matrix:f.matrix.toArray(),
        min:[
          f.coordinate-required,
          p.side>0?-far:0,
          minimumSlotZ-f.matrix.elements[14]-p.springGuard
        ],
        max:[
          f.coordinate+required,
          p.side>0?0:far,
          maximumSlotZ-f.matrix.elements[14]+p.springGuard
        ]
      });
    }

    return {
      payload,source,upperSource,guards,frames,
      warnings:[...new Set(warnings)],
      configuration:{...p}
    };
  }

  function constructionPayload(prepared){
    const payload={...prepared.payload,shell:pack(S.splitData.whole)};

    if(payload.enabled.clasp){
      payload.support=packLayer(prepared.source,1);
      payload.skin=packLayer(prepared.source,prepared.configuration.skin/S.solidData.thickness);
    }

    return payload;
  }

  function stopPreview(){
    clearTimeout(P.timer);
    P.timer=null;
    ++P.token;
    const handle=P.handle;
    P.handle=null;
    handle?.cancel();
    if(P.running)P.attempted=false;
    P.running=false;
    const progress=$('closurePreviewProgress');
    if(progress)progress.hidden=true;
  }

  function clearClosurePreview(){
    stopPreview();
    P.attempted=false;
    A.dispose?.(P.group);
    P.group=null;
    info('');
  }

  function applyPreviewFit(){
    if(!P.group)return;
    const scale=A.helmetFitScale?.()||V(1,1,1);
    const center=A.helmetFitCenter?.()||V();

    P.group.scale.copy(scale);
    P.group.position.set(
      center.x*(1-scale.x),
      center.y*(1-scale.y),
      center.z*(1-scale.z)
    );
    P.group.updateMatrixWorld(true);
  }

  function appearance(){
    P.group?.traverse(object=>{
      if(!object.isMesh)return;

      object.visible=object.userData.kind!=='pocket'||!!$('closurePreviewPocket')?.checked;
      const materials=Array.isArray(object.material)?object.material:[object.material];

      for(const material of materials){
        material.depthTest=!$('closurePreviewThrough')?.checked;
        material.clippingPlanes=$('sectionView')?.checked&&app.sectionPlane?[app.sectionPlane]:[];
        material.needsUpdate=true;
      }
    });
  }

  function startWorker(payload,onProgress,isCurrent){
    const url=URL.createObjectURL(new Blob(
      ['('+closureWorkerMain.toString()+')();'],
      {type:'text/javascript'}
    ));

    let worker;

    try{
      worker=new Worker(url,{type:'module',name:'helmet-closure'});
    }catch(error){
      URL.revokeObjectURL(url);
      throw error;
    }

    let cancel;

    const promise=new Promise((resolve,reject)=>{
      let settled=false;

      function finish(error,result){
        if(settled)return;
        settled=true;
        worker.terminate();
        URL.revokeObjectURL(url);
        error?reject(error):resolve(result);
      }

      cancel=()=>finish(cancelled());

      worker.onmessage=event=>{
        if(!isCurrent()){
          cancel();
          return;
        }

        const message=event.data;
        if(message.type==='progress')onProgress?.(message);
        else if(message.type==='done')finish(null,message.result);
        else if(message.type==='error')finish(Error(message.message));
      };

      worker.onerror=event=>{
        event.preventDefault();
        finish(Error(event.message||'Ошибка геометрического Worker.'));
      };

      worker.onmessageerror=()=>finish(Error('Ошибка передачи геометрии.'));

      try{
        worker.postMessage({
          job:payload,
          jsURL:new URL('./manifold.js',import.meta.url).href,
          wasmURL:new URL('./manifold.wasm',import.meta.url).href
        });
      }catch(error){
        finish(error);
      }
    });

    return {promise,cancel:()=>cancel?.()};
  }

  async function runWorker(payload,token,kind='fastex'){
    const handle=startWorker(
      payload,
      message=>progressUI(kind==='perforation'?'perf':'fastex',message),
      ()=>token===S.operationRevision&&!P.disposed
    );

    S.workerCancel=handle.cancel;

    try{
      return await handle.promise;
    }finally{
      if(S.workerCancel===handle.cancel)S.workerCancel=null;
    }
  }

  function makePreviewGroup(raw){
    const group=new THREE.Group();

    try{
      for(const part of raw.parts||[]){
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(part.positions),3));
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(part.indices),1));
        geometry.computeVertexNormals();

        const pocket=part.kind==='pocket';
        const mesh=new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({
            color:part.kind==='mechanism'?0x72efac:pocket?0xffba58:0xff6677,
            transparent:true,
            opacity:pocket?.3:.88,
            roughness:.65,
            side:THREE.DoubleSide,
            depthWrite:false,
            polygonOffset:true,
            polygonOffsetFactor:-2,
            polygonOffsetUnits:-2
          })
        );

        mesh.userData.kind=part.kind;
        mesh.renderOrder=20;
        group.add(mesh);
      }

      return group;
    }catch(error){
      A.dispose?.(group);
      throw error;
    }
  }

  function previewAvailable(){
    return !!S.solidData&&!S.arcsDirty&&!S.timer&&!S.preprint?.active;
  }

  async function buildClosurePreview(requested={clasp:true,spring:true}){
    if(P.disposed||busy()||!previewAvailable())return;

    stopPreview();

    const token=P.token;
    let revision;
    const active=installed();
    const enabled={
      clasp:!!requested.clasp&&!active.clasp,
      spring:!!requested.spring&&!active.spring
    };

    if(!enabled.clasp&&!enabled.spring){
      info('Выбранные элементы уже врезаны.');
      updateClosureControls();
      return;
    }

    P.attempted=true;
    P.running=true;
    progressUI('closurePreview',{value:0,text:'Подготовка предпросмотра…'});
    updateClosureControls();

    try{
      await pause();
      if(token!==P.token)return;

      const prepared=prepare(enabled);
      revision=S.splitData;

      const handle=startWorker({
        ...prepared.payload,
        mode:'preview',
        shell:pack(S.fastexData?.results?.whole||S.splitData.whole)
      },message=>progressUI('closurePreview',message),
      ()=>token===P.token&&revision===S.splitData&&!P.disposed);

      P.handle=handle;
      const raw=await handle.promise;

      if(token!==P.token||revision!==S.splitData)return;

      const group=makePreviewGroup(raw);

      if(!S.overlay){
        A.dispose?.(group);
        return;
      }

      A.dispose?.(P.group);
      P.group=group;
      S.overlay.add(group);
      applyPreviewFit();
      appearance();

      const p=prepared.configuration;
      const lines=[];

      if(enabled.clasp){
        lines.push(
          `Основание: ${p.outerWidth.toFixed(1)} × ${p.outerHeight.toFixed(1)} мм.`,
          `Карман: ${p.pocketWidth.toFixed(1)} × ${p.pocketHeight.toFixed(1)} мм.`,
          `Шляпка: ${p.headWidth.toFixed(1)} × ${p.headHeight.toFixed(1)} мм.`,
          `Ножка: ${p.stemWidth.toFixed(1)} × ${p.stemHeight.toFixed(1)} мм.`,
          `Зазор вокруг шляпки: ${p.headGapX.toFixed(1)} / ${p.headGapY.toFixed(1)} мм.`
        );
      }

      if(enabled.spring){
        lines.push(
          `Пружина: ${p.springSlots} колонок.`,
          `Участков прорезей: ${prepared.payload.slots.length}.`,
          `Ширина / шаг: ${p.springWidth.toFixed(2)} / ${p.springPitch.toFixed(2)} мм.`,
          'Прорези ограничены по высоте верхним элементом.',
          'Шейный элемент защищён с учётом толщины стенки.'
        );
      }

      lines.push(...prepared.warnings,...(raw.warnings||[]));
      info(lines.join('\n'));
    }catch(error){
      if(token===P.token&&error.name!=='AbortError'){
        info(error.message||String(error),true);
      }
    }finally{
      if(token===P.token){
        P.running=false;
        P.handle=null;
        if($('closurePreviewProgress'))$('closurePreviewProgress').hidden=true;
        updateClosureControls();
      }
    }
  }

  function scheduleClosurePreview(){
    if(P.disposed||busy()||!previewAvailable()||P.timer!==null||P.running||P.attempted){
      return;
    }

    const active=installed();
    if(active.clasp&&active.spring)return;

    const revision=S.revision;
    const solid=S.solidData;

    P.timer=setTimeout(()=>{
      P.timer=null;
      if(revision!==S.revision||solid!==S.solidData)return;
      void buildClosurePreview();
    },450);
  }

  async function applyParts(target,label){
    if(busy()||!S.solidData||S.arcsDirty||S.timer)return;
    stopPreview();

    if(!target.clasp&&!target.spring){
      A.invalidateFastex?.(true);
      clearClosurePreview();
      A.refreshRimGroup?.();
      A.report?.();
      scheduleClosurePreview();
      return;
    }

    const previousData=S.fastexData;
    const previousPerf=S.perforationData;
    const sourceSolid=S.solidData;
    const sourceRevision=S.revision;

    S.operation='fastex';
    S.operationRevision=(S.operationRevision||0)+1;

    const token=S.operationRevision;
    let committed=false;

    A.updateControls?.();
    A.status?.(label+'…');

    try{
      await pause();
      if(token!==S.operationRevision)throw cancelled();

      const prepared=prepare(target);
      const payload=constructionPayload(prepared);
      const raw=await runWorker(payload,token);

      if(token!==S.operationRevision||sourceSolid!==S.solidData||sourceRevision!==S.revision){
        throw cancelled();
      }

      const data=A.unpackResult(raw.mesh,S.splitData.whole);
      data.hasRingClasp=target.clasp;
      data.hasSpring=target.spring;

      S.perforationData=null;
      S.fastexData={
        results:{whole:data},
        installed:{...target},
        total:target.clasp?1:0,
        guards:prepared.guards,
        configuration:prepared.configuration,
        geometryStats:raw.stats,
        warnings:prepared.warnings,
        constructionRecipe:payload,
        sourceSolid,
        sourceRevision
      };

      committed=true;
      A.refreshGeometry?.();
      A.refreshRimGroup?.();
      clearClosurePreview();
      A.report?.();

      A.status?.(
        label+
        '.\nЗастёжка: '+(target.clasp?'врезана':'нет')+
        '. Пружина: '+(target.spring?'врезана только в верхний элемент':'нет')+'.'+
        (prepared.warnings.length?'\n'+prepared.warnings.join('\n'):''),
        'success'
      );
    }catch(error){
      if(committed){
        S.fastexData=previousData;
        S.perforationData=previousPerf;

        try{
          A.refreshGeometry?.();
          A.refreshRimGroup?.();
        }catch{}
      }

      if(token===S.operationRevision&&error.name!=='AbortError'){
        A.status?.(
          label+': '+(error.message||String(error))+'\nПредыдущий результат сохранён.',
          'error'
        );
      }
    }finally{
      if(token===S.operationRevision){
        S.operation='';
        if($('fastexProgress'))$('fastexProgress').hidden=true;
        A.updateControls?.();
        A.hint?.(A.markHint?.()||'');
        scheduleClosurePreview();
      }
    }
  }

  async function togglePart(key){
    const target=installed();
    target[key]=!target[key];

    await applyParts(
      target,
      (target[key]?'Врезка ':'Удаление ')+(key==='clasp'?'застёжки':'пружины')
    );
  }

  async function toggleFastex(){
    if(S.operation==='fastex'){
      A.cancelOperation?.();
      A.updateControls?.();
      A.status?.('Операция отменена.');
      return;
    }

    if(busy())return;

    const active=installed();
    const remove=active.clasp&&active.spring;

    await applyParts(
      remove?{clasp:false,spring:false}:{clasp:true,spring:true},
      remove?'Удаление застёжки и пружины':'Врезка застёжки и пружины'
    );
  }

  function openCurveSampler(input){
    const points=[];

    for(const point of input){
      if(!finitePoint(point))continue;
      if(!points.length||points.at(-1).distanceToSquared(point)>1e-20){
        points.push(point.clone());
      }
    }

    if(points.length<2)return null;

    const lengths=[0];

    for(let i=1;i<points.length;i++){
      lengths.push(lengths.at(-1)+points[i-1].distanceTo(points[i]));
    }

    const total=lengths.at(-1);
    if(!(total>0))return null;

    return {
      total,
      at(distance){
        const target=clamp(distance,0,total);
        let low=0;
        let high=lengths.length-1;

        while(high-low>1){
          const middle=(low+high)>>1;
          if(lengths[middle]<=target)low=middle;
          else high=middle;
        }

        const span=lengths[high]-lengths[low];
        return points[low].clone().lerp(points[high],span?(target-lengths[low])/span:0);
      }
    };
  }

  function canonicalCurve(input){
    const points=input.filter(finitePoint).map(point=>point.clone());
    if(points.length<2)return points;

    const compare=(a,b)=>a.x-b.x||a.y-b.y||a.z-b.z;
    const closed=points[0].distanceTo(points.at(-1))<=size()*1e-7;

    if(!closed){
      if(compare(points[0],points.at(-1))>0)points.reverse();
      return points;
    }

    points.pop();
    if(!points.length)return [];

    let first=0;

    for(let i=1;i<points.length;i++){
      if(compare(points[i],points[first])<0)first=i;
    }

    const result=[...points.slice(first),...points.slice(0,first)];

    if(result.length>2&&compare(result[1],result.at(-1))>0){
      result.splice(1,result.length-1,...result.slice(1).reverse());
    }

    result.push(result[0].clone());
    return result;
  }

  function stitchSegments(segments){
    const tolerance=Math.max(1e-7,size()*1e-7);
    const nodes=[];
    const cells=new Map();
    const edges=[];
    const seenEdges=new Set();
    const key=(x,y,z)=>`${x},${y},${z}`;

    function node(point){
      const x=Math.floor(point.x/tolerance);
      const y=Math.floor(point.y/tolerance);
      const z=Math.floor(point.z/tolerance);

      for(let dx=-1;dx<=1;dx++){
        for(let dy=-1;dy<=1;dy++){
          for(let dz=-1;dz<=1;dz++){
            const list=cells.get(key(x+dx,y+dy,z+dz))||[];

            for(const i of list){
              if(nodes[i].point.distanceToSquared(point)<=tolerance*tolerance)return i;
            }
          }
        }
      }

      const i=nodes.length;
      nodes.push({point:point.clone(),edges:[]});
      const k=key(x,y,z);
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k).push(i);
      return i;
    }

    for(const segment of segments){
      const a=node(segment[0].point||segment[0]);
      const b=node(segment[1].point||segment[1]);
      if(a===b)continue;

      const k=a<b?`${a}:${b}`:`${b}:${a}`;
      if(seenEdges.has(k))continue;
      seenEdges.add(k);

      const i=edges.length;
      edges.push({a,b,used:false});
      nodes[a].edges.push(i);
      nodes[b].edges.push(i);
    }

    function walk(start,firstEdge){
      const points=[nodes[start].point.clone()];
      let current=start;
      let edgeIndex=firstEdge;

      while(edgeIndex!==undefined){
        const edge=edges[edgeIndex];
        if(edge.used)break;
        edge.used=true;
        current=edge.a===current?edge.b:edge.a;
        points.push(nodes[current].point.clone());
        if(current===start)break;
        edgeIndex=nodes[current].edges.find(i=>!edges[i].used);
      }

      return points;
    }

    const curves=[];

    for(let i=0;i<nodes.length;i++){
      if(nodes[i].edges.length===2)continue;

      for(const edgeIndex of nodes[i].edges){
        if(!edges[edgeIndex].used)curves.push(walk(i,edgeIndex));
      }
    }

    for(let i=0;i<edges.length;i++){
      if(!edges[i].used)curves.push(walk(edges[i].a,i));
    }

    return curves.filter(curve=>curve.length>1);
  }

  async function perforationCandidates(cavity,pitch,pattern,phase,token){
    const bounds=new THREE.Box3();
    for(const point of cavity.points)bounds.expandByPoint(point);

    const verticalStep=pitch*(pattern==='hex'?Math.sqrt(3)/2:1);
    const height=bounds.max.z-bounds.min.z;
    const rowCount=Math.max(1,Math.floor(height/verticalStep)+1);

    if(rowCount>10000)throw Error('Слишком мелкий шаг перфорации.');

    const candidates=[];
    const normal=V(0,0,1);
    const phaseFraction=((phase/360)%1+1)%1;
    const origin=(bounds.min.z+bounds.max.z)/2-(rowCount-1)*verticalStep/2;
    const epsilon=Math.max(1e-7,size()*1e-8);

    for(let row=0;row<rowCount;row++){
      if(token!==S.operationRevision)throw cancelled();

      let z=origin+row*verticalStep;
      if(height>2*epsilon)z=clamp(z,bounds.min.z+epsilon,bounds.max.z-epsilon);

      const curves=stitchSegments(A.planeSegments(cavity,normal,z));

      curves.sort((a,b)=>{
        const pa=a.reduce((sum,point)=>sum.add(point),V()).multiplyScalar(1/a.length);
        const pb=b.reduce((sum,point)=>sum.add(point),V()).multiplyScalar(1/b.length);
        return pa.x-pb.x||pa.y-pb.y;
      });

      for(const input of curves){
        const points=canonicalCurve(input);
        const sampler=openCurveSampler(points);
        if(!sampler)continue;

        const closed=points[0].distanceToSquared(points.at(-1))<=size()**2*1e-14;
        const count=Math.max(1,Math.floor(sampler.total/pitch));
        const shift=(phaseFraction+(pattern==='hex'&&row%2?.5:0))%1;

        if(closed){
          const spacing=sampler.total/count;

          for(let col=0;col<count;col++){
            candidates.push({
              point:sampler.at(((col+.5+shift)%count)*spacing),
              row
            });
          }
        }else{
          const used=(count-1)*pitch;
          const base=(sampler.total-used)/2;

          for(let col=0;col<count;col++){
            const distance=base+col*pitch+shift*pitch;
            if(distance<0||distance>sampler.total)continue;
            candidates.push({point:sampler.at(distance),row});
          }
        }

        if(candidates.length>100000){
          throw Error('Слишком много позиций перфорации. Увеличьте шаг.');
        }
      }

      if(row%4===0){
        progressUI('perf',{
          value:Math.round(12*(row+1)/rowCount),
          text:`Сечения поверхности: ${row+1} / ${rowCount}.`
        });
        await pause();
      }
    }

    return candidates;
  }

  function spatiallyOrderedCandidates(candidates,seed){
    const random=A.randomGenerator(seed);
    const groups={upper:[],lower:[]};

    for(const candidate of candidates){
      candidate.region=regionForPoint(candidate.point);
      candidate.rank=random();
      groups[candidate.region].push(candidate);
    }

    function spread(list){
      if(!list.length)return [];
      list.sort((a,b)=>a.rank-b.rank);
      if(list.length>4000)return list;

      const result=[list.pop()];
      const distances=list.map(item=>item.point.distanceToSquared(result[0].point));

      while(list.length){
        let selected=0;

        for(let i=1;i<list.length;i++){
          if(distances[i]>distances[selected])selected=i;
        }

        const item=list[selected];
        result.push(item);
        list.splice(selected,1);
        distances.splice(selected,1);

        for(let i=0;i<list.length;i++){
          distances[i]=Math.min(distances[i],list[i].point.distanceToSquared(item.point));
        }
      }

      return result;
    }

    groups.upper=spread(groups.upper);
    groups.lower=spread(groups.lower);

    const result=[];

    for(let i=0;i<Math.max(groups.upper.length,groups.lower.length);i++){
      if(groups.lower[i])result.push(groups.lower[i]);
      if(groups.upper[i])result.push(groups.upper[i]);
    }

    return result;
  }

  function validateGuard(guard){
    if(
      !guard||
      !guard.matrix||guard.matrix.length!==16||
      !guard.min||guard.min.length!==3||
      !guard.max||guard.max.length!==3||
      !Array.from(guard.matrix).every(Number.isFinite)||
      !Array.from(guard.min).every(Number.isFinite)||
      !Array.from(guard.max).every(Number.isFinite)||
      guard.min.some((n,i)=>n>=guard.max[i])
    ){
      throw Error('Некорректная защитная зона.');
    }

    const matrix=new THREE.Matrix4().fromArray(guard.matrix);

    if(
      Math.abs(matrix.determinant())<1e-15||
      Math.abs(guard.matrix[3])>1e-10||
      Math.abs(guard.matrix[7])>1e-10||
      Math.abs(guard.matrix[11])>1e-10||
      Math.abs(guard.matrix[15]-1)>1e-10
    ){
      throw Error('Некорректная матрица защитной зоны.');
    }

    return matrix;
  }

  async function preparePerforation(token){
    ensureBase();

    const fastex=S.fastexData;
    const cavity=S.splitData.cavityPatch;

    if(!fastex?.results?.whole||!cavity){
      throw Error('Нужны полость и врезанная застёжка или пружина.');
    }

    if(
      fastex.sourceSolid&&fastex.sourceSolid!==S.solidData||
      fastex.sourceRevision!==undefined&&fastex.sourceRevision!==S.revision
    ){
      throw Error('Конструкция устарела. Повторно врежьте застёжку или пружину.');
    }

    const surfaceSegments=selectedSurfaceSegments();
    const side=surfaceSide(surfaceSegments);
    const segments=selectedSegments();

    if(!Object.values(segments).some(Boolean)){
      throw Error('Выберите хотя бы один сегмент круга для перфорации.');
    }

    const frame=segmentFrame();
    const radius=value('holeDiameter',8.25)/2;
    const pitch=value('holePitch',22);
    const web=value('holeWeb',3.75);
    const margin=value('holeMargin',12.75);
    const phase=value('holePhase',0);
    const quality=clamp(Math.round(value('holeQuality',12)),12,256);
    const requestedLimit=clamp(Math.round(value('holeMax',20)),0,1000);
    const limit=requestedLimit||1000;
    const pattern=$('holePattern')?.value||'hex';

    if(
      ![radius,pitch,web,margin,phase,quality,requestedLimit].every(Number.isFinite)||
      radius<=0||radius>60||pitch<=0||web<0||margin<0
    ){
      throw Error('Некорректные параметры перфорации.');
    }

    if(!['hex','grid'].includes(pattern)){
      throw Error('Неизвестный узор перфорации.');
    }

    if(pitch<2*radius+web)throw Error('Увеличьте шаг отверстий.');

    const rawGuards=(fastex.guards||[]).map(guard=>({
      matrix:Array.from(guard.matrix||[]),
      min:Array.from(guard.min||[]),
      max:Array.from(guard.max||[])
    }));

    const guardClearance=Math.max(.02,size()*1e-5);

    const guards=rawGuards.map(guard=>{
      const inverse=validateGuard(guard).invert();
      const e=inverse.elements;
      const expansion=[
        Math.hypot(e[0],e[4],e[8])*guardClearance,
        Math.hypot(e[1],e[5],e[9])*guardClearance,
        Math.hypot(e[2],e[6],e[10])*guardClearance
      ];

      return {
        matrix:guard.matrix,
        min:guard.min.map((n,i)=>n-expansion[i]),
        max:guard.max.map((n,i)=>n+expansion[i]),
        inverse,
        inverseScale:Math.hypot(
          e[0],e[1],e[2],
          e[4],e[5],e[6],
          e[8],e[9],e[10]
        )
      };
    });

    const query=A.patchQuery(cavity);

    try{
      const rawCandidates=await perforationCandidates(cavity,pitch,pattern,phase,token);
      if(token!==S.operationRevision)throw cancelled();

      const candidates=spatiallyOrderedCandidates(
        rawCandidates,
        0x19750317+Math.round(phase*7919)
      );

      const accepted=[];
      const pad=Math.max(.5,radius*.3,Number(S.solidData.wall)||0);
      const tolerance=Math.max(.02,size()*2e-5);
      const rejected={
        segment:0,
        boundary:0,
        guard:0,
        spacing:0,
        sample:0
      };

      let lastYield=performance.now();

      for(let index=0;index<candidates.length;index++){
        if(token!==S.operationRevision)throw cancelled();

        if(performance.now()-lastYield>28){
          const lower=accepted.reduce((sum,item)=>sum+(item.region==='lower'),0);

          progressUI('perf',{
            value:12+Math.round(8*index/Math.max(1,candidates.length)),
            text:`Подобрано отверстий: ${accepted.length}. Верх: ${accepted.length-lower}. Низ: ${lower}.`
          });

          await pause();
          lastYield=performance.now();
          if(token!==S.operationRevision)throw cancelled();
        }

        const candidate=candidates[index];
        const sample=A.closestSample(query,candidate.point);

        if(
          !sample||sample.distance>tolerance||
          !finitePoint(sample.offset)||sample.offset.lengthSq()<1e-12
        ){
          rejected.sample++;
          continue;
        }

        if(!A.boundaryClear(cavity,sample.point,sample.offset,radius,margin,pad)){
          rejected.boundary++;
          continue;
        }

        const axis=sample.offset.clone().normalize();
        const outer=sample.point.clone().add(sample.offset);
        let middle=sample.point.clone().addScaledVector(sample.offset,.5);

        if(finitePoint(sample.cavityInner)&&finitePoint(sample.cavityOuter)){
          middle=sample.cavityInner.clone().add(sample.cavityOuter).multiplyScalar(.5);
        }

        const innerStart=sample.point.clone().addScaledVector(axis,-pad);
        const outerEnd=outer.clone().addScaledVector(axis,pad);
        const depth=outerEnd.clone().sub(innerStart).dot(axis);
        const middleDepth=middle.clone().sub(innerStart).dot(axis);

        if(!(middleDepth>1e-5&&depth-middleDepth>1e-5)){
          rejected.sample++;
          continue;
        }

        middle=innerStart.clone().addScaledVector(axis,middleDepth);

        const allowed=(surface,start,end)=>
          Object.values(surfaceSegments[surface]).some(Boolean)&&
          cutterWithinSelectedSegments(start,end,radius,frame,surfaceSegments[surface]);

        const inner=allowed('inner',innerStart,middle);
        const outside=allowed('outer',middle,outerEnd);

        if(!inner&&!outside){
          rejected.segment++;
          continue;
        }

        const start=inner?innerStart:middle;
        const end=outside?outerEnd:middle;

        if(guards.some(guard=>A.cylinderHitsGuard(start,end,radius+margin,guard))){
          rejected.guard++;
          continue;
        }

        accepted.push({
          start,end,middle,
          surface:inner&&outside?'both':inner?'inner':'outer',
          hasVoid:finitePoint(sample.cavityInner)&&finitePoint(sample.cavityOuter)&&
            sample.cavityInner.distanceToSquared(sample.cavityOuter)>1e-8,
          region:candidate.region,
          segment:segmentForPoint(start.clone().add(end).multiplyScalar(.5),frame)
        });
      }

      if(!accepted.length){
        throw Error(
          'Нет места для отверстий в выбранных сегментах. Уменьшите диаметр, шаг или отступ от границ. '+
          `Отклонено: сегменты — ${rejected.segment}, границы — ${rejected.boundary}, `+
          `защитные зоны — ${rejected.guard}, шаг — ${rejected.spacing}, поверхность — ${rejected.sample}.`
        );
      }

      return {
        mode:'perforation',
        size:size(),
        shell:pack(fastex.results.whole),
        enabled:{clasp:false,spring:false},
        params:fastex.configuration||{},
        slots:[],
        rebuildClosure:false,
        coverage:'whole',
        holeSide:side,
        segments:{...segments},
        surfaceSegments,
        web,
        segmentFrame:{
          center:frame.center.toArray(),
          front:frame.front.toArray(),
          right:frame.right.toArray()
        },
        guards:rawGuards,
        guardClearance,
        expectedSourceVolume:fastex.results.whole.materialVolume,
        candidateStats:{
          total:rawCandidates.length,
          eligible:candidates.length,
          selected:accepted.length,
          rejected,
          limit
        },
        cutters:accepted.map(cutter=>({
          start:cutter.start.toArray(),
          end:cutter.end.toArray(),
          middle:cutter.middle.toArray(),
          surface:cutter.surface,
          hasVoid:cutter.hasVoid,
          radius,
          quality,
          region:cutter.region,
          segment:cutter.segment
        }))
      };
    }finally{
      query.dispose();
    }
  }

  async function togglePerforation(){
    if(S.operation==='perforation'){
      A.cancelOperation?.();
      A.updateControls?.();
      A.status?.('Перфорация отменена.');
      return;
    }

    if(busy()||S.arcsDirty||S.timer)return;

    if(S.perforationData){
      A.invalidatePerf?.(true);
      A.report?.();
      return;
    }

    if(!S.fastexData)return;

    if(!Object.values(selectedSegments()).some(Boolean)){
      A.status?.('Выберите хотя бы один сегмент круга для перфорации.','error');
      return;
    }

    stopPreview();
    S.operation='perforation';
    S.operationRevision=(S.operationRevision||0)+1;

    const token=S.operationRevision;
    const sourceFastex=S.fastexData;
    const sourceSolid=S.solidData;
    const sourceRevision=S.revision;
    let committed=false;

    A.updateControls?.();
    progressUI('perf',{value:0,text:'Подготовка перфорации выбранных сегментов…'});
    A.status?.('Подготовка перфорации выбранных сегментов…');

    try{
      await pause();
      const payload=await preparePerforation(token);
      if(token!==S.operationRevision)throw cancelled();

      const raw=await runWorker(payload,token,'perforation');

      if(
        token!==S.operationRevision||sourceFastex!==S.fastexData||
        sourceSolid!==S.solidData||sourceRevision!==S.revision
      ){
        throw cancelled();
      }

      const source=sourceFastex.results.whole;
      const data=A.unpackResult(raw.mesh,source);

      S.perforationData={
        results:{whole:data},
        total:raw.holes,
        side:payload.holeSide,
        coverage:'whole',
        segments:{...payload.segments},
        surfaceSegments:payload.surfaceSegments,
        surfaceCounts:raw.stats?.perforation?.surfaceCounts||{},
        segmentFrame:payload.segmentFrame,
        segmentCounts:raw.stats?.perforation?.segmentCounts||{},
        regionCounts:raw.stats?.perforation?.regionCounts||{upper:0,lower:0},
        candidateStats:payload.candidateStats,
        geometryStats:raw.stats,
        rejected:raw.stats?.perforation?.rejected||null,
        removedVolume:Math.max(
          0,
          (raw.sourceVolume??source.materialVolume)-data.materialVolume
        )
      };

      committed=true;
      A.refreshGeometry?.();
      A.report?.();

      const names={inner:'внутренняя стенка',outer:'наружная стенка',both:'обе стенки'};
      const counts=S.perforationData.regionCounts;
      const segmentCounts=S.perforationData.segmentCounts;
      const rejected=S.perforationData.rejected;
      const skipped=rejected?Object.values(rejected).reduce((sum,n)=>sum+n,0):0;
      const segmentLines=segmentDefinitions
        .filter(item=>payload.segments[item.key])
        .map(item=>`${item.label}: ${segmentCounts[item.key]||0}.`);

      A.status?.(
        `Перфорация готова. Отверстий: ${raw.holes}.`+
        `\nВерх: ${counts.upper}. Низ: ${counts.lower}.`+
        `\nСторона: ${names[payload.holeSide]}.`+
        '\n'+surfaceReport(payload.surfaceSegments,S.perforationData.surfaceCounts)+
        `\n${segmentLines.join('\n')}`+
        (payload.candidateStats.limit>0?`\nЛимит отверстий: ${payload.candidateStats.limit}.`:'')+
        (skipped?`\nНебезопасных или пустых отверстий пропущено: ${skipped}.`:''),
        'success'
      );
    }catch(error){
      if(committed){
        S.perforationData=null;
        try{A.refreshGeometry?.();}catch{}
      }

      if(token===S.operationRevision&&error.name!=='AbortError'){
        A.status?.(
          'Перфорация: '+(error.message||String(error))+'\nПредыдущая модель сохранена.',
          'error'
        );
      }
    }finally{
      if(token===S.operationRevision){
        S.operation='';
        if($('perfProgress'))$('perfProgress').hidden=true;
        A.updateControls?.();
        A.hint?.(A.markHint?.()||'');
      }
    }
  }

  function placementFrames(){
    return S.solidData?prepare({clasp:true,spring:false}).frames:[];
  }

  function showPlacementMarkers(frames){
    A.clearMarkers?.();
    if(!S.overlay||!frames?.length)return;

    const group=new THREE.Group();

    for(const item of frames){
      const mesh=new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(.8,size()*.005),12,8),
        new THREE.MeshBasicMaterial({color:item.color,depthTest:false})
      );
      mesh.position.copy(item.point);
      mesh.renderOrder=25;
      group.add(mesh);
    }

    S.overlay.add(group);
    S.markerGroup=group;
    A.applyHelmetFit?.();
    A.updatePreview?.();
  }

  function updateClosureControls(){
    if(P.disposed)return;

    const isBusy=busy()||!!S.operation;
    const active=installed();
    const available=!!S.solidData&&!S.arcsDirty&&!S.timer;

    for(const [id] of definitions){
      if($(id))$(id).disabled=isBusy;
      if($(id+'Number'))$(id+'Number').disabled=isBusy;
    }

    for(const item of surfaceFields){
      if($(item.id))$(item.id).disabled=isBusy;
      if($(item.id+'Number'))$(item.id+'Number').disabled=isBusy;
      if($(item.id+'Toggle'))$(item.id+'Toggle').disabled=isBusy;
    }

    for(const surface of surfaces){
      for(const action of ['All','None']){
        const button=$('holeSegments'+action+surface.suffix);
        if(button)button.disabled=isBusy;
      }
    }

    syncSegmentControls();

    for(const [id,key,name] of [
      ['closureInstallClasp','clasp','застёжку'],
      ['closureInstallSpring','spring','пружину']
    ]){
      const button=$(id);
      if(!button)continue;
      button.disabled=isBusy||!available;
      button.textContent=(active[key]?'Убрать ':'Врезать ')+name;
      button.classList.toggle('built',active[key]);
    }

    if(!available&&(P.group||P.running||P.timer!==null||P.attempted)){
      clearClosurePreview();
    }

    scheduleClosurePreview();

    if($('fastex')){
      $('fastex').textContent=S.operation==='fastex'
        ?'Отменить вычисление'
        :active.clasp&&active.spring?'Убрать застёжку и пружину':'Врезать оба элемента';
    }

    if(S.operation!=='fastex'&&S.fastexData&&$('fastexInfo')){
      $('fastexInfo').textContent=
        'Застёжка: '+(active.clasp?'врезана':'нет')+
        '. Пружина: '+(active.spring?'врезана только в верхний элемент':'нет')+'.';
    }

    if(S.operation!=='perforation'&&S.perforationData&&$('perfInfo')){
      const names={inner:'внутренняя',outer:'наружная',both:'обе стороны'};
      const counts=S.perforationData.regionCounts;
      const segments=S.perforationData.segments;
      const segmentCounts=S.perforationData.segmentCounts;

      $('perfInfo').textContent=
        `Отверстий: ${S.perforationData.total}. `+
        `Сторона: ${names[S.perforationData.side||'outer']}.`+
        (counts?`\nВерх: ${counts.upper}. Низ: ${counts.lower}.`:'')+
        (S.perforationData.surfaceSegments?
          '\n'+surfaceReport(S.perforationData.surfaceSegments,S.perforationData.surfaceCounts):'')+
        (segments?'\n'+segmentDefinitions
          .filter(item=>segments[item.key])
          .map(item=>`${segmentNames[item.key]}: ${segmentCounts?.[item.key]||0}.`)
          .join('\n'):'');
    }
  }

  const restorers=[];

  function wrap(name,make){
    const original=A[name];
    const wrapped=make(original);
    A[name]=wrapped;

    restorers.push(()=>{
      if(A[name]===wrapped)A[name]=original;
    });
  }

  wrap('applyHelmetFit',original=>function(...args){
    const result=original?.apply(this,args);
    if(!P.disposed)applyPreviewFit();
    return result;
  });

  wrap('updateClipping',original=>function(...args){
    const result=original?.apply(this,args);
    if(!P.disposed)appearance();
    return result;
  });

  for(const name of ['invalidateSplit','invalidateSolid']){
    wrap(name,original=>function(...args){
      if(!P.disposed){
        clearClosurePreview();
        boundaryCache=null;
      }

      return original?.apply(this,args);
    });
  }

  const closureParameterIds=new Set(definitions.map(d=>d[0]));

  function invalidateSegmentPerforation(){
    if(!S.perforationData)return;

    A.invalidatePerf?.(true);

    if(S.perforationData){
      S.perforationData=null;
      A.refreshGeometry?.();
    }

    A.report?.();
  }

  wrap('parameterChanged',original=>function(id,...args){
    if(segmentIds.has(id)){
      if(P.disposed||busy()||S.operation)return;
      syncSegmentControls();
      invalidateSegmentPerforation();
      A.updateControls?.();
      updateClosureControls();
      return;
    }

    if(!closureParameterIds.has(id))return original?.call(this,id,...args);
    if(P.disposed||busy())return;

    clearClosurePreview();
    const result=original?.call(this,id,...args);
    scheduleClosurePreview();
    updateClosureControls();
    return result;
  });

  const bind=(id,event,handler)=>{
    $(id)?.addEventListener(event,handler,{signal});
  };

  function setSegments(surface,enabled){
    if(P.disposed||busy()||S.operation)return;

    for(const item of surfaceFields){
      if(item.surface!==surface)continue;
      $(item.id).value=enabled?'1':'0';
      $(item.id+'Number').value=enabled?'1':'0';
    }

    syncSegmentControls();
    invalidateSegmentPerforation();
    A.updateControls?.();
    updateClosureControls();
  }

  for(const item of surfaceFields){
    bind(item.id+'Toggle','change',()=>{
      if(P.disposed||busy()||S.operation){
        syncSegmentControls();
        return;
      }

      const enabled=!!$(item.id+'Toggle').checked;
      $(item.id).value=enabled?'1':'0';
      $(item.id+'Number').value=enabled?'1':'0';
      A.parameterChanged?.(item.id);
    });

    bind(item.id,'change',()=>A.parameterChanged?.(item.id));
  }

  for(const surface of surfaces){
    bind('holeSegmentsAll'+surface.suffix,'click',()=>setSegments(surface.key,true));
    bind('holeSegmentsNone'+surface.suffix,'click',()=>setSegments(surface.key,false));
  }

  bind('closureInstallClasp','click',()=>void togglePart('clasp'));
  bind('closureInstallSpring','click',()=>void togglePart('spring'));

  bind('closurePreviewThrough','change',appearance);
  bind('closurePreviewPocket','change',appearance);

  P.dispose=()=>{
    if(P.disposed)return;
    clearClosurePreview();
    P.disposed=true;
    controller.abort();
    for(const [node,[display,priority]] of legacySideStyles){
      if(display)node.style.setProperty('display',display,priority);
      else node.style.removeProperty('display');
    }
    for(const restore of restorers.reverse())restore();
  };

  window.addEventListener('beforeunload',P.dispose,{signal});
  updateClosureControls();

  return {
    closureConfiguration:configuration,
    fastexConfiguration:configuration,
    prepareClosure:prepare,
    prepareFastex:prepare,
    placementFrames,
    showPlacementMarkers,
    runWorker,
    toggleFastex,
    togglePerforation,
    openCurveSampler,
    canonicalCurve,
    regionForPoint,
    selectedSegments,
    selectedSurfaceSegments,
    segmentFrame,
    segmentForPoint,
    perforationCandidates,
    spatiallyOrderedCandidates,
    preparePerforation,
    updateClosureControls,
    buildClosurePreview,
    clearClosurePreview,
    scheduleClosurePreview,
    applyPreviewFit
  };
}

function closureWorkerMain(){
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const cross=(a,b)=>[
    a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],
    a[0]*b[1]-a[1]*b[0]
  ];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const magnitude=a=>Math.hypot(...a);
  const edgeKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
  const progress=(value,text)=>self.postMessage({type:'progress',value,text});

  const segmentDefinitions=[
    {key:'backRight',front:-1,right:1},
    {key:'backLeft',front:-1,right:-1},
    {key:'frontRight',front:1,right:1},
    {key:'frontLeft',front:1,right:-1}
  ];

  self.onmessage=async event=>{
    const {job,jsURL,wasmURL}=event.data;
    const live=new Set();

    function T(object){
      if(object&&typeof object.delete==='function')live.add(object);
      return object;
    }

    function release(object){
      if(object&&live.delete(object))object.delete();
    }

    function sweep(keep){
      const saved=new Set(keep.filter(Boolean));

      for(const object of [...live]){
        if(!saved.has(object))release(object);
      }
    }

    function validateSegmentFrame(){
      if(
        !['inner','outer','both'].includes(job.holeSide)||
        !['inner','outer'].every(surface=>segmentDefinitions.every(item=>
          typeof job.surfaceSegments?.[surface]?.[item.key]==='boolean'
        ))||
        !['inner','outer'].some(surface=>
          (job.holeSide==='both'||job.holeSide===surface)&&
          segmentDefinitions.some(item=>job.surfaceSegments[surface][item.key])
        )
      ){
        throw Error('Не выбраны допустимые сегменты перфорации.');
      }

      const frame=job.segmentFrame;

      if(
        !frame||
        ![frame.center,frame.front,frame.right].every(
          vector=>vector&&vector.length===3&&Array.from(vector).every(Number.isFinite)
        )||
        Math.abs(magnitude(frame.front)-1)>1e-6||
        Math.abs(magnitude(frame.right)-1)>1e-6||
        Math.abs(dot(frame.front,frame.right))>1e-6||
        Math.abs(frame.front[2])>1e-6||
        Math.abs(frame.right[2])>1e-6
      ){
        throw Error('Некорректная система координат сегментов перфорации.');
      }
    }

    function halfAllowedBySegments(cutter,mask){
      if(!segmentDefinitions.some(item=>mask[item.key]))return false;
      if(segmentDefinitions.every(item=>mask[item.key]))return true;

      const frame=job.segmentFrame;
      const a=sub(cutter.start,frame.center);
      const b=sub(cutter.end,frame.center);
      const axis=sub(cutter.end,cutter.start);
      const length=magnitude(axis);

      if(!(length>0))return false;
      for(let i=0;i<3;i++)axis[i]/=length;

      const frontRadius=cutter.radius*Math.sqrt(
        Math.max(0,1-dot(frame.front,axis)**2)
      );
      const rightRadius=cutter.radius*Math.sqrt(
        Math.max(0,1-dot(frame.right,axis)**2)
      );

      const af=dot(frame.front,a);
      const bf=dot(frame.front,b);
      const ar=dot(frame.right,a);
      const br=dot(frame.right,b);
      const epsilon=Math.max(1e-7,job.size*1e-8);

      for(const item of segmentDefinitions){
        if(mask[item.key])continue;

        const frontMaximum=Math.max(item.front*af,item.front*bf)+frontRadius;
        const rightMaximum=Math.max(item.right*ar,item.right*br)+rightRadius;

        if(frontMaximum>-epsilon&&rightMaximum>-epsilon)return false;
      }

      return true;
    }

    function cutterAllowedBySegments(cutter){
      const surface=cutter.surface;
      if(!['inner','outer','both'].includes(surface))return false;
      if(job.holeSide!=='both'&&job.holeSide!==surface)return false;

      if(surface!=='both'){
        return halfAllowedBySegments(cutter,job.surfaceSegments[surface]);
      }

      return halfAllowedBySegments({...cutter,end:cutter.middle},job.surfaceSegments.inner)&&
        halfAllowedBySegments({...cutter,start:cutter.middle},job.surfaceSegments.outer);
    }

    function cutterSegment(cutter){
      if(!job.segmentFrame)return cutter.segment||'frontRight';

      const midpoint=cutter.start.map(
        (n,i)=>(n+cutter.end[i])/2-job.segmentFrame.center[i]
      );

      const front=dot(job.segmentFrame.front,midpoint)>=0;
      const right=dot(job.segmentFrame.right,midpoint)>=0;

      return front
        ?right?'frontRight':'frontLeft'
        :right?'backRight':'backLeft';
    }

    try{
      progress(2,'Загрузка геометрического ядра…');

      const response=await fetch(wasmURL,{credentials:'same-origin'});
      if(!response.ok)throw Error('manifold.wasm: HTTP '+response.status);

      const wasmBinary=new Uint8Array(await response.arrayBuffer());

      if(
        wasmBinary.length<8||
        wasmBinary[0]!==0||wasmBinary[1]!==0x61||
        wasmBinary[2]!==0x73||wasmBinary[3]!==0x6d
      ){
        throw Error('Некорректный WASM.');
      }

      const module=await import(jsURL);
      const wasm=await module.default({
        wasmBinary,
        locateFile:path=>new URL(path,jsURL).href
      });

      wasm.setup();

      const {Manifold:M,Mesh,CrossSection:C}=wasm;
      const U=list=>T(M.union(list));
      const D=(a,...b)=>T(M.difference([a,...b]));
      const I=(a,b)=>T(M.intersection([a,b]));
      const tr=(body,vector)=>T(body.translate(vector));
      const tf=(body,matrix)=>T(body.transform(matrix));

      function check(body,label,allowEmpty=false){
        const status=body.status();
        if(status!=='NoError'&&status!==0)throw Error(label+': '+String(status));
        if(!allowEmpty&&body.isEmpty())throw Error(label+': пустой объём.');
        return body;
      }

      function volumeOf(body,label='Проверка объёма'){
        check(body,label,true);
        if(body.isEmpty())return 0;
        const volume=body.volume();
        if(!Number.isFinite(volume))throw Error(label+': некорректный объём.');
        return Math.abs(volume);
      }

      function box(x0,x1,y0,y1,z0,z1){
        if(
          ![x0,x1,y0,y1,z0,z1].every(Number.isFinite)||
          x1<=x0||y1<=y0||z1<=z0
        ){
          throw Error('Некорректный прямоугольный объём.');
        }

        return tr(T(M.cube([x1-x0,y1-y0,z1-z0])),[x0,y0,z0]);
      }

      function fromMesh(data,label){
        if(
          !data?.positions?.length||!data?.indices?.length||
          data.positions.length%3||data.indices.length%3
        ){
          throw Error('Нет корректной входной сетки: '+label+'.');
        }

        const mesh=T(new Mesh({
          numProp:3,
          vertProperties:new Float64Array(data.positions),
          triVerts:new Uint32Array(data.indices)
        }));

        return check(T(new M(mesh)),label);
      }

      function componentInfo(body){
        check(body,'Проверка связности');
        const parts=body.decompose();
        const volumes=[];
        let count=0;

        try{
          for(const part of parts){
            T(part);
            const volume=part.volume();
            if(!Number.isFinite(volume))throw Error('Некорректный объём компонента.');
            volumes.push(volume);
            if(volume>1e-7)count++;
          }
        }finally{
          for(const part of parts)release(part);
        }

        return {count,volumes};
      }

      function signedVolume(points,faces){
        if(!points.length)return 0;

        const origin=points[0];
        let sum=0;
        let compensation=0;

        for(const [a,b,c] of faces){
          const term=dot(
            sub(points[a],origin),
            cross(sub(points[b],origin),sub(points[c],origin))
          )/6-compensation;

          const next=sum+term;
          compensation=(next-sum)-term;
          sum=next;
        }

        return sum;
      }

      function extractMesh(body){
        check(body,'Извлечение сетки');
        const mesh=body.getMesh();
        const count=mesh.vertProperties.length/mesh.numProp;

        if(
          mesh.numProp<3||!Number.isInteger(count)||
          !mesh.triVerts.length||mesh.triVerts.length%3
        ){
          throw Error('Некорректная итоговая сетка.');
        }

        const parent=new Uint32Array(count);
        for(let i=0;i<count;i++)parent[i]=i;

        function find(i){
          i=Number(i);

          if(!Number.isInteger(i)||i<0||i>=count){
            throw Error('Индекс вне диапазона.');
          }

          let root=i;
          while(parent[root]!==root)root=parent[root];

          while(parent[i]!==i){
            const next=parent[i];
            parent[i]=root;
            i=next;
          }

          return root;
        }

        const from=mesh.mergeFromVert||[];
        const to=mesh.mergeToVert||[];

        if(from.length!==to.length){
          throw Error('Некорректное сшивание сетки.');
        }

        for(let i=0;i<from.length;i++){
          parent[find(from[i])]=find(to[i]);
        }

        const mapping=new Map();
        const points=[];
        const faces=[];

        function register(i){
          const root=find(i);
          if(mapping.has(root))return mapping.get(root);

          const offset=root*mesh.numProp;
          const point=[
            Number(mesh.vertProperties[offset]),
            Number(mesh.vertProperties[offset+1]),
            Number(mesh.vertProperties[offset+2])
          ];

          if(!point.every(Number.isFinite)){
            throw Error('Некорректные координаты результата.');
          }

          const j=points.length;
          points.push(point);
          mapping.set(root,j);
          return j;
        }

        for(let k=0;k<mesh.triVerts.length;k+=3){
          faces.push([
            register(mesh.triVerts[k]),
            register(mesh.triVerts[k+1]),
            register(mesh.triVerts[k+2])
          ]);
        }

        return {points,faces};
      }

      function validateMesh(points,faces,reference,tolerance){
        const edges=new Map();
        const faceKeys=new Set();
        const links=new Map();

        function edge(a,b){
          const key=edgeKey(a,b);
          let item=edges.get(key);
          if(!item)edges.set(key,item={count:0,balance:0});
          item.count++;
          item.balance+=a<b?1:-1;
        }

        function link(vertex,a,b){
          let list=links.get(vertex);
          if(!list)links.set(vertex,list=[]);
          list.push([a,b]);
        }

        for(const [a,b,c] of faces){
          if(a===b||b===c||a===c)throw Error('Повтор вершины грани.');

          const normal=cross(sub(points[b],points[a]),sub(points[c],points[a]));
          const area=magnitude(normal);

          if(!Number.isFinite(area)||area===0){
            throw Error('Вырожденная грань после округления координат.');
          }

          const key=[a,b,c].sort((x,y)=>x-y).join(':');
          if(faceKeys.has(key))throw Error('Дублированная грань.');

          faceKeys.add(key);
          edge(a,b);
          edge(b,c);
          edge(c,a);
          link(a,b,c);
          link(b,c,a);
          link(c,a,b);
        }

        let boundaryEdges=0;
        let crowdedEdges=0;
        let orientationEdges=0;

        for(const item of edges.values()){
          if(item.count===1)boundaryEdges++;
          else if(item.count>2)crowdedEdges++;
          else if(item.balance!==0)orientationEdges++;
        }

        if(boundaryEdges||crowdedEdges||orientationEdges){
          throw Error(
            'Итоговая сетка не замкнута или неверно ориентирована. '+
            `Открытых рёбер: ${boundaryEdges}; `+
            `рёбер с более чем двумя гранями: ${crowdedEdges}; `+
            `рёбер с неверной ориентацией: ${orientationEdges}.`
          );
        }

        for(const pairs of links.values()){
          const adjacency=new Map();

          const connect=(a,b)=>{
            if(!adjacency.has(a))adjacency.set(a,new Set());
            adjacency.get(a).add(b);
          };

          for(const [a,b] of pairs){
            connect(a,b);
            connect(b,a);
          }

          if(pairs.length!==adjacency.size){
            throw Error('Неманифолдная вершина.');
          }

          for(const neighbors of adjacency.values()){
            if(neighbors.size!==2){
              throw Error('Нарушена окрестность вершины.');
            }
          }

          const visited=new Set();
          const stack=[adjacency.keys().next().value];

          while(stack.length){
            const current=stack.pop();
            if(visited.has(current))continue;
            visited.add(current);

            for(const next of adjacency.get(current)){
              if(!visited.has(next))stack.push(next);
            }
          }

          if(visited.size!==adjacency.size){
            throw Error('Несвязная окрестность вершины.');
          }
        }

        const volume=signedVolume(points,faces);

        if(!Number.isFinite(volume)||volume<=0||Math.abs(volume-reference)>tolerance){
          throw Error('Не согласуется объём итоговой сетки.');
        }

        return volume;
      }

      function repairQuantizedMesh(input,maxMovement){
        const points=input.points.map(point=>point.map(Math.fround));
        let faces=input.faces.map(face=>face.slice());
        const maxSquared=maxMovement*maxMovement;

        for(let pass=0;pass<256;pass++){
          const bad=[];

          for(let i=0;i<faces.length;i++){
            const [a,b,c]=faces[i];

            if(
              a===b||b===c||a===c||
              magnitude(cross(sub(points[b],points[a]),sub(points[c],points[a])))===0
            ){
              bad.push(i);
            }
          }

          if(!bad.length)return {points,faces};

          const neighbors=new Map();
          const edgeFaces=new Map();

          function add(a,b,faceIndex){
            if(!neighbors.has(a))neighbors.set(a,new Set());
            neighbors.get(a).add(b);

            const key=edgeKey(a,b);
            if(!edgeFaces.has(key))edgeFaces.set(key,[]);
            edgeFaces.get(key).push(faceIndex);
          }

          for(let i=0;i<faces.length;i++){
            const [a,b,c]=faces[i];
            add(a,b,i);
            add(b,c,i);
            add(c,a,i);
            add(b,a,i);
            add(c,b,i);
            add(a,c,i);
          }

          const candidates=new Map();

          for(const faceIndex of bad){
            const [a,b,c]=faces[faceIndex];

            for(const [u,v] of [[a,b],[b,c],[c,a]]){
              if(u===v)continue;
              const delta=sub(points[u],points[v]);
              const distance=dot(delta,delta);

              if(distance<=maxSquared){
                candidates.set(edgeKey(u,v),{u,v,distance});
              }
            }
          }

          const sorted=[...candidates.values()].sort((a,b)=>a.distance-b.distance);
          let collapsed=false;

          for(const candidate of sorted){
            for(const [keep,remove] of [
              [candidate.u,candidate.v],
              [candidate.v,candidate.u]
            ]){
              const incident=[...new Set(edgeFaces.get(edgeKey(keep,remove))||[])];
              if(incident.length!==2)continue;

              const opposite=new Set();

              for(const i of incident){
                for(const v of faces[i]){
                  if(v!==keep&&v!==remove)opposite.add(v);
                }
              }

              if(opposite.size!==2)continue;

              const common=[...(neighbors.get(keep)||[])]
                .filter(v=>neighbors.get(remove)?.has(v));

              if(common.length!==2||common.some(v=>!opposite.has(v)))continue;

              let valid=true;

              for(const face of faces){
                if(!face.includes(remove)||face.includes(keep))continue;

                const replaced=face.map(v=>v===remove?keep:v);
                const oldNormal=cross(
                  sub(points[face[1]],points[face[0]]),
                  sub(points[face[2]],points[face[0]])
                );
                const newNormal=cross(
                  sub(points[replaced[1]],points[replaced[0]]),
                  sub(points[replaced[2]],points[replaced[0]])
                );

                if(
                  magnitude(newNormal)===0||
                  magnitude(oldNormal)>0&&dot(oldNormal,newNormal)<=0
                ){
                  valid=false;
                  break;
                }
              }

              if(!valid)continue;

              const trial=[];

              for(const face of faces){
                const replaced=face.map(v=>v===remove?keep:v);
                if(new Set(replaced).size===3)trial.push(replaced);
              }

              faces=trial;
              collapsed=true;
              break;
            }

            if(collapsed)break;
          }

          if(!collapsed){
            throw Error('Не удалось безопасно устранить микрограни.');
          }
        }

        throw Error('Превышен лимит коррекции микрограней.');
      }

      function serialize(body){
        check(body,'Итоговая сетка');
        const reference=body.volume();

        if(!Number.isFinite(reference)||reference<=0){
          throw Error('Некорректный объём результата.');
        }

        const tolerance=Math.max(.01,reference*2e-4);
        let lastError=null;

        function prepare(candidate,repairTolerance){
          check(candidate,'Подготовка итоговой сетки');

          if(Math.abs(candidate.volume()-reference)>tolerance){
            throw Error('Изменение объёма превышает допуск.');
          }

          const extracted=extractMesh(candidate);
          let usable={
            points:extracted.points.map(point=>point.map(Math.fround)),
            faces:extracted.faces
          };

          try{
            validateMesh(usable.points,usable.faces,reference,tolerance);
          }catch(error){
            if(!(repairTolerance>0))throw error;
            usable=repairQuantizedMesh(extracted,repairTolerance);
          }

          const volume=validateMesh(usable.points,usable.faces,reference,tolerance);
          const mapping=new Map();
          const positions=[];
          const indices=[];

          for(const face of usable.faces){
            for(const i of face){
              if(!mapping.has(i)){
                mapping.set(i,positions.length/3);
                positions.push(...usable.points[i]);
              }

              indices.push(mapping.get(i));
            }
          }

          return {
            positions:new Float64Array(positions),
            indices:new Uint32Array(indices),
            volume
          };
        }

        try{
          return prepare(body,.005);
        }catch(error){
          lastError=error;
        }

        for(const epsilon of [
          .00002,.00005,.0001,.00025,.0005,
          .001,.002,.005,.01,.02
        ]){
          let candidate=null;

          try{
            if(typeof body.setTolerance==='function'){
              candidate=T(body.setTolerance(epsilon));
            }else if(typeof body.simplify==='function'){
              candidate=T(body.simplify(epsilon));
            }else{
              break;
            }

            if(typeof candidate.simplify==='function'){
              candidate=T(candidate.simplify(epsilon));
            }

            return prepare(candidate,Math.max(.005,epsilon));
          }catch(error){
            lastError=error;
          }finally{
            if(candidate&&candidate!==body)release(candidate);
          }
        }

        throw Error(
          'Не удалось подготовить замкнутую STL-сетку. '+
          (lastError?.message||'Неизвестная ошибка.')
        );
      }

      function rawMesh(body,kind){
        check(body,'Предпросмотр '+kind,true);
        if(body.isEmpty())return null;
        const mesh=extractMesh(body);

        return {
          kind,
          positions:new Float64Array(mesh.points.flat()),
          indices:new Uint32Array(mesh.faces.flat())
        };
      }

      function polyhedron(points,faces){
        const triangles=[];

        for(const face of faces){
          for(let i=1;i+1<face.length;i++){
            triangles.push([face[0],face[i],face[i+1]]);
          }
        }

        if(signedVolume(points,triangles)<0){
          for(const face of triangles){
            [face[1],face[2]]=[face[2],face[1]];
          }
        }

        return fromMesh({
          positions:new Float64Array(points.flat()),
          indices:new Uint32Array(triangles.flat())
        },'Криволинейный слой');
      }

      function roundedRect(width,height,radius){
        const r=Math.min(radius,width/2-.001,height/2-.001);
        if(!(r>0))throw Error('Некорректный радиус профиля.');

        const points=[];
        const segments=16;

        for(const [x,y,start] of [
          [width/2-r,height/2-r,0],
          [-width/2+r,height/2-r,90],
          [-width/2+r,-height/2+r,180],
          [width/2-r,-height/2+r,270]
        ]){
          for(let i=0;i<=segments;i++){
            const angle=(start+i*90/segments)*Math.PI/180;
            points.push([x+r*Math.cos(angle),y+r*Math.sin(angle)]);
          }
        }

        return T(new C([points]));
      }

      function capsule(y0,y1,radius){
        const points=[];
        const segments=20;

        for(let i=0;i<=segments;i++){
          const angle=i*Math.PI/segments;
          points.push([radius*Math.cos(angle),y1+radius*Math.sin(angle)]);
        }

        for(let i=0;i<=segments;i++){
          const angle=Math.PI+i*Math.PI/segments;
          points.push([radius*Math.cos(angle),y0+radius*Math.sin(angle)]);
        }

        return T(new C([points]));
      }

      function makeMechanism(p){
        const sx=p.outerWidth/2+2;
        const sy=p.outerHeight/2+2;

        if(sx*sx+sy*sy>=p.radius*p.radius){
          throw Error('Увеличьте радиус изгиба застёжки.');
        }

        const nx=Math.min(80,Math.max(20,Math.ceil(p.outerWidth*.8)));
        const ny=Math.min(80,Math.max(20,Math.ceil(p.outerHeight*.8)));
        const n=(nx+1)*(ny+1);
        const idx=(i,j)=>j*(nx+1)+i;

        function localSag(x,y){
          return -(x*x+y*y)/(p.radius*(
            1+Math.sqrt(1-(x*x+y*y)/(p.radius*p.radius))
          ));
        }

        function band(lo,hi){
          const points=[];
          const faces=[];

          for(const level of [hi,lo]){
            for(let j=0;j<=ny;j++){
              for(let i=0;i<=nx;i++){
                const x=-sx+2*sx*i/nx;
                const y=-sy+2*sy*j/ny;
                points.push([x,y,level+localSag(x,y)]);
              }
            }
          }

          for(let j=0;j<ny;j++){
            for(let i=0;i<nx;i++){
              faces.push(
                [idx(i,j),idx(i+1,j),idx(i+1,j+1)],
                [idx(i,j),idx(i+1,j+1),idx(i,j+1)],
                [n+idx(i,j),n+idx(i+1,j+1),n+idx(i+1,j)],
                [n+idx(i,j),n+idx(i,j+1),n+idx(i+1,j+1)]
              );
            }
          }

          const perimeter=[];
          for(let i=0;i<=nx;i++)perimeter.push(idx(i,0));
          for(let j=1;j<=ny;j++)perimeter.push(idx(nx,j));
          for(let i=nx-1;i>=0;i--)perimeter.push(idx(i,ny));
          for(let j=ny-1;j>=1;j--)perimeter.push(idx(0,j));

          for(let i=0;i<perimeter.length;i++){
            const a=perimeter[i];
            const b=perimeter[(i+1)%perimeter.length];
            faces.push([a,n+a,n+b,b]);
          }

          return polyhedron(points,faces);
        }

        function layer(profile,lo,hi){
          const far=job.size*8;
          const prism=tr(T(M.extrude(profile,2*far)),[0,0,-far]);
          return check(I(prism,band(lo,hi)),'Слой застёжки');
        }

        const bottom=-p.depth-p.floor;
        const outer=roundedRect(p.outerWidth,p.outerHeight,p.cornerRadius);
        const pocket=roundedRect(
          p.pocketWidth,p.pocketHeight,Math.max(.2,p.cornerRadius-p.wall)
        );
        const ring=T(C.difference([outer,pocket]));

        const stemProfile=roundedRect(
          p.stemWidth,
          p.stemHeight,
          Math.min(
            Math.min(p.stemWidth,p.stemHeight)*p.roundness,
            p.stemWidth/2-.001,
            p.stemHeight/2-.001
          )
        );

        let headProfile=roundedRect(
          p.headWidth,
          p.headHeight,
          Math.min(
            Math.min(p.headWidth,p.headHeight)*p.headRoundness,
            p.headWidth/2-.001,
            p.headHeight/2-.001
          )
        );

        if(p.headNotchDepth>0){
          const notchDepth=p.headHeight*p.headNotchDepth;
          const notchRadius=Math.min(p.headWidth*p.release/2,p.headWidth*.275);
          const start=p.headHeight/2-notchDepth+notchRadius;
          const end=p.headHeight/2+notchRadius+2;

          headProfile=T(C.difference([
            headProfile,
            capsule(start,end,notchRadius),
            capsule(-end,-start,notchRadius)
          ]));
        }

        const body=check(U([
          layer(outer,bottom,-p.depth),
          layer(ring,-p.depth-.05,p.rimTop),
          layer(stemProfile,-p.depth-.05,.05),
          layer(headProfile,0,p.head)
        ]),'Застёжка');

        return {
          body,
          recess:layer(outer,bottom+.06,Math.max(p.head,p.rimTop)+20),
          mounting:layer(outer,bottom-job.size,bottom+.16)
        };
      }

      function makeCutters(){
        const p=job.params||{};
        const far=job.size*8;
        const result={slit:null,springs:[],protected:null};

        if(job.enabled?.clasp){
          result.slit=tf(box(
            job.coordinate-job.gap/2,
            job.coordinate+job.gap/2,
            p.side>0?0:-far,
            p.side>0?far:0,
            -far,far
          ),job.constructionMatrix);
        }

        if(job.enabled?.spring){
          result.protected=job.springProtected
            ?fromMesh(job.springProtected,'Защищённый шейный элемент')
            :null;

          const centerZ=job.constructionMatrix[14];

          for(const slot of job.slots||[]){
            const rawLimit=job.springHeightLimits?.[slot.column];
            const heightLimit=typeof rawLimit==='number'&&Number.isFinite(rawLimit)
              ?rawLimit:-Infinity;
            const z0=Math.max(slot.z0,heightLimit);
            const z1=slot.z1;

            if(!Number.isFinite(z0)||!Number.isFinite(z1)||z1-z0<=.05)continue;

            result.springs.push(check(tf(box(
              slot.coordinate-p.springWidth/2,
              slot.coordinate+p.springWidth/2,
              p.side>0?-far:0,
              p.side>0?0:far,
              z0-centerZ,
              z1-centerZ
            ),job.constructionMatrix),'Инструмент пружины'));
          }
        }

        return result;
      }

      function cylinder(cutter){
        if(
          !cutter?.start||!cutter?.end||
          cutter.start.length!==3||cutter.end.length!==3||
          !Array.from(cutter.start).every(Number.isFinite)||
          !Array.from(cutter.end).every(Number.isFinite)||
          !Number.isFinite(cutter.radius)||cutter.radius<=0||
          !Number.isInteger(cutter.quality)||cutter.quality<3
        ){
          throw Error('Некорректный инструмент отверстия.');
        }

        const Z=sub(cutter.end,cutter.start);
        const height=magnitude(Z);
        if(!(height>0))throw Error('Некорректный инструмент отверстия.');

        for(let i=0;i<3;i++)Z[i]/=height;

        const X=cross(Math.abs(Z[2])<.9?[0,0,1]:[0,1,0],Z);
        const length=magnitude(X);
        for(let i=0;i<3;i++)X[i]/=length;

        const Y=cross(Z,X);

        return tf(
          T(M.cylinder(height,cutter.radius,cutter.radius,cutter.quality,false)),
          [...X,0,...Y,0,...Z,0,...cutter.start,1]
        );
      }

      function guardExpansion(matrix,clearance){
        const x=[matrix[0],matrix[1],matrix[2]];
        const y=[matrix[4],matrix[5],matrix[6]];
        const z=[matrix[8],matrix[9],matrix[10]];
        const yz=cross(y,z);
        const zx=cross(z,x);
        const xy=cross(x,y);
        const determinant=dot(x,yz);

        if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-15){
          throw Error('Некорректная матрица защитной зоны.');
        }

        return [magnitude(yz),magnitude(zx),magnitude(xy)]
          .map(n=>clearance*n/Math.abs(determinant));
      }

      function makeGuard(item,clearance=0){
        if(
          !item?.matrix||item.matrix.length!==16||
          !item.min||item.min.length!==3||
          !item.max||item.max.length!==3||
          !Array.from(item.matrix).every(Number.isFinite)||
          !Array.from(item.min).every(Number.isFinite)||
          !Array.from(item.max).every(Number.isFinite)||
          item.min.some((n,i)=>n>=item.max[i])||
          Math.abs(item.matrix[3])>1e-10||
          Math.abs(item.matrix[7])>1e-10||
          Math.abs(item.matrix[11])>1e-10||
          Math.abs(item.matrix[15]-1)>1e-10
        ){
          throw Error('Некорректная защитная зона.');
        }

        const expansion=guardExpansion(item.matrix,clearance);

        return check(tf(box(
          item.min[0]-expansion[0],
          item.max[0]+expansion[0],
          item.min[1]-expansion[1],
          item.max[1]+expansion[1],
          item.min[2]-expansion[2],
          item.max[2]+expansion[2]
        ),item.matrix),'Защитная зона');
      }

      if(!['preview','closure','perforation'].includes(job.mode)){
        throw Error('Неизвестный режим вычисления.');
      }

      if(job.mode==='perforation')validateSegmentFrame();

      const original=fromMesh(job.shell,'Исходная база');
      const originalComponents=componentInfo(original);
      const tools=makeCutters();

      let mechanism=null;
      let recess=null;
      let mounting=null;

      if(job.enabled?.clasp){
        progress(10,'Построение застёжки…');

        const local=makeMechanism(job.params);
        mechanism=check(tf(local.body,job.claspMatrix),'Застёжка в заданном положении');

        const far=job.size*8;
        const claspSide=tf(box(
          -far,far,
          job.params.side>0?0:-far,
          job.params.side>0?far:0,
          -far,far
        ),job.constructionMatrix);

        recess=check(I(tf(local.recess,job.claspMatrix),claspSide),'Карман');
        mounting=check(I(tf(local.mounting,job.claspMatrix),claspSide),'Монтажная область');
      }

      if(job.mode==='preview'){
        const parts=[];
        const warnings=[];

        if(mechanism){
          for(const part of [
            rawMesh(D(mechanism,tools.slit),'mechanism'),
            rawMesh(D(I(original,recess),mechanism),'pocket'),
            rawMesh(I(original,tools.slit),'slit')
          ]){
            if(part)parts.push(part);
          }
        }

        if(job.enabled?.spring){
          if(tools.springs.length){
            const springTools=check(U(tools.springs),'Инструменты пружины');

            if(tools.protected){
              const overlap=check(
                I(springTools,tools.protected),
                'Проверка высоты пружины',
                true
              );

              if(Math.abs(overlap.volume())>.0001){
                throw Error(
                  'Прорези пересекают шейный элемент. Не удалось безопасно определить нижнюю границу.'
                );
              }
            }

            const removed=rawMesh(I(original,springTools),'spring');

            if(removed){
              parts.push(removed);
            }else{
              warnings.push('Прорези не пересекают материал верхнего элемента.');
            }
          }else{
            warnings.push('Прорези не пересекают материал верхнего элемента.');
          }
        }

        self.postMessage({
          type:'done',
          result:{parts,warnings}
        },parts.flatMap(part=>[part.positions.buffer,part.indices.buffer]));
        return;
      }

      let body=original;

      if(job.enabled?.clasp){
        progress(30,'Врезка застёжки и кармана…');

        const support=fromMesh(job.support,'Монтажный слой');
        const skin=fromMesh(job.skin,'Защитная стенка');
        const intrusion=check(I(mechanism,skin),'Проверка глубины',true);

        if(Math.abs(intrusion.volume())>.001){
          throw Error(
            'Застёжка пересекает внутреннюю стенку. Увеличьте смещение наружу или уменьшите заглубление.'
          );
        }

        const fill=check(I(support,mounting),'Основание застёжки');
        const pocket=check(D(recess,skin),'Защищённый карман',true);

        body=check(U([
          pocket.isEmpty()?body:D(body,pocket),
          fill,
          mechanism
        ]),'Врезанная застёжка');

        body=check(D(body,tools.slit),'Раскрываемая прорезь');
      }

      let springRemovedVolume=0;

      if(job.enabled?.spring){
        progress(55,'Вырезание пружины только в верхнем элементе…');

        if(!tools.springs.length){
          throw Error('Нет участков прорезей верхнего элемента.');
        }

        const before=body.volume();
        const protectedBefore=tools.protected
          ?check(I(body,tools.protected),'Шейный элемент до врезки',true)
          :null;

        for(let offset=0;offset<tools.springs.length;offset+=8){
          body=check(
            D(body,...tools.springs.slice(offset,offset+8)),
            'Прорези пружины'
          );

          progress(
            55+Math.round(25*Math.min(offset+8,tools.springs.length)/tools.springs.length),
            'Вырезание прорезей: '+Math.min(offset+8,tools.springs.length)+
            ' / '+tools.springs.length+'.'
          );
        }

        const after=body.volume();
        const tolerance=Math.max(.0001,Math.abs(before)*1e-8);

        if(!Number.isFinite(after)||after<=0||after>before+tolerance){
          throw Error('Некорректный объём после вычитания прорезей.');
        }

        springRemovedVolume=before-after;

        if(springRemovedVolume<=tolerance){
          throw Error('Прорези не удаляют материал верхнего элемента.');
        }

        if(protectedBefore){
          const missing=check(
            D(protectedBefore,body),
            'Сохранность шейного элемента',
            true
          );

          const protectedTolerance=Math.max(
            .0001,Math.abs(protectedBefore.volume())*1e-7
          );

          if(Math.abs(missing.volume())>protectedTolerance){
            throw Error('Врезка затрагивает шейный элемент. Операция отменена.');
          }
        }
      }

      const constructedComponents=componentInfo(body);

      if(
        job.mode!=='perforation'&&
        constructedComponents.count>Math.max(1,originalComponents.count)
      ){
        throw Error(
          'После врезки появились отделённые части. Проверьте крепление застёжки и перемычки пружины.'
        );
      }

      const stats={
        enabled:job.enabled,
        componentVolumes:constructedComponents.volumes,
        springSegments:job.slots?.length||0,
        springUpperOnly:!!job.enabled?.spring,
        springRemovedVolume,
        springHeightLimits:job.springHeightLimits||null,
        springBridgeHeight:job.params?.springBridgeHeight??null,
        springPatternOffset:job.params?.springPatternOffset??null,
        outwardOffset:job.params?.offset??null,
        pocketHeight:job.params?.pocketHeight??null,
        outerWidth:job.params?.outerWidth??null,
        outerHeight:job.params?.outerHeight??null,
        headWidth:job.params?.headWidth??null,
        headHeight:job.params?.headHeight??null,
        stemWidth:job.params?.stemWidth??null,
        stemHeight:job.params?.stemHeight??null,
        cornerRadius:job.params?.cornerRadius??null,
        headCornerRadius:job.params?.headCornerRadius??null,
        rebuiltBeforePerforation:false
      };

      sweep([body]);

      let holes=0;
      let sourceVolume=null;
      let mesh=null;

      if(job.mode==='perforation'){
        sourceVolume=body.volume();

        const limit=job.candidateStats?.limit;
        const web=job.web;

        if(
          !Array.isArray(job.cutters)||!job.cutters.length||
          !Number.isInteger(limit)||limit<1||limit>1000||
          !Number.isFinite(web)||web<0||
          !Number.isFinite(job.size)||job.size<=0
        ){
          throw Error('Некорректные параметры перфорации.');
        }

        const clearance=Math.max(.02,job.guardClearance||0,job.size*1e-5);
        const guards=job.guards||[];
        const safetyGuard=guards.length
          ?check(U(guards.map(item=>makeGuard(item,clearance))),'Расширенные защитные зоны')
          :null;

        const guardTests=guards.map(item=>{
          const m=item.matrix;
          const x=[m[0],m[1],m[2]];
          const y=[m[4],m[5],m[6]];
          const z=[m[8],m[9],m[10]];
          const rows=[cross(y,z),cross(z,x),cross(x,y)];
          const det=dot(x,rows[0]);
          const expansion=guardExpansion(m,clearance+1e-8);

          return {
            origin:[m[12],m[13],m[14]],
            rows:rows.map(row=>row.map(n=>n/det)),
            min:item.min.map((n,i)=>n-expansion[i]),
            max:item.max.map((n,i)=>n+expansion[i])
          };
        });

        const tolerance=Math.max(1e-7,sourceVolume*1e-12);
        const baselineComponents=originalComponents.volumes.filter(v=>v>0).length;
        const kept=[];
        const rejected={segment:0,guard:0,spacing:0,disconnected:0,emptyCut:0,mesh:0};
        const regionCounts={upper:0,lower:0};
        const surfaceCounts={inner:0,outer:0};
        const segmentCounts={backRight:0,backLeft:0,frontRight:0,frontLeft:0};
        let lastFailure='';
        let attempted=0;
        let lastProgress=-Infinity;

        function snapshot(points,faces){
          const vertexKeys=new Map();
          const triangles=new Map();

          function vertexKey(i){
            if(vertexKeys.has(i))return vertexKeys.get(i);

            const point=points[i];
            if(!point||!point.every(Number.isFinite)){
              throw Error('Некорректная вершина сетки.');
            }

            const key=point.join(',');

            vertexKeys.set(i,key);
            return key;
          }

          for(const face of faces){
            const [a,b,c]=face.map(vertexKey);
            const id=a<=b&&a<=c
              ?a+';'+b+';'+c
              :b<=c?b+';'+c+';'+a:c+';'+a+';'+b;

            if(triangles.has(id))throw Error('Дублированный треугольник сетки.');
            triangles.set(id,face);
          }

          return {points,faces,triangles};
        }

        function triangleTouchesGuard(points,test){
          let polygon=points.map(point=>{
            const relative=sub(point,test.origin);
            return test.rows.map(row=>dot(row,relative));
          });

          for(let axis=0;axis<3;axis++){
            for(const side of [-1,1]){
              const bound=side>0?test.min[axis]:test.max[axis];
              const next=[];

              for(let i=0;i<polygon.length;i++){
                const a=polygon[i];
                const b=polygon[(i+1)%polygon.length];
                const da=side*(a[axis]-bound);
                const db=side*(b[axis]-bound);

                if(da>=0)next.push(a);
                if((da>=0)!==(db>=0)){
                  const t=da/(da-db);
                  next.push(a.map((n,j)=>n+t*(b[j]-n)));
                }
              }

              if(!next.length)return false;
              polygon=next;
            }
          }

          return true;
        }

        function validateLocalChange(before,after,cutter){
          const direction=sub(cutter.end,cutter.start);
          const length=magnitude(direction);
          const axis=direction.map(n=>n/length);
          const padding=Math.max(2,Math.min(16,cutter.radius+2));
          const r2=(cutter.radius+padding)**2;

          function allowed(point){
            const delta=sub(point,cutter.start);
            const z=dot(delta,axis);

            if(z< -padding||z>length+padding)return false;

            const radial=delta.map((n,i)=>n-z*axis[i]);
            return dot(radial,radial)<=r2;
          }

          function changes(left,right){
            let count=0;

            for(const [key,face] of left.triangles){
              if(right.triangles.has(key))continue;

              const points=face.map(i=>left.points[i]);

              if(!points.every(allowed)){
                throw Error('Изменены треугольники за пределами локальной области.');
              }

              if(guardTests.some(test=>triangleTouchesGuard(points,test))){
                throw Error('Изменённый треугольник касается защитной зоны.');
              }

              count++;
            }

            return count;
          }

          if(!changes(before,after)||!changes(after,before)){
            throw Error('Нет различимого выреза в сетке.');
          }
        }

        function cutDistanceSquared(a,b){
          const u=sub(a.end,a.start);
          const v=sub(b.end,b.start);
          const uu=dot(u,u);
          const vv=dot(v,v);

          function toSegment(point,start,axis,axisSquared){
            const delta=sub(point,start);
            const t=Math.max(0,Math.min(1,dot(delta,axis)/axisSquared));
            const d=delta.map((n,i)=>n-t*axis[i]);
            return dot(d,d);
          }

          let best=Math.min(
            toSegment(a.start,b.start,v,vv),
            toSegment(a.end,b.start,v,vv),
            toSegment(b.start,a.start,u,uu),
            toSegment(b.end,a.start,u,uu)
          );

          const w=sub(b.start,a.start);
          const normal=cross(u,v);
          const divisor=dot(normal,normal);

          if(divisor>0){
            const s=dot(cross(w,v),normal)/divisor;
            const t=dot(cross(w,u),normal)/divisor;
            if(s>=0&&s<=1&&t>=0&&t<=1){
              const d=dot(w,normal);
              best=Math.min(best,d*d/divisor);
            }
          }

          return best;
        }

        function capTouchesMaterial(cutter){
          if(cutter.surface==='both'||!cutter.hasVoid)return false;

          const axis=sub(cutter.end,cutter.start);
          const length=magnitude(axis);
          const cap=cutter.surface==='inner'?cutter.end:cutter.start;
          const halfThickness=Math.max(.002,job.size*1e-6);
          const offset=axis.map(n=>n*halfThickness/length);

          const probe=cylinder({
            ...cutter,
            start:cap.map((n,i)=>n-offset[i]),
            end:cap.map((n,i)=>n+offset[i])
          });

          return !check(I(body,probe),'Проверка торца в полости',true).isEmpty();
        }

        function wireMesh(result){
          const positions=[];
          const indices=[];
          const used=new Map();

          for(const face of result.faces){
            for(const index of face){
              if(!used.has(index)){
                used.set(index,positions.length/3);
                positions.push(...result.points[index]);
              }
              indices.push(used.get(index));
            }
          }

          return {
            positions:new Float64Array(positions),
            indices:new Uint32Array(indices),
            volume:result.volume
          };
        }

        function validTool(cutter){
          if(!cutter||![cutter.start,cutter.middle,cutter.end].every(p=>
            p?.length===3&&Array.from(p).every(Number.isFinite)
          ))return false;

          if(!Number.isFinite(cutter.radius)||cutter.radius<=0||cutter.radius>60||
            !Number.isInteger(cutter.quality)||cutter.quality<12||cutter.quality>256){
            return false;
          }

          if(magnitude(sub(cutter.end,cutter.start))<=1e-5)return false;
          return cutter.surface!=='both'||(
            magnitude(sub(cutter.middle,cutter.start))>1e-5&&
            magnitude(sub(cutter.end,cutter.middle))>1e-5
          );
        }

        const initial=extractMesh(body);
        let verified=snapshot(initial.points,initial.faces);
        verified.volume=validateMesh(
          verified.points,verified.faces,sourceVolume,Math.max(.01,sourceVolume*2e-4)
        );
        sweep([body,safetyGuard]);

        function attempt(cutter){
          if(!validTool(cutter)||!cutterAllowedBySegments(cutter))return 'segment';

          if(kept.some(other=>{
            const distance=cutter.radius+other.radius+web;
            return cutDistanceSquared(cutter,other)<distance*distance;
          }))return 'spacing';

          const tool=check(cylinder(cutter),'Инструмент отверстия');

          if(safetyGuard&&
            !check(I(tool,safetyGuard),'Проверка защитного зазора',true).isEmpty()){
            return 'guard';
          }

          if(capTouchesMaterial(cutter))return 'guard';

          const trial=check(D(body,tool),'Пробное отверстие',true);
          if(trial.isEmpty())return 'disconnected';

          const reference=trial.volume();
          if(!Number.isFinite(reference)||reference<=0)return 'mesh';

          const removed=body.volume()-reference;
          if(removed< -tolerance)return 'mesh';
          if(removed<=tolerance)return 'emptyCut';

          const components=componentInfo(trial);
          if(components.volumes.filter(v=>v>0).length!==baselineComponents){
            return 'disconnected';
          }

          const extracted=extractMesh(trial);
          const next=snapshot(extracted.points,extracted.faces);
          validateLocalChange(verified,next,cutter);
          next.volume=validateMesh(
            next.points,next.faces,reference,Math.max(.01,reference*2e-4)
          );

          if(verified.volume-next.volume<=tolerance)return 'emptyCut';

          const rounded=next.points.map(point=>point.map(Math.fround));
          if(rounded.some((point,i)=>point.some((n,j)=>n!==next.points[i][j]))){
            snapshot(rounded,next.faces);
            validateMesh(rounded,next.faces,reference,Math.max(.01,reference*2e-4));
          }

          const region=cutter.region==='lower'?'lower':'upper';
          const segment=cutterSegment(cutter);

          body=trial;
          verified=next;
          kept.push(cutter);
          holes++;
          regionCounts[region]++;
          segmentCounts[segment]++;
          if(cutter.surface!=='outer')surfaceCounts.inner++;
          if(cutter.surface!=='inner')surfaceCounts.outer++;

          return null;
        }

        for(const cutter of job.cutters){
          if(holes>=limit)break;
          attempted++;

          try{
            const reason=attempt(cutter);
            if(reason)rejected[reason]++;
          }catch(error){
            rejected.mesh++;
            lastFailure=error?.message||String(error);
          }finally{
            sweep([body,safetyGuard]);
          }

          const now=performance.now();

          if(now-lastProgress>=60||holes===limit||attempted===job.cutters.length){
            lastProgress=now;
            progress(
              22+Math.round(68*Math.max(holes/limit,attempted/job.cutters.length)),
              `Проверено: ${attempted} / ${job.cutters.length}. Построено: ${holes} / ${limit}.`
            );
          }
        }

        if(!holes){
          throw Error(
            'Не удалось построить ни одного отверстия. '+
            `Сегменты: ${rejected.segment}. Защитные ограничения: ${rejected.guard}. `+
            `Шаг: ${rejected.spacing}. Связность: ${rejected.disconnected}. `+
            `Нет выреза: ${rejected.emptyCut}. Сетка: ${rejected.mesh}.`+
            (lastFailure?' Последняя ошибка: '+lastFailure:'')
          );
        }

        progress(94,'Запись проверенной сетки…');

        mesh=wireMesh(verified);
        stats.perforation={
          side:job.holeSide,
          coverage:'whole',
          segments:job.segments,
          surfaceSegments:job.surfaceSegments,
          surfaceCounts,
          segmentFrame:job.segmentFrame,
          segmentCounts,
          requestedHoles:limit,
          attemptedCandidates:attempted,
          acceptedHoles:holes,
          regionCounts,
          rejected,
          candidateStats:job.candidateStats,
          sourceVolume,
          resultVolume:mesh.volume,
          componentVolumes:componentInfo(body).volumes,
          guardClearance:clearance
        };

        sweep([body]);
      }else{
        progress(94,'Сшивание микрограней и проверка STL-сетки…');
        mesh=serialize(body);
      }

      self.postMessage({
        type:'done',
        result:{mesh,stats,holes,sourceVolume}
      },[mesh.positions.buffer,mesh.indices.buffer]);
    }catch(error){
      self.postMessage({
        type:'error',
        message:error?.message||String(error)
      });
    }finally{
      for(const object of [...live]){
        try{object.delete();}catch{}
      }

      live.clear();
    }
  };
}