import {STLExporter} from 'three/addons/exporters/STLExporter.js';

export function initPreprint(app){
  const {THREE,$,state:S,api:A,scene,camera,controls,root}=app;
  const {V,clamp,rad}=app.utils;

  const P={
    active:false,
    group:null,
    helmetGroup:null,
    guideGroup:null,
    boxes:[],
    selectedId:null,
    nextId:1,
    snapshot:[],
    geometryRevision:0,
    baseShift:0,
    maxHeight:0,
    originalRootVisible:true,
    syncing:false,
    worker:null,
    sourceBounds:null,
    sourceHeight:0,
    ring:null,
    trimmed:null,
    useRing:false,
    ringLevel:46.1,
    ringHeight:15,
    ringInitialized:true,
    pendingBoxes:null,
    trimDepth:1,
    preferredTarget:'whole',
    requestedActive:false,
    disposed:false
  };

  S.preprint=P;

  $('preprintActions')?.remove();
  $('preprintSection')?.remove();
  $('stlSaveBar')?.remove();

  const panel=document.createElement('section');
  panel.id='preprintActions';
  panel.setAttribute('aria-label','Предпечатная подготовка');

  panel.innerHTML=`
    <details id="preprintSection" class="section">
      <summary>Подготовка шлема к печати</summary>
      <div class="content">
        <div id="printTrimDepthFields"></div>
        <label class="toggle">
          <input id="printEnabled" type="checkbox">
          Включить подготовку к печати
        </label>
        <button id="printFlip" type="button" class="full">
          Отверстием вниз · подрезать 1 мм
        </button>
      </div>
    </details>

    <details id="printRingSection" class="section">
      <summary>Тестовое кольцо для примерки</summary>
      <div class="content">
        <div id="printRingFields"></div>
        <label class="toggle">
          <input id="printRingGuides" type="checkbox">
          Показывать уровни срезов
        </label>
        <button id="printBuildRing" type="button" class="full">
          Создать тестовое кольцо
        </button>
        <div class="row">
          <button id="printShowWhole" type="button">Показать весь шлем</button>
          <button id="printShowRing" type="button">Показать кольцо</button>
          <button id="printDeleteRing" type="button">Удалить тестовое кольцо</button>
        </div>
        <p id="printRingInfo" class="note"></p>
      </div>
    </details>

    <details id="printSupportSection" class="section">
      <summary>Печатная площадка и поддержки</summary>
      <div class="content">
        <div class="row">
          <button id="printCreateBox" type="button">Добавить короб</button>
          <button id="printDuplicateBox" type="button">Копировать короб</button>
        </div>

        <div id="printBoxesEditor" hidden>
          <label class="select-label" for="printBoxSelect">Короб поддержки</label>
          <select id="printBoxSelect"></select>

          <label class="toggle">
            <input id="printBoxEnabled" type="checkbox" checked>
            Включить этот короб
          </label>

          <div id="printBoxFields"></div>

          <button id="printTrimSelected" type="button" class="full">
            Подрезать выбранный короб
          </button>

          <button id="printDeleteBox" type="button" class="compact-reset">
            Удалить выбранный короб
          </button>
        </div>

        <button id="printTrim" type="button" class="full">
          Подрезать все включённые короба
        </button>
      </div>
    </details>

    <div class="file-actions">
      <button id="printReset" type="button">Вернуться к моделированию</button>
    </div>

    <progress id="printProgress" max="100" value="0" hidden></progress>
    <p id="printInfo" class="note" role="status" aria-live="polite" hidden></p>
  `;

  const anchor=$('calculationSection');

  if(anchor){
    anchor.before(panel);
  }else{
    document.querySelector('aside .scroll')?.appendChild(panel);
  }

  for(const [section,button,symbol] of [
    ['preprintSection','printFlip','▱'],
    ['printRingSection','printBuildRing','◯'],
    ['printSupportSection','printTrim','▥']
  ]){
    app.ui?.actionPanel?.($(section),$(button),symbol);
  }

  app.ui?.addIcon?.($('printReset'),'↶');

  const boxDefinitions=[
    ['printBoxWidth','Размер X',2,600,.5,'width'],
    ['printBoxDepth','Размер Y',2,600,.5,'depth'],
    ['printBoxHeight','Максимальная высота: 0 — авто',0,600,.5,'heightLimit'],
    ['printBoxX','Положение X',-1000,1000,.5,'x'],
    ['printBoxY','Положение Y',-1000,1000,.5,'y'],
    ['printBoxWall','Толщина стенки',.2,10,.05,'wall'],
    ['printContactGap','Зазор по вертикали',0,2,.05,'contactGap'],
    ['printSampleStep','Шаг подрезки',.2,2,.1,'sampleStep']
  ];

  const ringDefinitions=[
    ['printRingLevel','Уровень нижнего среза',0,1000,.1,'ringLevel'],
    ['printRingHeight','Высота кольца',.5,1000,.1,'ringHeight']
  ];

  const trimDepthDefinition=[
    'printTrimDepth',
    'Длина подрезки',
    1,
    5,
    .1,
    'trimDepth'
  ];

  function createField(parent,definition){
    const [id,label,min,max,step]=definition;
    const element=document.createElement('div');
    element.className='param';

    element.innerHTML=`
      <div class="param-head">
        <label for="${id}Number">${label}</label>
        <span class="value">
          <input
            id="${id}Number"
            type="number"
            min="${min}"
            max="${max}"
            step="${step}"
            value="${min}"
            aria-label="${label}"
          >
          <span>мм</span>
        </span>
      </div>
      <input
        id="${id}"
        type="range"
        min="${min}"
        max="${max}"
        step="${step}"
        value="${min}"
        aria-label="${label}"
      >
    `;

    $(parent).appendChild(element);
  }

  for(const definition of boxDefinitions){
    createField('printBoxFields',definition);
  }

  for(const definition of ringDefinitions){
    createField('printRingFields',definition);
  }

  createField('printTrimDepthFields',trimDepthDefinition);

  function selectedBox(){
    return P.boxes.find(box=>box.id===P.selectedId)||null;
  }

  function enabledBoxes(){
    return P.boxes.filter(box=>box.enabled);
  }

  function snap(value,min,max,step){
    return Number(clamp(
      min+Math.round((clamp(value,min,max)-min)/step)*step,
      min,
      max
    ).toFixed(6));
  }

  function fitMatrix(){
    return A.helmetFitMatrix?.()||new THREE.Matrix4();
  }

  function sourceSnapshot(){
    return [
      S.model,
      A.currentSolid(),
      S.meshData,
      ...fitMatrix().elements
    ];
  }

  function sameSnapshot(a,b){
    return a.length===b.length&&
      a.every((item,index)=>item===b[index]);
  }

  function createGroup(){
    if(P.group)return;

    P.group=new THREE.Group();
    P.group.name='preprint-layout';
    scene.add(P.group);
  }

  function fittedSourceBounds(){
    const data=A.currentSolid();

    if(!data?.points?.length)return null;

    const bounds=new THREE.Box3();
    const matrix=fitMatrix();

    for(const point of data.points){
      bounds.expandByPoint(
        point.clone().applyMatrix4(matrix)
      );
    }

    if(bounds.isEmpty())return null;

    const height=bounds.max.z-bounds.min.z;

    return Number.isFinite(height)&&height>0
      ?bounds
      :null;
  }

  function syncTrimDepthFields(){
    for(const suffix of ['','Number']){
      $(trimDepthDefinition[0]+suffix).value=
        String(P.trimDepth);
    }
  }

  function syncRingFields(){
    const heightMaximum=P.sourceHeight>=.5
      ?Math.max(.5,Math.floor(P.sourceHeight*10)/10)
      :1000;

    const levelMaximum=P.sourceHeight>=.5
      ?Math.max(
        0,
        Math.floor(
          (P.sourceHeight-P.ringHeight)*10
        )/10
      )
      :1000;

    for(const [id,,,,,key] of ringDefinitions){
      const maximum=key==='ringHeight'
        ?heightMaximum
        :levelMaximum;

      for(const suffix of ['','Number']){
        const field=$(id+suffix);

        field.max=String(maximum);
        field.value=String(P[key]);
      }
    }
  }

  function refreshSourceBounds(){
    P.sourceBounds=fittedSourceBounds();

    P.sourceHeight=P.sourceBounds
      ?P.sourceBounds.max.z-P.sourceBounds.min.z
      :0;

    if(P.sourceHeight>=.5){
      const maximum=Math.max(
        .5,
        Math.floor(P.sourceHeight*10)/10
      );

      P.ringHeight=snap(
        P.ringHeight,
        .5,
        maximum,
        .1
      );

      if(!P.ringInitialized){
        P.ringLevel=Math.max(
          0,
          (P.sourceHeight-P.ringHeight)*.45
        );

        P.ringInitialized=true;
      }

      P.ringLevel=snap(
        P.ringLevel,
        0,
        Math.max(
          0,
          Math.floor(
            (P.sourceHeight-P.ringHeight)*10
          )/10
        ),
        .1
      );
    }

    syncRingFields();
  }

  function updateRingInfo(){
    const lines=[];

    if(P.sourceHeight>0){
      lines.push(
        'Высота шлема: '+P.sourceHeight.toFixed(2)+' мм.',
        'Участок от низа: '+
          P.ringLevel.toFixed(1)+' — '+
          (P.ringLevel+P.ringHeight).toFixed(1)+' мм.'
      );
    }else{
      lines.push(
        'Сохранённый уровень: '+P.ringLevel.toFixed(1)+' мм.',
        'Высота кольца: '+P.ringHeight.toFixed(1)+' мм.'
      );
    }

    if(P.ring){
      lines.push(
        'Кольцо готово. Оба среза закрыты.',
        'Объём: '+(P.ring.volume/1000).toFixed(2)+' см³.',
        'Материальных частей: '+P.ring.components+'.'
      );
    }else{
      lines.push(
        P.sourceHeight>0
          ?'Кольцо пока не создано.'
          :'Сначала постройте объём шлема.'
      );
    }

    $('printRingInfo').textContent=lines.join('\n');
  }

  function syncFields(){
    const box=selectedBox();

    if(!box)return;

    $('printBoxEnabled').checked=box.enabled;

    for(const [id,,,,,key] of boxDefinitions){
      $(id).value=String(box[key]);
      $(id+'Number').value=String(box[key]);
    }
  }

  function refreshBoxList(){
    const select=$('printBoxSelect');
    select.replaceChildren();

    for(const box of P.boxes){
      const option=document.createElement('option');

      option.value=String(box.id);

      option.textContent='Короб '+box.id+
        (box.enabled?'':' · выключен')+
        (box.ready?' · подрезан':' · заготовка');

      select.appendChild(option);
    }

    if(!selectedBox()){
      P.selectedId=P.boxes[0]?.id??null;
    }

    select.value=P.selectedId===null
      ?''
      :String(P.selectedId);

    $('printBoxesEditor').hidden=!P.boxes.length;

    syncFields();
  }

  function invalidateBox(box){
    A.dispose(box.supportMesh);

    box.supportMesh=null;
    box.ready=false;
    box.volume=0;
    box.preparedRevision=-1;

    if(box.previewGroup){
      box.previewGroup.visible=
        P.active&&box.enabled;
    }
  }

  function invalidateSupports(){
    for(const box of P.boxes){
      invalidateBox(box);
    }

    refreshBoxList();
  }

  function updateInfo(extra=''){
    const lines=[];

    if(P.active){
      lines.push(
        P.useRing
          ?'Подготовка тестового кольца.'
          :'Шлем: отверстие вниз, плоская подрезка '+
            P.trimDepth+' мм.'
      );
    }else if(P.boxes.length||P.requestedActive){
      lines.push(
        'Параметры предпечати сохранены.',
        'Для построения геометрии включите подготовку к печати.'
      );
    }

    if(P.boxes.length||P.active){
      const enabled=enabledBoxes();
      const ready=enabled.filter(box=>box.ready);

      lines.push(
        'Включённых коробов: '+enabled.length+'.',
        'Подрезано: '+ready.length+' / '+enabled.length+'.'
      );

      if(P.active&&enabled.some(box=>!box.ready)){
        lines.push(
          'При сохранении STL короба будут подрезаны автоматически.'
        );
      }

      const box=selectedBox();

      if(box){
        lines.push(
          'Короб '+box.id+': стенка '+box.wall.toFixed(2)+' мм.',
          'Зазор: '+box.contactGap.toFixed(2)+' мм.',
          'Шаг: '+box.sampleStep.toFixed(2)+' мм.'
        );
      }
    }

    if(extra){
      lines.push(extra);
    }

    const field=$('printInfo');
    const message=lines.join('\n');

    if(field.textContent!==message)field.textContent=message;
    field.hidden=!message;
  }

  function disposeRing(){
    P.ring?.geometry.dispose();
    P.ring=null;
  }

  function disposeTrimmed(){
    P.trimmed?.geometry.dispose();
    P.trimmed=null;
  }

  function clearGuides(){
    A.dispose(P.guideGroup);
    P.guideGroup=null;
  }

  function clearHelmetDisplay(){
    A.dispose(P.helmetGroup);
    P.helmetGroup=null;
    clearGuides();
  }

  function updateRingGuides(){
    clearGuides();

    if(
      !P.active||
      P.useRing||
      !P.sourceBounds||
      !$('printRingGuides').checked
    ){
      return;
    }

    createGroup();

    const group=new THREE.Group();
    group.name='test-ring-cut-guides';

    const bounds=P.sourceBounds;
    const size=bounds.getSize(V());
    const center=bounds.getCenter(V());

    const width=Math.max(size.x*1.08,1);
    const depth=Math.max(size.y*1.08,1);

    const lower=bounds.min.z+P.ringLevel;
    const upper=lower+P.ringHeight;

    for(const [z,color] of [
      [lower,0xffbb66],
      [upper,0xff6677]
    ]){
      const worldZ=P.baseShift-z;

      const geometry=new THREE.PlaneGeometry(
        width,
        depth
      );

      geometry.translate(
        center.x,
        -center.y,
        worldZ
      );

      group.add(new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent:true,
          opacity:.09,
          side:THREE.DoubleSide,
          depthWrite:false
        })
      ));

      const line=new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          V(center.x-width/2,-center.y-depth/2,worldZ),
          V(center.x+width/2,-center.y-depth/2,worldZ),
          V(center.x+width/2,-center.y+depth/2,worldZ),
          V(center.x-width/2,-center.y+depth/2,worldZ),
          V(center.x-width/2,-center.y-depth/2,worldZ)
        ]),
        new THREE.LineBasicMaterial({
          color,
          transparent:true,
          opacity:.95,
          depthTest:false,
          depthWrite:false
        })
      );

      line.renderOrder=30;
      group.add(line);
    }

    P.group.add(group);
    P.guideGroup=group;
  }

  function rebuildHelmet(){
    if(!P.active)return;

    const source=P.useRing
      ?P.ring
      :P.trimmed;

    if(!source?.geometry){
      throw Error('Подготовленная геометрия недоступна.');
    }

    createGroup();

    const group=new THREE.Group();
    let geometry=source.geometry.clone();

    try{
      geometry.clearGroups();

      if(P.useRing){
        geometry.applyMatrix4(
          new THREE.Matrix4().makeRotationX(Math.PI)
        );

        geometry.computeBoundingBox();

        P.baseShift=-geometry.boundingBox.min.z;

        geometry.translate(0,0,P.baseShift);
      }else{
        P.baseShift=P.trimmed.baseShift;
      }

      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      geometry.computeVertexNormals();

      const bounds=geometry.boundingBox;

      P.maxHeight=bounds.max.z-bounds.min.z;

      if(
        !Number.isFinite(P.maxHeight)||
        P.maxHeight<=0
      ){
        throw Error(
          'Некорректные габариты подготовленной модели.'
        );
      }

      const mesh=new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          color:P.useRing?0x8bc7ff:0x91ddb2,
          roughness:.65,
          side:THREE.DoubleSide,
          wireframe:$('wireframe').checked
        })
      );

      mesh.name=P.useRing
        ?'print-test-ring'
        :'print-helmet-flat-cut';

      group.add(mesh);
      geometry=null;
    }catch(error){
      geometry?.dispose();
      A.dispose(group);
      throw error;
    }

    A.clearMeasurement?.();
    A.dispose(P.helmetGroup);

    P.helmetGroup=group;

    P.group.add(group);
    P.group.updateMatrixWorld(true);

    ++P.geometryRevision;

    updateRingGuides();
  }

  function packGeometry(geometry,matrix=null){
    const position=geometry.getAttribute('position');

    if(!position?.count){
      throw Error('Нет геометрии для вычисления.');
    }

    const positions=new Float64Array(
      position.count*3
    );

    for(let index=0;index<position.count;index++){
      const point=V().fromBufferAttribute(
        position,
        index
      );

      if(matrix){
        point.applyMatrix4(matrix);
      }

      point.toArray(positions,index*3);
    }

    const indices=geometry.index
      ?new Uint32Array(geometry.index.array)
      :Uint32Array.from(
        {length:position.count},
        (_,index)=>index
      );

    return {positions,indices};
  }

  function packFittedHelmet(flip=false){
    const data=A.currentSolid();

    if(!data){
      throw Error('Сначала постройте объём шлема.');
    }

    const geometry=A.geometryFromData(data);

    try{
      const matrix=flip
        ?new THREE.Matrix4()
          .makeRotationX(Math.PI)
          .multiply(fitMatrix())
        :fitMatrix();

      return packGeometry(geometry,matrix);
    }finally{
      geometry.dispose();
    }
  }

  function packPrintHelmet(){
    const mesh=P.helmetGroup?.children.find(
      object=>object.isMesh
    );

    if(!mesh){
      throw Error('Нет подготовленной модели.');
    }

    mesh.updateWorldMatrix(true,false);

    return packGeometry(
      mesh.geometry,
      mesh.matrixWorld
    );
  }

  function helmetBounds(){
    if(!P.helmetGroup){
      throw Error('Сначала подготовьте модель к печати.');
    }

    P.group.updateMatrixWorld(true);

    const bounds=new THREE.Box3()
      .setFromObject(P.helmetGroup,true);

    if(bounds.isEmpty()){
      throw Error('Нет геометрии модели.');
    }

    return bounds;
  }

  function boxDefaults(){
    const bounds=helmetBounds();
    const size=bounds.getSize(V());
    const center=bounds.getCenter(V());

    return {
      width:snap(size.x*.65,2,600,.5),
      depth:snap(size.y*.65,2,600,.5),
      heightLimit:0,
      x:snap(center.x,-1000,1000,.5),
      y:snap(center.y,-1000,1000,.5),
      wall:.4,
      contactGap:.2,
      sampleStep:.5,
      enabled:true
    };
  }

  function validateBox(box){
    if(
      !box||
      typeof box!=='object'||
      Array.isArray(box)
    ){
      throw Error('Некорректные настройки короба.');
    }

    for(const [,,min,max,,key] of boxDefinitions){
      if(
        typeof box[key]!=='number'||
        !Number.isFinite(box[key])||
        box[key]<min||
        box[key]>max
      ){
        throw Error(
          'Некорректный параметр короба: '+key+'.'
        );
      }
    }

    if(
      typeof box.enabled!=='boolean'||
      box.width<=box.wall*2+.1||
      box.depth<=box.wall*2+.1
    ){
      throw Error(
        'Размеры короба должны превышать две толщины стенки.'
      );
    }
  }

  function boxSettings(box,includeId=true){
    const result={
      enabled:box.enabled
    };

    if(includeId){
      result.id=box.id;
    }

    for(const [,,,,,key] of boxDefinitions){
      result[key]=box[key];
    }

    return result;
  }

  function createBoxState(values,id){
    validateBox(values);

    return {
      ...boxSettings(values,false),
      id,
      revision:0,
      preparedRevision:-1,
      ready:false,
      volume:0,
      previewGroup:null,
      supportMesh:null
    };
  }

  function boxHeight(box){
    return box.heightLimit>0
      ?Math.min(P.maxHeight,box.heightLimit)
      :Math.max(P.maxHeight,.5);
  }

  function wallBoxes(box){
    validateBox(box);

    const x0=box.x-box.width/2;
    const x1=box.x+box.width/2;
    const y0=box.y-box.depth/2;
    const y1=box.y+box.depth/2;

    const t=box.wall;
    const height=boxHeight(box);

    return [
      [x0,x0+t,y0,y1,0,height],
      [x1-t,x1,y0,y1,0,height],
      [x0+t,x1-t,y0,y0+t,0,height],
      [x0+t,x1-t,y1-t,y1,0,height]
    ];
  }

  function drawBox(box){
    if(!P.active)return;

    createGroup();

    const group=new THREE.Group();
    group.name='print-support-preview-'+box.id;

    try{
      for(const [x0,x1,y0,y1,z0,z1] of wallBoxes(box)){
        const geometry=new THREE.BoxGeometry(
          x1-x0,
          y1-y0,
          z1-z0
        );

        geometry.translate(
          (x0+x1)/2,
          (y0+y1)/2,
          (z0+z1)/2
        );

        const selected=box.id===P.selectedId;

        group.add(new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({
            color:selected?0xffc16f:0xe29b66,
            transparent:true,
            opacity:.28,
            roughness:.8,
            side:THREE.DoubleSide,
            depthWrite:false,
            wireframe:$('wireframe').checked
          })
        ));

        group.add(new THREE.LineSegments(
          new THREE.EdgesGeometry(geometry),
          new THREE.LineBasicMaterial({
            color:selected?0xffe4b0:0xd5a474,
            transparent:true,
            opacity:.85
          })
        ));
      }
    }catch(error){
      A.dispose(group);
      throw error;
    }

    A.dispose(box.previewGroup);

    box.previewGroup=group;
    group.visible=box.enabled&&!box.ready;

    P.group.add(group);

    if(box.supportMesh){
      box.supportMesh.visible=
        box.enabled&&box.ready;
    }
  }

  function redrawBoxes(){
    for(const box of P.boxes){
      drawBox(box);
    }
  }

  function addBox(values=null){
    const settings={
      ...boxDefaults(),
      ...(values||{})
    };

    const box=createBoxState(
      settings,
      P.nextId++
    );

    P.boxes.push(box);
    P.selectedId=box.id;

    drawBox(box);
    refreshBoxList();
    updateInfo();
    updatePreprintControls();

    return box;
  }

  function createPrintBox(){
    if(A.busy()||!P.active)return;

    try{
      addBox();

      A.status(
        'Короб поддержки добавлен.',
        'success'
      );
    }catch(error){
      A.status(error.message,'error');
    }
  }

  function duplicatePrintBox(){
    if(A.busy()||!P.active)return;

    const box=selectedBox();

    if(!box)return;

    try{
      addBox(boxSettings(box,false));

      A.status('Короб скопирован.','success');
    }catch(error){
      A.status(error.message,'error');
    }
  }

  function deletePrintBox(){
    if(A.busy())return;

    const box=selectedBox();

    if(!box)return;

    A.dispose(box.previewGroup);
    A.dispose(box.supportMesh);

    P.boxes=P.boxes.filter(
      item=>item!==box
    );

    P.selectedId=P.boxes[0]?.id??null;

    refreshBoxList();

    if(P.active){
      redrawBoxes();
    }

    updateInfo();
    updatePreprintControls();
  }

  function deactivatePreprint(remember=false){
    if(P.active){
      root.visible=P.originalRootVisible;
    }

    P.active=false;

    if(!remember){
      P.requestedActive=false;
    }

    if(P.group){
      P.group.visible=false;
    }

    $('printEnabled').checked=false;

    A.clearMeasurement?.();
    clearGuides();
    updateInfo();
    updatePreprintControls();
  }

  function clearResources(){
    if(P.active){
      root.visible=P.originalRootVisible;
    }

    A.clearMeasurement?.();
    A.dispose(P.group);

    P.group=null;
    P.helmetGroup=null;
    P.guideGroup=null;

    for(const box of P.boxes){
      box.previewGroup=null;
      box.supportMesh=null;
      box.ready=false;
      box.volume=0;
      box.preparedRevision=-1;
    }

    disposeRing();
    disposeTrimmed();

    P.active=false;
    P.useRing=false;
    P.snapshot=[];
    P.baseShift=0;
    P.maxHeight=0;
    P.sourceBounds=null;
    P.sourceHeight=0;

    ++P.geometryRevision;

    $('printEnabled').checked=false;
    $('printProgress').hidden=true;
  }

  function resetPreprint(){
    if(
      ['preprint','preprint-ring','preprint-cut']
        .includes(S.operation)
    ){
      A.cancelOperation();
    }

    clearResources();

    P.boxes=[];
    P.selectedId=null;
    P.nextId=1;

    P.ringLevel=46.1;
    P.ringHeight=15;
    P.ringInitialized=true;

    P.pendingBoxes=null;
    P.trimDepth=1;

    P.preferredTarget='whole';
    P.requestedActive=false;

    S.pendingPreprintSettings=null;

    $('printRingGuides').checked=false;

    refreshBoxList();
    syncTrimDepthFields();
    syncRingFields();
    updateRingInfo();
    updateInfo();
    updatePreprintControls();
  }

  function syncPreprint(){
    if(P.syncing||P.disposed)return;

    P.syncing=true;

    try{
      const hasSolid=
        !!S.model&&
        !!A.currentSolid()&&
        !S.arcsDirty;

      if(!hasSolid){
        if(P.active){
          deactivatePreprint(true);
        }

        if(P.trimmed||P.ring||P.helmetGroup){
          clearHelmetDisplay();
          disposeTrimmed();
          disposeRing();
          invalidateSupports();
        }

        P.snapshot=[];
        P.sourceBounds=null;
        P.sourceHeight=0;

        updateRingInfo();
        updateInfo();
        return;
      }

      const next=sourceSnapshot();

      if(sameSnapshot(next,P.snapshot)){
        if(P.active){
          root.visible=false;
        }

        return;
      }

      const wasActive=P.active;

      if(wasActive){
        deactivatePreprint(true);
      }

      clearHelmetDisplay();
      disposeTrimmed();
      disposeRing();
      invalidateSupports();

      P.snapshot=next;

      refreshSourceBounds();
      updateRingInfo();
      updateInfo();

      if(wasActive){
        A.status(
          'Модель изменена. Повторите подготовку к печати.'
        );
      }
    }finally{
      P.syncing=false;
    }
  }

  function updatePreprintControls(){
    if(P.disposed)return;

    const busy=A.busy();
    const box=selectedBox();
    const enabled=enabledBoxes();

    const hasSolid=
      !!S.model&&
      !!A.currentSolid()&&
      !S.arcsDirty;

    const operating=[
      'preprint',
      'preprint-ring',
      'preprint-cut'
    ].includes(S.operation);

    $('printEnabled').checked=P.active;
    $('printEnabled').disabled=busy||!hasSolid;

    $('printFlip').disabled=
      S.exporting||
      (!!S.operation&&S.operation!=='preprint-cut')||
      !hasSolid;

    $('printFlip').textContent=
      S.operation==='preprint-cut'
        ?'Отменить подрезку'
        :'Отверстием вниз · подрезать '+
          P.trimDepth+' мм';

    $('printFlip').classList.toggle(
      'built',
      P.active&&!P.useRing&&!!P.trimmed
    );

    $(trimDepthDefinition[0]).disabled=busy;
    $(trimDepthDefinition[0]+'Number').disabled=busy;

    $('printCreateBox').disabled=busy||!P.active;
    $('printDuplicateBox').disabled=busy||!P.active||!box;
    $('printDeleteBox').disabled=busy||!box;

    $('printBoxSelect').disabled=
      busy||!P.boxes.length;

    $('printBoxEnabled').disabled=busy||!box;

    $('printTrimSelected').disabled=
      busy||!P.active||!box?.enabled;

    $('printTrim').disabled=
      S.exporting||
      (!!S.operation&&S.operation!=='preprint')||
      !P.active||
      !enabled.length;

    $('printTrim').textContent=
      S.operation==='preprint'
        ?'Отменить подрезку'
        :'Подрезать все включённые короба';

    $('printTrim').classList.toggle(
      'built',
      enabled.length>0&&
      enabled.every(item=>item.ready)
    );

    $('printTrimSelected').classList.toggle(
      'built',
      !!box?.ready
    );

    $('printReset').disabled=
      S.exporting||
      (!!S.operation&&!operating)||
      !P.active;

    for(const [id] of boxDefinitions){
      $(id).disabled=busy||!box;
      $(id+'Number').disabled=busy||!box;
    }

    for(const [id] of ringDefinitions){
      $(id).disabled=busy;
      $(id+'Number').disabled=busy;
    }

    $('printBuildRing').disabled=
      S.exporting||
      (!!S.operation&&S.operation!=='preprint-ring')||
      !hasSolid||
      P.sourceHeight<.5;

    $('printBuildRing').textContent=
      S.operation==='preprint-ring'
        ?'Отменить создание кольца'
        :P.ring
          ?'Пересоздать тестовое кольцо'
          :'Создать тестовое кольцо';

    $('printBuildRing').classList.toggle(
      'built',
      !!P.ring
    );

    $('printShowWhole').disabled=busy||!hasSolid;
    $('printShowRing').disabled=busy||!P.ring;
    $('printDeleteRing').disabled=busy||!P.ring;
    $('printRingGuides').disabled=busy;

    $('printShowWhole').classList.toggle(
      'active',
      P.active&&!P.useRing
    );

    $('printShowRing').classList.toggle(
      'active',
      P.active&&P.useRing
    );

    if($('saveSTLNow')){
      $('saveSTLNow').disabled=busy||!hasSolid;
    }

    if($('export')){
      $('export').disabled=busy||!hasSolid;
    }
  }

  function fitPreprint(){
    if(!P.group||!P.active)return;

    P.group.updateMatrixWorld(true);

    const bounds=new THREE.Box3();

    for(const object of [
      P.helmetGroup,
      ...P.boxes.map(box=>
        box.ready
          ?box.supportMesh
          :box.previewGroup
      )
    ]){
      if(object?.visible){
        bounds.union(
          new THREE.Box3()
            .setFromObject(object,true)
        );
      }
    }

    if(bounds.isEmpty())return;

    const center=bounds.getCenter(V());

    const radius=Math.max(
      bounds.getSize(V()).length()/2,
      1
    );

    const half=rad(camera.fov/2);

    const angle=Math.min(
      half,
      Math.atan(
        Math.tan(half)*camera.aspect
      )
    );

    camera.position.copy(
      V(1,-1,.8)
        .normalize()
        .multiplyScalar(
          radius/Math.sin(angle)*1.15
        )
        .add(center)
    );

    camera.near=Math.max(
      radius/10000,
      .0001
    );

    camera.far=Math.max(
      radius*100,
      1000
    );

    camera.updateProjectionMatrix();

    controls.target.copy(center);
    controls.update();
  }

  function activateTarget(useRing){
    const source=useRing
      ?P.ring
      :P.trimmed;

    if(!source){
      throw Error(
        'Подготовленная геометрия недоступна.'
      );
    }

    if(
      !sameSnapshot(
        source.snapshot,
        sourceSnapshot()
      )
    ){
      throw Error(
        'Модель изменилась. Повторите подготовку.'
      );
    }

    const wasActive=P.active;

    if(!wasActive){
      P.originalRootVisible=root.visible;
    }

    const changed=
      !wasActive||
      P.useRing!==useRing;

    P.active=true;
    P.useRing=useRing;
    P.requestedActive=true;

    P.preferredTarget=useRing
      ?'ring'
      :'whole';

    root.visible=false;

    createGroup();
    P.group.visible=true;

    try{
      if(changed||!P.helmetGroup){
        rebuildHelmet();
        invalidateSupports();
        redrawBoxes();
      }
    }catch(error){
      P.active=false;
      P.group.visible=false;
      root.visible=P.originalRootVisible;
      throw error;
    }

    P.snapshot=sourceSnapshot();

    $('printEnabled').checked=true;

    updateInfo(
      'Плоский нижний срез совмещён со столом.'
    );

    updateRingInfo();
    updatePreprintControls();
    fitPreprint();
  }

  function runGeometryWorker(payload,token){
    const url=URL.createObjectURL(new Blob(
      ['('+preprintWorkerMain.toString()+')();'],
      {type:'text/javascript'}
    ));

    let worker;

    try{
      worker=new Worker(url,{
        type:'module',
        name:'preprint-'+payload.mode
      });
    }catch(error){
      URL.revokeObjectURL(url);
      return Promise.reject(error);
    }

    P.worker=worker;

    return new Promise((resolve,reject)=>{
      let settled=false;

      function finish(error,result){
        if(settled)return;

        settled=true;

        worker.terminate();
        URL.revokeObjectURL(url);

        if(P.worker===worker){
          P.worker=null;
        }

        if(S.workerCancel===cancel){
          S.workerCancel=null;
        }

        if(error){
          reject(error);
        }else{
          resolve(result);
        }
      }

      function cancel(){
        finish(Error('Операция отменена.'));
      }

      S.workerCancel=cancel;

      worker.onmessage=event=>{
        if(token!==S.operationRevision){
          cancel();
          return;
        }

        const message=event.data;

        if(message.type==='progress'){
          $('printProgress').value=message.value;
          const field=$('printInfo');
          field.hidden=!message.text;
          field.textContent=message.text;
        }else if(message.type==='done'){
          finish(null,message.result);
        }else if(message.type==='error'){
          finish(Error(message.message));
        }
      };

      worker.onerror=event=>{
        event.preventDefault();

        finish(Error(
          event.message||
          'Ошибка геометрического Worker.'
        ));
      };

      worker.onmessageerror=()=>{
        finish(Error(
          'Ошибка передачи геометрии.'
        ));
      };

      try{
        worker.postMessage({
          ...payload,

          jsURL:new URL(
            './manifold.js',
            import.meta.url
          ).href,

          wasmURL:new URL(
            './manifold.wasm',
            import.meta.url
          ).href
        },[
          payload.helmet.positions.buffer,
          payload.helmet.indices.buffer
        ]);
      }catch(error){
        finish(error);
      }
    });
  }

  function resultGeometry(result){
    if(
      !result?.positions?.length||
      !result?.indices?.length||
      result.positions.length%3||
      result.indices.length%3||
      !Number.isFinite(result.volume)||
      result.volume<=0
    ){
      throw Error(
        'Получена некорректная геометрия.'
      );
    }

    const positions=new Float32Array(
      result.positions
    );

    const indices=new Uint32Array(
      result.indices
    );

    const count=positions.length/3;

    for(const coordinate of positions){
      if(!Number.isFinite(coordinate)){
        throw Error(
          'Некорректные координаты результата.'
        );
      }
    }

    for(const index of indices){
      if(index>=count){
        throw Error(
          'Некорректные индексы результата.'
        );
      }
    }

    const geometry=new THREE.BufferGeometry();

    try{
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(
          positions,
          3
        )
      );

      geometry.setIndex(
        new THREE.BufferAttribute(
          indices,
          1
        )
      );

      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();

      return geometry;
    }catch(error){
      geometry.dispose();
      throw error;
    }
  }

  async function flipForPrint(){
    if(S.operation==='preprint-cut'){
      A.cancelOperation();
      A.updateControls();
      A.status('Подрезка отменена.');
      return false;
    }

    if(
      A.busy()||
      !A.currentSolid()||
      S.arcsDirty
    ){
      return false;
    }

    syncPreprint();

    if(
      P.trimmed&&
      sameSnapshot(
        P.trimmed.snapshot,
        sourceSnapshot()
      )&&
      P.trimmed.depth===P.trimDepth
    ){
      activateTarget(false);
      return true;
    }

    const snapshot=sourceSnapshot();
    const token=++S.operationRevision;

    S.operation='preprint-cut';

    A.clearClosurePreview?.();
    A.updateControls();

    $('printProgress').hidden=false;
    $('printProgress').value=0;

    A.status(
      'Поворот и плоская подрезка шлема на '+
      P.trimDepth+' мм…'
    );

    let geometry=null;

    try{
      await new Promise(
        resolve=>setTimeout(resolve,20)
      );

      if(token!==S.operationRevision){
        return false;
      }

      const depth=P.trimDepth;

      const result=await runGeometryWorker({
        mode:'cut',
        helmet:packFittedHelmet(true),
        depth
      },token);

      if(
        token!==S.operationRevision||
        !sameSnapshot(
          snapshot,
          sourceSnapshot()
        )
      ){
        return false;
      }

      geometry=resultGeometry(result);

      const shift=
        -geometry.boundingBox.min.z;

      geometry.translate(0,0,shift);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();

      disposeTrimmed();

      P.trimmed={
        geometry,
        volume:result.volume,
        components:result.components,
        snapshot,
        baseShift:shift,
        depth
      };

      geometry=null;

      if(P.active&&!P.useRing){
        rebuildHelmet();
        invalidateSupports();
        redrawBoxes();
      }else{
        activateTarget(false);
      }

      A.status(
        'Шлем повёрнут. Подрезка: '+depth+' мм.\n'+
        'Срез закрыт и совмещён со столом.',
        'success'
      );

      return true;
    }catch(error){
      if(token===S.operationRevision){
        A.status(
          'Предпечать: '+
          (error?.message||String(error)),
          'error'
        );
      }

      return false;
    }finally{
      geometry?.dispose();

      if(token===S.operationRevision){
        S.operation='';

        $('printProgress').hidden=true;

        updateInfo();
        A.updateControls();
        A.hint(A.markHint());

        if(P.active){
          fitPreprint();
        }
      }
    }
  }

  async function changeTrimDepth(input){
    if(
      A.busy()||
      !Number.isFinite(input)
    ){
      syncTrimDepthFields();
      return;
    }

    const depth=snap(input,1,5,.1);

    if(depth===P.trimDepth){
      syncTrimDepthFields();
      return;
    }

    const wasWhole=P.active&&!P.useRing;

    if(wasWhole){
      deactivatePreprint(true);
      clearHelmetDisplay();
      invalidateSupports();
    }

    disposeTrimmed();
    P.trimDepth=depth;

    syncTrimDepthFields();
    updateInfo();
    updatePreprintControls();

    if(wasWhole){
      await flipForPrint();
    }
  }

  async function showPrintTarget(useRing){
    if(
      A.busy()||
      !A.currentSolid()||
      S.arcsDirty
    ){
      return false;
    }

    syncPreprint();

    if(!useRing){
      return flipForPrint();
    }

    if(!P.ring){
      return buildTestRing();
    }

    try{
      activateTarget(true);
      return true;
    }catch(error){
      A.status(
        'Предпечать: '+error.message,
        'error'
      );

      return false;
    }
  }

  async function buildTestRing(){
    if(S.operation==='preprint-ring'){
      A.cancelOperation();
      A.updateControls();
      A.status('Создание кольца отменено.');
      return false;
    }

    if(
      A.busy()||
      !A.currentSolid()||
      S.arcsDirty
    ){
      return false;
    }

    syncPreprint();
    refreshSourceBounds();

    if(
      !P.sourceBounds||
      P.sourceHeight<.5
    ){
      A.status(
        'Недостаточная высота модели.',
        'error'
      );

      return false;
    }

    const lower=
      P.sourceBounds.min.z+
      P.ringLevel;

    const upper=lower+P.ringHeight;

    const snapshot=sourceSnapshot();
    const level=P.ringLevel;
    const height=P.ringHeight;

    const token=++S.operationRevision;

    S.operation='preprint-ring';

    A.clearClosurePreview?.();
    A.updateControls();

    $('printProgress').hidden=false;
    $('printProgress').value=0;

    let geometry=null;

    try{
      const result=await runGeometryWorker({
        mode:'ring',
        helmet:packFittedHelmet(),
        lower,
        upper
      },token);

      if(
        token!==S.operationRevision||
        !sameSnapshot(
          snapshot,
          sourceSnapshot()
        )
      ){
        return false;
      }

      geometry=resultGeometry(result);

      const previous=P.ring;

      P.ring={
        geometry,
        volume:result.volume,
        components:result.components,
        level,
        height,
        lower,
        upper,
        snapshot
      };

      geometry=null;

      previous?.geometry.dispose();

      if(P.active&&P.useRing){
        rebuildHelmet();
        invalidateSupports();
        redrawBoxes();
      }else{
        activateTarget(true);
      }

      A.status(
        'Тестовое кольцо готово. Оба среза закрыты.',
        'success'
      );

      return true;
    }catch(error){
      if(token===S.operationRevision){
        A.status(
          'Тестовое кольцо: '+
          (error?.message||String(error)),
          'error'
        );
      }

      return false;
    }finally{
      geometry?.dispose();

      if(token===S.operationRevision){
        S.operation='';

        $('printProgress').hidden=true;

        updateRingInfo();
        updateInfo();
        A.updateControls();

        if(P.active){
          fitPreprint();
        }
      }
    }
  }

  function deleteTestRing(){
    if(A.busy()||!P.ring)return;

    const wasRing=P.active&&P.useRing;

    if(wasRing){
      deactivatePreprint();
      clearHelmetDisplay();
      invalidateSupports();
    }

    disposeRing();

    P.useRing=false;
    P.preferredTarget='whole';

    if(wasRing&&P.trimmed){
      activateTarget(false);
    }

    updateRingInfo();
    updateInfo();
    updatePreprintControls();

    A.status(
      'Тестовое кольцо удалено.',
      'success'
    );
  }

  function changeRingParameter(key,input){
    if(
      A.busy()||
      !Number.isFinite(input)
    ){
      syncRingFields();
      return;
    }

    syncPreprint();

    const wasRing=P.active&&P.useRing;

    if(wasRing){
      deactivatePreprint();
      clearHelmetDisplay();
      invalidateSupports();
    }

    disposeRing();

    if(key==='ringHeight'){
      const maximum=P.sourceHeight>=.5
        ?Math.max(
          .5,
          Math.floor(P.sourceHeight*10)/10
        )
        :1000;

      P.ringHeight=snap(
        input,
        .5,
        maximum,
        .1
      );
    }else{
      P.ringLevel=input;
    }

    const maximum=P.sourceHeight>=.5
      ?Math.max(
        0,
        Math.floor(
          (P.sourceHeight-P.ringHeight)*10
        )/10
      )
      :1000;

    P.ringLevel=snap(
      P.ringLevel,
      0,
      maximum,
      .1
    );

    P.ringInitialized=true;

    if(wasRing&&P.trimmed){
      activateTarget(false);
    }

    syncRingFields();
    updateRingGuides();
    updateRingInfo();
    updatePreprintControls();
  }

  async function trimPrintBox(selectedOnly=false){
    if(S.operation==='preprint'){
      A.cancelOperation();
      A.updateControls();
      A.status('Подрезка поддержек отменена.');
      return false;
    }

    if(A.busy()||!P.active){
      return false;
    }

    syncPreprint();

    if(!P.active){
      return false;
    }

    const selected=selectedBox();

    const boxes=selectedOnly
      ?selected?.enabled
        ?[selected]
        :[]
      :enabledBoxes();

    if(!boxes.length){
      return true;
    }

    const token=++S.operationRevision;
    const geometryRevision=P.geometryRevision;

    S.operation='preprint';

    A.clearClosurePreview?.();
    A.updateControls();

    $('printProgress').hidden=false;
    $('printProgress').value=0;

    const errors=[];
    let completed=0;

    try{
      const helmet=packPrintHelmet();

      for(const box of boxes){
        if(token!==S.operationRevision){
          return false;
        }

        const revision=box.revision;

        try{
          const result=await runGeometryWorker({
            mode:'support',

            helmet:{
              positions:helmet.positions.slice(),
              indices:helmet.indices.slice()
            },

            walls:wallBoxes(box),
            height:boxHeight(box),
            gap:box.contactGap,
            wall:box.wall,
            sampleStep:box.sampleStep
          },token);

          if(
            token!==S.operationRevision||
            geometryRevision!==P.geometryRevision||
            revision!==box.revision||
            !P.boxes.includes(box)
          ){
            return false;
          }

          const geometry=resultGeometry(result);

          const mesh=new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({
              color:0xffb76d,
              roughness:.8,
              side:THREE.DoubleSide,
              wireframe:$('wireframe').checked
            })
          );

          mesh.name='print-support-'+box.id;

          A.dispose(box.supportMesh);

          box.supportMesh=mesh;
          box.ready=true;
          box.volume=result.volume;
          box.preparedRevision=geometryRevision;

          mesh.visible=box.enabled;
          P.group.add(mesh);

          if(box.previewGroup){
            box.previewGroup.visible=false;
          }

          completed++;
        }catch(error){
          if(token!==S.operationRevision){
            return false;
          }

          errors.push(
            'Короб '+box.id+': '+
            (error?.message||String(error))
          );
        }

        refreshBoxList();
      }

      if(token!==S.operationRevision){
        return false;
      }

      A.status(
        'Подрезано коробов: '+
        completed+' / '+boxes.length+'.'+
        (
          errors.length
            ?'\n'+errors.join('\n')
            :''
        ),
        errors.length?'error':'success'
      );

      return !errors.length;
    }catch(error){
      if(token===S.operationRevision){
        A.status(
          'Поддержки: '+
          (error?.message||String(error)),
          'error'
        );
      }

      return false;
    }finally{
      if(token===S.operationRevision){
        S.operation='';

        $('printProgress').hidden=true;

        updateInfo(errors.join('\n'));
        A.updateControls();
        A.hint(A.markHint());
      }
    }
  }

  async function exportPrintAssembly(){
    if(
      A.busy()||
      !S.model||
      S.arcsDirty
    ){
      return;
    }

    syncPreprint();

    if(!A.currentSolid()){
      A.status(
        'Сначала постройте объём шлема.',
        'error'
      );

      return;
    }

    if(
      P.active&&
      enabledBoxes().some(box=>
        !box.ready||
        box.preparedRevision!==P.geometryRevision
      )
    ){
      const success=await trimPrintBox(false);

      if(
        !success||
        !P.active||
        enabledBoxes().some(box=>
          !box.ready||
          box.preparedRevision!==P.geometryRevision
        )
      ){
        A.status(
          'STL не сохранён: не все поддержки подготовлены.',
          'error'
        );

        return;
      }
    }

    if(A.busy())return;

    const group=new THREE.Group();
    const material=new THREE.MeshBasicMaterial();

    let temporary=null;
    let supports=0;

    S.exporting=true;

    A.updateControls();
    A.hint('Сохранение STL…');

    function addGeometry(source,matrix,name){
      const geometry=A.exportGeometry(
        source,
        matrix
      );

      const mesh=new THREE.Mesh(
        geometry,
        material
      );

      mesh.name=name;
      group.add(mesh);
    }

    function addMesh(mesh){
      mesh.updateWorldMatrix(true,false);

      addGeometry(
        mesh.geometry,
        mesh.matrixWorld,
        mesh.name
      );
    }

    try{
      await new Promise(
        resolve=>setTimeout(resolve,20)
      );

      if(P.active){
        for(const mesh of P.helmetGroup?.children||[]){
          if(mesh.isMesh&&mesh.visible){
            addMesh(mesh);
          }
        }

        for(const box of enabledBoxes()){
          if(
            !box.ready||
            !box.supportMesh||
            box.preparedRevision!==P.geometryRevision
          ){
            throw Error(
              'Не подготовлен короб '+box.id+'.'
            );
          }

          addMesh(box.supportMesh);
          supports++;
        }
      }else if(S.surfaceMesh){
        addMesh(S.surfaceMesh);
      }else{
        temporary=A.geometryFromData(
          A.currentSolid()
        );

        root.updateWorldMatrix(true,false);

        const matrix=root.matrixWorld.clone()
          .multiply(
            S.meshData?.basis||
            S.basis||
            new THREE.Matrix4()
          )
          .multiply(fitMatrix());

        addGeometry(
          temporary,
          matrix,
          'helmet'
        );
      }

      if(!group.children.length){
        throw Error(
          'Нет геометрии для сохранения.'
        );
      }

      group.updateMatrixWorld(true);

      const result=new STLExporter()
        .parse(group,{binary:true});

      const suffix=P.active
        ?P.useRing
          ?'test-ring-print-mm'
          :'helmet-print-flat-cut-'+P.trimDepth+'mm'
        :A.helmetSuffix();

      A.download(
        new Blob(
          [result],
          {type:'application/octet-stream'}
        ),
        S.filename+'-'+suffix+'.stl'
      );

      A.status(
        'STL сохранён.'+
        (
          supports
            ?'\nПоддержек с площадкой: '+
              supports+'.'
            :''
        ),
        'success'
      );
    }catch(error){
      A.status(
        'STL: '+
        (error?.message||String(error)),
        'error'
      );
    }finally{
      temporary?.dispose();

      for(const mesh of group.children){
        mesh.geometry.dispose();
      }

      material.dispose();

      S.exporting=false;

      A.updateControls();
      A.hint(A.markHint());
    }
  }

  function collectPreprintSettings(){
    return {
      version:3,
      trimDepth:P.trimDepth,

      active:P.active||P.requestedActive,

      target:P.active
        ?P.useRing?'ring':'whole'
        :P.preferredTarget,

      ringLevel:P.ringLevel,
      ringHeight:P.ringHeight,
      ringInitialized:P.ringInitialized,

      ringGuides:$('printRingGuides').checked,

      selectedBoxId:P.selectedId,
      nextBoxId:P.nextId,

      boxes:P.boxes.map(
        box=>boxSettings(box)
      )
    };
  }

  function validatePreprintSettings(data){
    if(data===null||data===undefined){
      return null;
    }

    if(
      typeof data!=='object'||
      Array.isArray(data)
    ){
      throw Error(
        'Некорректные настройки предпечати.'
      );
    }

    const version=data.version??1;
    const trimDepth=data.trimDepth??1;

    const active=data.active??false;
    const target=data.target??'whole';

    const ringLevel=data.ringLevel??46.1;
    const ringHeight=data.ringHeight??15;

    const ringInitialized=
      data.ringInitialized??true;

    const ringGuides=data.ringGuides??false;
    const boxes=data.boxes??[];

    if(
      !Number.isInteger(version)||
      version<1||
      version>3||
      !Number.isFinite(trimDepth)||
      trimDepth<1||
      trimDepth>5||
      typeof active!=='boolean'||
      !['whole','ring'].includes(target)||
      !Number.isFinite(ringLevel)||
      ringLevel<0||
      ringLevel>1000||
      !Number.isFinite(ringHeight)||
      ringHeight<.5||
      ringHeight>1000||
      typeof ringInitialized!=='boolean'||
      typeof ringGuides!=='boolean'||
      !Array.isArray(boxes)||
      boxes.length>50
    ){
      throw Error(
        'Некорректные параметры предпечати.'
      );
    }

    const used=new Set();
    let generatedId=1;

    const normalized=boxes.map(box=>{
      validateBox(box);

      let id=box.id;

      if(id===undefined){
        while(used.has(generatedId)){
          generatedId++;
        }

        id=generatedId++;
      }

      if(
        !Number.isSafeInteger(id)||
        id<1||
        id>1000000||
        used.has(id)
      ){
        throw Error(
          'Некорректный идентификатор короба.'
        );
      }

      used.add(id);

      return {
        ...boxSettings(box,false),
        id
      };
    });

    const maximumId=normalized.reduce(
      (maximum,box)=>Math.max(
        maximum,
        box.id
      ),
      0
    );

    const selectedBoxId=
      data.selectedBoxId??
      normalized[0]?.id??
      null;

    if(
      selectedBoxId!==null&&
      (
        !Number.isSafeInteger(selectedBoxId)||
        !used.has(selectedBoxId)
      )
    ){
      throw Error(
        'Некорректный выбранный короб.'
      );
    }

    const nextBoxId=
      data.nextBoxId??
      maximumId+1;

    if(
      !Number.isSafeInteger(nextBoxId)||
      nextBoxId<1||
      nextBoxId>1000001
    ){
      throw Error(
        'Некорректный счётчик коробов.'
      );
    }

    return {
      version:3,
      trimDepth,
      active,
      target,
      ringLevel,
      ringHeight,
      ringInitialized,
      ringGuides,
      selectedBoxId,
      nextBoxId:Math.max(
        maximumId+1,
        nextBoxId
      ),
      boxes:normalized
    };
  }

  function restorePreprintSettings(data){
    const saved=validatePreprintSettings(data);

    if(
      ['preprint','preprint-ring','preprint-cut']
        .includes(S.operation)
    ){
      A.cancelOperation();
    }

    clearResources();

    P.boxes=[];
    P.selectedId=null;
    P.nextId=1;
    P.pendingBoxes=null;

    if(!saved){
      P.ringLevel=46.1;
      P.ringHeight=15;
      P.ringInitialized=true;
      P.trimDepth=1;
      P.preferredTarget='whole';
      P.requestedActive=false;

      $('printRingGuides').checked=false;

      S.pendingPreprintSettings=null;
    }else{
      P.ringLevel=saved.ringLevel;
      P.ringHeight=saved.ringHeight;
      P.ringInitialized=saved.ringInitialized;
      P.trimDepth=saved.trimDepth;

      P.preferredTarget=saved.target;
      P.requestedActive=saved.active;

      P.boxes=saved.boxes.map(box=>
        createBoxState(box,box.id)
      );

      P.selectedId=saved.selectedBoxId;
      P.nextId=saved.nextBoxId;

      $('printRingGuides').checked=
        saved.ringGuides;

      S.pendingPreprintSettings=saved;
    }

    if(
      S.model&&
      A.currentSolid()&&
      !S.arcsDirty
    ){
      P.snapshot=sourceSnapshot();
      refreshSourceBounds();
    }else{
      syncRingFields();
    }

    refreshBoxList();
    syncTrimDepthFields();
    updateRingInfo();
    updateInfo();
    updatePreprintControls();
  }

  async function resumePreprint(){
    if(
      A.busy()||
      !A.currentSolid()||
      S.arcsDirty
    ){
      return false;
    }

    return P.preferredTarget==='ring'
      ?showPrintTarget(true)
      :flipForPrint();
  }

  for(const [id,,min,max,step,key] of boxDefinitions){
    function change(input){
      const box=selectedBox();

      if(
        A.busy()||
        !box||
        !Number.isFinite(input)
      ){
        syncFields();
        return;
      }

      const previous=box[key];

      box[key]=snap(
        input,
        min,
        max,
        step
      );

      try{
        validateBox(box);
      }catch(error){
        box[key]=previous;

        syncFields();
        A.status(error.message,'error');

        return;
      }

      ++box.revision;

      invalidateBox(box);

      if(P.active){
        drawBox(box);
      }

      refreshBoxList();
      updateInfo();
      updatePreprintControls();
    }

    $(id).addEventListener('input',()=>{
      change(Number($(id).value));
    });

    $(id+'Number').addEventListener('change',()=>{
      change($(id+'Number').valueAsNumber);
    });
  }

  for(const [id,,,,,key] of ringDefinitions){
    $(id).addEventListener('input',()=>{
      changeRingParameter(
        key,
        Number($(id).value)
      );
    });

    $(id+'Number').addEventListener('change',()=>{
      changeRingParameter(
        key,
        $(id+'Number').valueAsNumber
      );
    });
  }

  $(trimDepthDefinition[0]).addEventListener('input',()=>{
    changeTrimDepth(
      Number($(trimDepthDefinition[0]).value)
    );
  });

  $(trimDepthDefinition[0]+'Number').addEventListener('change',()=>{
    changeTrimDepth(
      $(trimDepthDefinition[0]+'Number').valueAsNumber
    );
  });

  $('printBoxSelect').onchange=()=>{
    if(A.busy())return;

    P.selectedId=Number(
      $('printBoxSelect').value
    );

    syncFields();

    if(P.active){
      redrawBoxes();
    }

    updateInfo();
    updatePreprintControls();
  };

  $('printBoxEnabled').onchange=()=>{
    const box=selectedBox();

    if(A.busy()||!box){
      syncFields();
      return;
    }

    box.enabled=
      $('printBoxEnabled').checked;

    if(box.previewGroup){
      box.previewGroup.visible=
        P.active&&
        box.enabled&&
        !box.ready;
    }

    if(box.supportMesh){
      box.supportMesh.visible=
        P.active&&
        box.enabled&&
        box.ready;
    }

    refreshBoxList();
    updateInfo();
    updatePreprintControls();
  };

  const originalUpdateControls=A.updateControls;

  A.updateControls=function(...args){
    const result=originalUpdateControls(...args);

    syncPreprint();
    updatePreprintControls();

    return result;
  };

  const originalApplyHelmetFit=A.applyHelmetFit;

  A.applyHelmetFit=function(...args){
    const result=originalApplyHelmetFit?.(...args);

    syncPreprint();
    updatePreprintControls();

    return result;
  };

  const originalFit=A.fit;

  A.fit=function(...args){
    if(P.active){
      fitPreprint();
      return;
    }

    return originalFit(...args);
  };

  $('printEnabled').onchange=()=>{
    if(A.busy()){
      $('printEnabled').checked=P.active;
      return;
    }

    if($('printEnabled').checked){
      resumePreprint();
    }else{
      deactivatePreprint();
      A.scheduleClosurePreview?.();
      A.fit();
    }
  };

  $('fit').onclick=()=>A.fit();
  $('printFlip').onclick=flipForPrint;

  $('printCreateBox').onclick=createPrintBox;
  $('printDuplicateBox').onclick=duplicatePrintBox;
  $('printDeleteBox').onclick=deletePrintBox;

  $('printTrimSelected').onclick=()=>{
    trimPrintBox(true);
  };

  $('printTrim').onclick=()=>{
    trimPrintBox(false);
  };

  $('printBuildRing').onclick=buildTestRing;

  $('printShowWhole').onclick=()=>{
    showPrintTarget(false);
  };

  $('printShowRing').onclick=()=>{
    showPrintTarget(true);
  };

  $('printDeleteRing').onclick=deleteTestRing;

  $('printRingGuides').onchange=()=>{
    updateRingGuides();
  };

  if($('saveSTLNow')){
    $('saveSTLNow').onclick=exportPrintAssembly;
  }

  if($('export')){
    $('export').onclick=exportPrintAssembly;
  }

  $('printReset').onclick=()=>{
    if(
      S.exporting||
      (
        S.operation&&
        ![
          'preprint',
          'preprint-ring',
          'preprint-cut'
        ].includes(S.operation)
      )
    ){
      return;
    }

    if(S.operation){
      A.cancelOperation();
    }

    deactivatePreprint();

    A.updateControls();
    A.fit();

    A.status(
      'Режим моделирования. Настройки предпечати сохранены.',
      'success'
    );
  };

  $('wireframe').addEventListener('change',()=>{
    P.group?.traverse(object=>{
      if(
        !object.isMesh||
        !object.material||
        object.parent===P.guideGroup
      ){
        return;
      }

      const materials=Array.isArray(object.material)
        ?object.material
        :[object.material];

      for(const material of materials){
        material.wireframe=
          $('wireframe').checked;
      }
    });
  });

  window.addEventListener('beforeunload',()=>{
    P.disposed=true;

    P.worker?.terminate();

    P.ring?.geometry.dispose();
    P.trimmed?.geometry.dispose();

    A.dispose(P.group);
  });

  const pending=S.pendingPreprintSettings;

  if(pending){
    restorePreprintSettings(pending);
  }else{
    refreshBoxList();
    syncPreprint();
    syncTrimDepthFields();
    syncRingFields();
    updateRingInfo();
    updateInfo();
    updatePreprintControls();
  }

  return {
    syncPreprint,
    resetPreprint,
    updatePreprintControls,

    flipForPrint,
    resumePreprint,

    createPrintBox,
    duplicatePrintBox,
    deletePrintBox,
    trimPrintBox,

    exportPrintAssembly,
    fitPreprint,

    buildTestRing,
    deleteTestRing,
    showPrintTarget,
    updateRingGuides,

    collectPreprintSettings,
    validatePreprintSettings,
    restorePreprintSettings
  };
}

function preprintWorkerMain(){
  const progress=(value,text)=>{
    self.postMessage({
      type:'progress',
      value,
      text
    });
  };

  const sub=(a,b)=>[
    a[0]-b[0],
    a[1]-b[1],
    a[2]-b[2]
  ];

  const cross=(a,b)=>[
    a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],
    a[0]*b[1]-a[1]*b[0]
  ];

  const dot=(a,b)=>
    a[0]*b[0]+
    a[1]*b[1]+
    a[2]*b[2];

  self.onmessage=async event=>{
    const job=event.data;
    const live=new Set();

    function T(object){
      if(object){
        live.add(object);
      }

      return object;
    }

    function release(object){
      if(object&&live.delete(object)){
        object.delete();
      }
    }

    function sweep(keep){
      const saved=new Set(
        keep.filter(Boolean)
      );

      for(const object of [...live]){
        if(!saved.has(object)){
          release(object);
        }
      }
    }

    try{
      if(
        !['ring','support','cut'].includes(job.mode)||
        !job.helmet?.positions?.length||
        !job.helmet?.indices?.length||
        job.helmet.positions.length%3||
        job.helmet.indices.length%3
      ){
        throw Error(
          'Некорректное геометрическое задание.'
        );
      }

      const positions=job.helmet.positions;
      const sourceIndices=job.helmet.indices;
      const vertexCount=positions.length/3;

      const bounds={
        min:[Infinity,Infinity,Infinity],
        max:[-Infinity,-Infinity,-Infinity]
      };

      for(let index=0;index<positions.length;index++){
        const coordinate=positions[index];

        if(!Number.isFinite(coordinate)){
          throw Error(
            'Некорректные координаты модели.'
          );
        }

        const axis=index%3;

        bounds.min[axis]=Math.min(
          bounds.min[axis],
          coordinate
        );

        bounds.max[axis]=Math.max(
          bounds.max[axis],
          coordinate
        );
      }

      for(const index of sourceIndices){
        if(
          !Number.isInteger(index)||
          index<0||
          index>=vertexCount
        ){
          throw Error(
            'Некорректные индексы модели.'
          );
        }
      }

      if(
        job.mode==='ring'&&
        (
          !Number.isFinite(job.lower)||
          !Number.isFinite(job.upper)||
          job.upper<=job.lower
        )
      ){
        throw Error(
          'Некорректные уровни кольца.'
        );
      }

      if(
        job.mode==='cut'&&
        (
          !Number.isFinite(job.depth)||
          job.depth<1||
          job.depth>5
        )
      ){
        throw Error(
          'Некорректная глубина подрезки.'
        );
      }

      if(
        job.mode==='support'&&
        (
          !Array.isArray(job.walls)||
          job.walls.length!==4||
          ![
            job.height,
            job.gap,
            job.wall,
            job.sampleStep
          ].every(Number.isFinite)||
          job.height<=0||
          job.gap<0||
          job.wall<=0||
          job.sampleStep<.2||
          job.sampleStep>2
        )
      ){
        throw Error(
          'Некорректное задание поддержки.'
        );
      }

      progress(
        2,
        'Загрузка геометрического ядра…'
      );

      const response=await fetch(job.wasmURL,{
        credentials:'same-origin'
      });

      if(!response.ok){
        throw Error(
          'manifold.wasm: HTTP '+
          response.status
        );
      }

      const wasmBinary=new Uint8Array(
        await response.arrayBuffer()
      );

      if(
        wasmBinary.length<8||
        wasmBinary[0]!==0||
        wasmBinary[1]!==0x61||
        wasmBinary[2]!==0x73||
        wasmBinary[3]!==0x6d
      ){
        throw Error('Некорректный WASM.');
      }

      const module=await import(job.jsURL);

      const wasm=await module.default({
        wasmBinary,

        locateFile:path=>
          new URL(path,job.jsURL).href
      });

      wasm.setup();

      const {Manifold:M,Mesh}=wasm;

      const U=list=>T(M.union(list));

      const I=(a,b)=>T(
        M.intersection([a,b])
      );

      const D=(a,b)=>T(
        M.difference([a,b])
      );

      function check(
        body,
        label,
        allowEmpty=false
      ){
        if(body.status()!=='NoError'){
          throw Error(
            label+': '+
            String(body.status())
          );
        }

        if(!allowEmpty&&body.isEmpty()){
          throw Error(
            label+': пустая область.'
          );
        }

        return body;
      }

      function box(values){
        const [x0,x1,y0,y1,z0,z1]=values;

        if(
          !values.every(Number.isFinite)||
          x1<=x0||
          y1<=y0||
          z1<=z0
        ){
          throw Error(
            'Некорректный прямоугольный объём.'
          );
        }

        return T(
          T(M.cube([
            x1-x0,
            y1-y0,
            z1-z0
          ])).translate([
            x0,y0,z0
          ])
        );
      }

      function components(body){
        const parts=body.decompose();
        let count=0;

        try{
          for(const part of parts){
            T(part);

            if(
              !part.isEmpty()&&
              part.volume()>1e-8
            ){
              count++;
            }
          }
        }finally{
          for(const part of parts){
            release(part);
          }
        }

        return count;
      }

      function serialize(body){
        check(body,'Итоговая геометрия');

        const referenceVolume=body.volume();

        if(
          !Number.isFinite(referenceVolume)||
          referenceVolume<=1e-8
        ){
          throw Error(
            'Объём результата слишком мал.'
          );
        }

        const referenceMesh=body.getMesh();

        let coordinateMagnitude=0;

        const minimum=[
          Infinity,Infinity,Infinity
        ];

        const maximum=[
          -Infinity,-Infinity,-Infinity
        ];

        for(
          let index=0;
          index<referenceMesh.vertProperties.length;
          index+=referenceMesh.numProp
        ){
          for(let axis=0;axis<3;axis++){
            const coordinate=
              referenceMesh.vertProperties[
                index+axis
              ];

            if(!Number.isFinite(coordinate)){
              throw Error(
                'Некорректные координаты результата.'
              );
            }

            minimum[axis]=Math.min(
              minimum[axis],
              coordinate
            );

            maximum[axis]=Math.max(
              maximum[axis],
              coordinate
            );

            coordinateMagnitude=Math.max(
              coordinateMagnitude,
              Math.abs(coordinate)
            );
          }
        }

        const size=Math.max(
          ...maximum.map(
            (coordinate,axis)=>
              coordinate-minimum[axis]
          ),
          1
        );

        const precision=Math.max(
          1e-6,
          size*1e-8,
          coordinateMagnitude*2**-23
        );

        const maximumTolerance=
          job.mode==='support'
            ?Math.min(.01,job.wall*.02)
            :.005;

        const volumeTolerance=Math.max(
          .001,
          referenceVolume*1e-4
        );

        function prepare(candidate){
          check(candidate,'Подготовка сетки');

          const candidateVolume=
            candidate.volume();

          if(
            !Number.isFinite(candidateVolume)||
            candidateVolume<=0||
            Math.abs(
              candidateVolume-referenceVolume
            )>volumeTolerance
          ){
            throw Error(
              'Подготовка изменяет объём сверх допуска.'
            );
          }

          const mesh=candidate.getMesh();

          const count=
            mesh.vertProperties.length/
            mesh.numProp;

          if(
            mesh.numProp<3||
            !Number.isInteger(count)||
            !mesh.triVerts.length||
            mesh.triVerts.length%3
          ){
            throw Error(
              'Некорректная итоговая сетка.'
            );
          }

          const parent=Array.from(
            {length:count},
            (_,index)=>index
          );

          function find(index){
            if(
              !Number.isInteger(index)||
              index<0||
              index>=count
            ){
              throw Error(
                'Индекс вне диапазона.'
              );
            }

            while(parent[index]!==index){
              parent[index]=
                parent[parent[index]];

              index=parent[index];
            }

            return index;
          }

          const from=mesh.mergeFromVert||[];
          const to=mesh.mergeToVert||[];

          if(from.length!==to.length){
            throw Error(
              'Некорректное сшивание сетки.'
            );
          }

          for(let index=0;index<from.length;index++){
            parent[find(from[index])]=
              find(to[index]);
          }

          const remap=new Map();
          const points=[];
          const indices=[];
          const edges=new Map();
          const faces=new Set();
          const vertexLinks=new Map();

          function register(index){
            const source=find(index);

            if(!remap.has(source)){
              const offset=
                source*mesh.numProp;

              const point=[
                Math.fround(
                  mesh.vertProperties[offset]
                ),
                Math.fround(
                  mesh.vertProperties[offset+1]
                ),
                Math.fround(
                  mesh.vertProperties[offset+2]
                )
              ];

              if(
                !point.every(Number.isFinite)
              ){
                throw Error(
                  'Некорректные координаты STL.'
                );
              }

              remap.set(
                source,
                points.length
              );

              points.push(point);
            }

            return remap.get(source);
          }

          function addEdge(a,b){
            const key=a<b
              ?a+':'+b
              :b+':'+a;

            if(!edges.has(key)){
              edges.set(key,{
                count:0,
                balance:0
              });
            }

            const edge=edges.get(key);

            edge.count++;
            edge.balance+=a<b?1:-1;
          }

          function addLink(vertex,a,b){
            if(!vertexLinks.has(vertex)){
              vertexLinks.set(vertex,[]);
            }

            vertexLinks.get(vertex).push([a,b]);
          }

          for(
            let index=0;
            index<mesh.triVerts.length;
            index+=3
          ){
            const a=register(
              mesh.triVerts[index]
            );

            const b=register(
              mesh.triVerts[index+1]
            );

            const c=register(
              mesh.triVerts[index+2]
            );

            if(new Set([a,b,c]).size!==3){
              throw Error(
                'Повтор вершины грани.'
              );
            }

            const normal=cross(
              sub(points[b],points[a]),
              sub(points[c],points[a])
            );

            const area=Math.hypot(...normal);

            if(
              !Number.isFinite(area)||
              area===0
            ){
              throw Error(
                'Грань вырождается в точности STL.'
              );
            }

            const key=[a,b,c]
              .sort((x,y)=>x-y)
              .join(':');

            if(faces.has(key)){
              throw Error(
                'Дублированная грань.'
              );
            }

            faces.add(key);
            indices.push(a,b,c);

            addEdge(a,b);
            addEdge(b,c);
            addEdge(c,a);

            addLink(a,b,c);
            addLink(b,c,a);
            addLink(c,a,b);
          }

          for(const edge of edges.values()){
            if(
              edge.count!==2||
              edge.balance!==0
            ){
              throw Error(
                'Итоговая сетка не замкнута.'
              );
            }
          }

          for(const links of vertexLinks.values()){
            const adjacency=new Map();

            function connect(a,b){
              if(!adjacency.has(a)){
                adjacency.set(a,new Set());
              }

              adjacency.get(a).add(b);
            }

            for(const [a,b] of links){
              connect(a,b);
              connect(b,a);
            }

            if(
              links.length!==adjacency.size
            ){
              throw Error(
                'Неманифолдная вершина.'
              );
            }

            for(const neighbors of adjacency.values()){
              if(neighbors.size!==2){
                throw Error(
                  'Нарушена окрестность вершины.'
                );
              }
            }

            const visited=new Set();

            const stack=[
              adjacency.keys().next().value
            ];

            while(stack.length){
              const current=stack.pop();

              if(visited.has(current)){
                continue;
              }

              visited.add(current);

              for(const next of adjacency.get(current)){
                if(!visited.has(next)){
                  stack.push(next);
                }
              }
            }

            if(
              visited.size!==adjacency.size
            ){
              throw Error(
                'Несвязная окрестность вершины.'
              );
            }
          }

          const origin=points[0];

          let volume=0;
          let compensation=0;

          for(
            let index=0;
            index<indices.length;
            index+=3
          ){
            const term=dot(
              sub(
                points[indices[index]],
                origin
              ),
              cross(
                sub(
                  points[indices[index+1]],
                  origin
                ),
                sub(
                  points[indices[index+2]],
                  origin
                )
              )
            )/6-compensation;

            const next=volume+term;

            compensation=
              (next-volume)-term;

            volume=next;
          }

          if(
            !Number.isFinite(volume)||
            volume<=0||
            Math.abs(
              volume-referenceVolume
            )>volumeTolerance
          ){
            throw Error(
              'Не согласуется объём итоговой сетки.'
            );
          }

          const packed=new Float32Array(
            points.length*3
          );

          points.forEach((point,index)=>{
            packed.set(point,index*3);
          });

          return {
            positions:packed,
            indices:new Uint32Array(indices),
            volume
          };
        }

        let lastError;

        try{
          return {
            ...prepare(body),
            simplificationTolerance:0
          };
        }catch(error){
          lastError=error;
        }

        if(typeof body.simplify!=='function'){
          throw Error(lastError.message);
        }

        const tolerances=[];

        let tolerance=Math.max(
          precision*2,
          1e-5
        );

        while(tolerance<maximumTolerance){
          tolerances.push(tolerance);
          tolerance*=2;
        }

        tolerances.push(maximumTolerance);

        for(const epsilon of tolerances){
          let candidate=null;

          try{
            candidate=T(
              body.simplify(epsilon)
            );

            return {
              ...prepare(candidate),
              simplificationTolerance:epsilon
            };
          }catch(error){
            lastError=error;
          }finally{
            if(candidate&&candidate!==body){
              release(candidate);
            }
          }
        }

        throw Error(
          'Не удалось подготовить замкнутую сетку. '+
          lastError.message
        );
      }

      function sendResult(body,extra={}){
        progress(
          94,
          'Проверка и подготовка замкнутой сетки…'
        );

        const result={
          ...serialize(body),
          ...extra
        };

        self.postMessage({
          type:'done',
          result
        },[
          result.positions.buffer,
          result.indices.buffer
        ]);
      }

      const helmet=check(
        T(new M(new Mesh({
          numProp:3,
          vertProperties:positions,
          triVerts:sourceIndices
        }))),
        'Исходная модель'
      );

      if(
        job.mode==='ring'||
        job.mode==='cut'
      ){
        const margin=Math.max(
          1,
          (bounds.max[0]-bounds.min[0])*.02,
          (bounds.max[1]-bounds.min[1])*.02
        );

        const lower=job.mode==='cut'
          ?bounds.min[2]+job.depth
          :job.lower;

        const upper=job.mode==='cut'
          ?bounds.max[2]+margin
          :job.upper;

        if(
          lower>=bounds.max[2]||
          upper<=bounds.min[2]||
          upper<=lower
        ){
          throw Error(
            'Плоскости среза не оставляют объём модели.'
          );
        }

        progress(
          35,
          job.mode==='cut'
            ?'Плоская подрезка и закрытие среза…'
            :'Вырезание кольца и закрытие срезов…'
        );

        const slab=box([
          bounds.min[0]-margin,
          bounds.max[0]+margin,
          bounds.min[1]-margin,
          bounds.max[1]+margin,
          lower,
          upper
        ]);

        const result=check(
          I(helmet,slab),
          'Подрезанная модель'
        );

        const sourceVolume=helmet.volume();
        const resultVolume=result.volume();

        if(
          !Number.isFinite(resultVolume)||
          resultVolume<=0||
          resultVolume>
            sourceVolume+
            Math.max(
              .001,
              Math.abs(sourceVolume)*1e-6
            )
        ){
          throw Error(
            'Некорректный объём после подрезки.'
          );
        }

        const count=components(result);

        if(!count){
          throw Error(
            'После подрезки не осталось материала.'
          );
        }

        if(
          job.mode==='cut'&&
          count>components(helmet)
        ){
          throw Error(
            'Подрезка разделяет шлем на отдельные части.'
          );
        }

        sweep([result]);

        sendResult(result,{
          components:count,
          cutLevel:lower
        });

        return;
      }

      const x0=Math.min(
        ...job.walls.map(wall=>wall[0])
      );

      const x1=Math.max(
        ...job.walls.map(wall=>wall[1])
      );

      const y0=Math.min(
        ...job.walls.map(wall=>wall[2])
      );

      const y1=Math.max(
        ...job.walls.map(wall=>wall[3])
      );

      const projected=[];

      function sourcePoint(index){
        return [
          positions[index*3],
          positions[index*3+1],
          positions[index*3+2]
        ];
      }

      progress(
        8,
        'Построение карты нижней поверхности…'
      );

      for(
        let index=0;
        index<sourceIndices.length;
        index+=3
      ){
        const a=sourcePoint(
          sourceIndices[index]
        );

        const b=sourcePoint(
          sourceIndices[index+1]
        );

        const c=sourcePoint(
          sourceIndices[index+2]
        );

        const minX=Math.min(a[0],b[0],c[0]);
        const maxX=Math.max(a[0],b[0],c[0]);
        const minY=Math.min(a[1],b[1],c[1]);
        const maxY=Math.max(a[1],b[1],c[1]);

        if(
          maxX<x0||
          minX>x1||
          maxY<y0||
          minY>y1
        ){
          continue;
        }

        const abx=b[0]-a[0];
        const aby=b[1]-a[1];
        const acx=c[0]-a[0];
        const acy=c[1]-a[1];

        const determinant=
          abx*acy-aby*acx;

        if(
          Math.abs(determinant)<1e-14
        ){
          continue;
        }

        projected.push({
          a,
          abx,
          aby,
          acx,
          acy,
          abz:b[2]-a[2],
          acz:c[2]-a[2],
          inverse:1/determinant,
          minX,
          maxX,
          minY,
          maxY
        });
      }

      const gridStep=Math.max(
        job.sampleStep*4,
        Math.max(x1-x0,y1-y0)/160,
        1
      );

      const grid=new Map();

      const cellX=x=>
        Math.floor((x-x0)/gridStep);

      const cellY=y=>
        Math.floor((y-y0)/gridStep);

      const key=(x,y)=>x+':'+y;

      for(
        let index=0;
        index<projected.length;
        index++
      ){
        const triangle=projected[index];

        for(
          let iy=cellY(
            Math.max(y0,triangle.minY)
          );
          iy<=cellY(
            Math.min(y1,triangle.maxY)
          );
          iy++
        ){
          for(
            let ix=cellX(
              Math.max(x0,triangle.minX)
            );
            ix<=cellX(
              Math.min(x1,triangle.maxX)
            );
            ix++
          ){
            const id=key(ix,iy);

            if(!grid.has(id)){
              grid.set(id,[]);
            }

            grid.get(id).push(index);
          }
        }
      }

      function firstSurface(x,y){
        const candidates=grid.get(
          key(cellX(x),cellY(y))
        );

        if(!candidates){
          return Infinity;
        }

        let minimum=Infinity;

        for(const index of candidates){
          const t=projected[index];

          if(
            x<t.minX-1e-8||
            x>t.maxX+1e-8||
            y<t.minY-1e-8||
            y>t.maxY+1e-8
          ){
            continue;
          }

          const dx=x-t.a[0];
          const dy=y-t.a[1];

          const u=(
            dx*t.acy-dy*t.acx
          )*t.inverse;

          const v=(
            t.abx*dy-t.aby*dx
          )*t.inverse;

          if(
            u<-1e-8||
            v<-1e-8||
            u+v>1+1e-8
          ){
            continue;
          }

          const z=
            t.a[2]+
            u*t.abz+
            v*t.acz;

          if(z>=-.001&&z<minimum){
            minimum=z;
          }
        }

        return minimum;
      }

      const safety=.002;

      function limitedHeight(
        x,
        y,
        wall,
        dx,
        dy
      ){
        let result=firstSurface(x,y);

        const ox=Math.min(
          dx*.22,
          job.sampleStep*.15
        );

        const oy=Math.min(
          dy*.22,
          job.sampleStep*.15
        );

        for(const [sx,sy] of [
          [-ox,0],
          [ox,0],
          [0,-oy],
          [0,oy]
        ]){
          result=Math.min(
            result,

            firstSurface(
              Math.max(
                wall[0],
                Math.min(wall[1],x+sx)
              ),

              Math.max(
                wall[2],
                Math.min(wall[3],y+sy)
              )
            )
          );
        }

        return Number.isFinite(result)
          ?Math.max(
            -.02,
            Math.min(
              job.height,
              result-job.gap-safety
            )
          )
          :job.height;
      }

      function heightWall(wall,wallIndex){
        const [wx0,wx1,wy0,wy1]=wall;

        const nx=Math.max(
          1,
          Math.ceil(
            (wx1-wx0)/job.sampleStep
          )
        );

        const ny=Math.max(
          1,
          Math.ceil(
            (wy1-wy0)/job.sampleStep
          )
        );

        if((nx+1)*(ny+1)>300000){
          throw Error(
            'Слишком мелкий шаг подрезки.'
          );
        }

        const dx=(wx1-wx0)/nx;
        const dy=(wy1-wy0)/ny;

        const count=(nx+1)*(ny+1);

        const vertices=new Float64Array(
          count*6
        );

        const indices=[];

        const index=(ix,iy)=>
          iy*(nx+1)+ix;

        for(let iy=0;iy<=ny;iy++){
          const y=
            wy0+(wy1-wy0)*iy/ny;

          for(let ix=0;ix<=nx;ix++){
            const x=
              wx0+(wx1-wx0)*ix/nx;

            const id=index(ix,iy);

            vertices.set([
              x,
              y,
              limitedHeight(
                x,y,wall,dx,dy
              )
            ],id*3);

            vertices.set(
              [x,y,-1],
              (id+count)*3
            );
          }
        }

        for(let iy=0;iy<ny;iy++){
          for(let ix=0;ix<nx;ix++){
            const a=index(ix,iy);
            const b=index(ix+1,iy);
            const c=index(ix+1,iy+1);
            const d=index(ix,iy+1);

            indices.push(
              a,b,c,
              a,c,d,

              a+count,
              c+count,
              b+count,

              a+count,
              d+count,
              c+count
            );
          }
        }

        const perimeter=[];

        for(let ix=0;ix<=nx;ix++){
          perimeter.push(index(ix,0));
        }

        for(let iy=1;iy<=ny;iy++){
          perimeter.push(index(nx,iy));
        }

        for(let ix=nx-1;ix>=0;ix--){
          perimeter.push(index(ix,ny));
        }

        for(let iy=ny-1;iy>0;iy--){
          perimeter.push(index(0,iy));
        }

        for(
          let i=0;
          i<perimeter.length;
          i++
        ){
          const a=perimeter[i];

          const b=perimeter[
            (i+1)%perimeter.length
          ];

          indices.push(
            a,
            a+count,
            b+count,

            a,
            b+count,
            b
          );
        }

        progress(
          20+wallIndex*10,
          'Построение стенки '+
          (wallIndex+1)+' / 4…'
        );

        return check(
          T(new M(new Mesh({
            numProp:3,
            vertProperties:vertices,
            triVerts:new Uint32Array(indices)
          }))),
          'Стенка поддержки'
        );
      }

      let support=check(
        U(job.walls.map(heightWall)),
        'Стенки короба'
      );

      support=check(
        I(
          support,

          box([
            x0-1,
            x1+1,
            y0-1,
            y1+1,
            0,
            job.height
          ])
        ),
        'Стенки над столом',
        true
      );

      sweep([support,helmet]);

      progress(
        65,
        'Построение печатной площадки…'
      );

      const adhesionWidth=3;

      const adhesionThickness=Math.min(
        .4,
        job.height
      );

      const innerX0=x0+job.wall;
      const innerX1=x1-job.wall;
      const innerY0=y0+job.wall;
      const innerY1=y1-job.wall;

      const inwardX=Math.min(
        adhesionWidth,
        (innerX1-innerX0)*.25
      );

      const inwardY=Math.min(
        adhesionWidth,
        (innerY1-innerY0)*.25
      );

      const adhesion=check(
        D(
          box([
            x0-adhesionWidth,
            x1+adhesionWidth,
            y0-adhesionWidth,
            y1+adhesionWidth,
            0,
            adhesionThickness
          ]),

          box([
            innerX0+inwardX,
            innerX1-inwardX,
            innerY0+inwardY,
            innerY1-inwardY,
            -1,
            adhesionThickness+1
          ])
        ),
        'Печатная площадка'
      );

      support=check(
        U([support,adhesion]),
        'Короб с площадкой'
      );

      progress(
        76,
        'Подрезка по модели и создание зазора…'
      );

      support=check(
        D(support,helmet),
        'Вычитание модели',
        true
      );

      const loweredHelmet=check(
        T(helmet.translate([
          0,
          0,
          -job.gap-safety
        ])),
        'Модель для зазора'
      );

      support=check(
        D(support,loweredHelmet),
        'Контактный зазор',
        true
      );

      if(support.isEmpty()){
        throw Error(
          'На выбранном месте не осталось поддержки.'
        );
      }

      const overlap=check(
        I(support,helmet),
        'Контроль пересечения',
        true
      );

      const tolerance=Math.max(
        .00001,
        Math.abs(support.volume())*1e-9
      );

      if(
        Math.abs(overlap.volume())>
        tolerance
      ){
        throw Error(
          'Поддержка пересекает модель.'
        );
      }

      sweep([support]);

      progress(
        86,
        'Проверка опоры на стол…'
      );

      const parts=support.decompose();
      const kept=[];

      for(const part of parts){
        T(part);

        if(
          part.isEmpty()||
          part.volume()<=1e-7
        ){
          continue;
        }

        const mesh=part.getMesh();

        let minimum=Infinity;

        for(
          let index=2;
          index<mesh.vertProperties.length;
          index+=mesh.numProp
        ){
          minimum=Math.min(
            minimum,
            mesh.vertProperties[index]
          );
        }

        if(minimum<=.001){
          kept.push(part);
        }
      }

      if(!kept.length){
        throw Error(
          'Нет частей поддержки, опирающихся на стол.'
        );
      }

      support=check(
        U(kept),
        'Поддержка на столе'
      );

      const count=kept.length;

      sweep([support]);

      sendResult(support,{
        components:count,
        sampleStep:job.sampleStep
      });
    }catch(error){
      self.postMessage({
        type:'error',

        message:
          error?.message||
          String(error)
      });
    }finally{
      for(const object of [...live]){
        try{
          object.delete();
        }catch{}
      }

      live.clear();
    }
  };
}