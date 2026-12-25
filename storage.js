import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {initPreprint} from './preprint.js?v=122';

export function initCalibration(app){
  const {THREE,$,state:S,api:A}=app;
  const {V,clamp}=app.utils;

  const fitDefaults={
    uniform:100,
    x:100,
    y:100,
    z:100,
    proportional:true
  };

  const minimum=10;
  const maximum=300;
  const step=.1;

  const axes=[
    ['x','X — ширина'],
    ['y','Y — глубина'],
    ['z','Z — высота']
  ];

  app.helmetFitInputController?.abort();

  const controller=new AbortController();
  app.helmetFitInputController=controller;

  app.config.fitDefaults={...fitDefaults};

  S.helmetFit={...fitDefaults};
  S.calibrationPreview=null;
  S.pendingCalibration=null;

  $('calibrationSection')?.remove();
  $('helmetFitSection')?.remove();
  $('resetHelmetFit')?.remove();

  const legacyContainer=$('orientationScaleParams');

  if(legacyContainer){
    legacyContainer.replaceChildren();
    legacyContainer.hidden=true;
  }

  let container=$('helmetAxisScaleParams');

  if(!container){
    const section=document.createElement('div');

    section.id='helmetAxisScaleEditor';
    section.innerHTML=`
      <div class="subheading" style="margin-top:0">
        Масштаб шлема
      </div>
      <label class="toggle">
        <input
          id="helmetScaleProportional"
          type="checkbox"
          checked
        >
        Сохранять пропорции
      </label>
      <div id="helmetAxisScaleParams"></div>
      <button
        id="resetHelmetAxisScale"
        class="compact-reset"
        type="button"
      >
        Сбросить масштаб
      </button>
      <p class="note">
        X — ширина, Y — глубина, Z — высота.
        При сохранении пропорций оси изменяются совместно.
      </p>
    `;

    const host=
      $('upperSection')?.querySelector('.content')||
      $('orientationSection')?.querySelector('.content');

    if(!host){
      throw Error('Не найден контейнер настроек шлема.');
    }

    host.prepend(section);
    container=$('helmetAxisScaleParams');
  }

  if(!$('helmetScaleProportional')){
    const label=document.createElement('label');

    label.className='toggle';
    label.innerHTML=`
      <input
        id="helmetScaleProportional"
        type="checkbox"
        checked
      >
      Сохранять пропорции
    `;

    container.before(label);
  }

  if(!$('resetHelmetAxisScale')){
    const button=document.createElement('button');

    button.id='resetHelmetAxisScale';
    button.className='compact-reset';
    button.type='button';
    button.textContent='Сбросить масштаб';

    container.after(button);
  }

  container.replaceChildren();

  for(const [axis,label] of axes){
    const id='helmetAxisScale'+axis.toUpperCase();
    const element=document.createElement('div');

    element.className='param';
    element.innerHTML=`
      <div class="param-head">
        <label for="${id}Number">${label}</label>
        <span class="value">
          <input
            id="${id}Number"
            type="number"
            min="${minimum}"
            max="${maximum}"
            step="any"
            value="100"
            aria-label="Масштаб ${label}"
          >
          <span>%</span>
        </span>
      </div>
      <input
        id="${id}"
        type="range"
        min="${minimum}"
        max="${maximum}"
        step="${step}"
        value="100"
        aria-label="Масштаб ${label}"
      >
    `;

    container.appendChild(element);
  }

  app.config.flagIds??=[];
  app.config.initialFlags??={};
  app.config.presetFlags??={};

  if(!app.config.flagIds.includes('helmetScaleProportional')){
    app.config.flagIds.push('helmetScaleProportional');
  }

  app.config.initialFlags.helmetScaleProportional=true;
  app.config.presetFlags.helmetScaleProportional=true;

  function rounded(value){
    return Number(value.toFixed(8));
  }

  function setNativeUnits(){
    for(const id of ['unitScale','unitScaleNumber']){
      const field=$(id);

      if(!field)continue;

      field.min='1';
      field.max='1';
      field.step='any';
      field.value='1';
    }

    $('unitScale')?.closest('.param')
      ?.setAttribute('hidden','');

    S.pendingCalibration=null;

    S.calibration={
      version:4,
      applied:!!S.model,
      unitScale:1,
      scanFingerprint:S.scanInfo?.fingerprint??null,
      signature:'native-mm'
    };
  }

  function isCalibrated(){
    return !!(
      S.model&&
      S.basis&&
      Number($('unitScale')?.value)===1
    );
  }

  function requireCalibration(){
    setNativeUnits();

    if(isCalibrated()){
      return true;
    }

    A.status?.('Откройте STL.','error');
    return false;
  }

  function clearCalibrationPreview(){
    if(!S.calibrationPreview)return;

    A.dispose?.(S.calibrationPreview);
    S.calibrationPreview=null;
  }

  function helmetFitScale(){
    const fit=S.helmetFit;
    const common=fit.uniform/100;

    return V(
      common*fit.x/100,
      common*fit.y/100,
      common*fit.z/100
    );
  }

  function helmetFitCenter(){
    return S.meshData?.hullCenter?.clone()||
      S.hullData?.center?.clone()||
      V();
  }

  function helmetFitMatrix(){
    const center=helmetFitCenter();
    const scale=helmetFitScale();

    return new THREE.Matrix4()
      .makeTranslation(
        center.x,
        center.y,
        center.z
      )
      .multiply(
        new THREE.Matrix4().makeScale(
          scale.x,
          scale.y,
          scale.z
        )
      )
      .multiply(
        new THREE.Matrix4().makeTranslation(
          -center.x,
          -center.y,
          -center.z
        )
      );
  }

  function helmetExportMatrix(matrix=S.basis){
    return (
      matrix?matrix.clone():new THREE.Matrix4()
    ).multiply(helmetFitMatrix());
  }

  function applyObjectFit(object,scale,translation){
    if(!object)return;

    object.scale.copy(scale);
    object.position.copy(translation);

    object.updateMatrix();
    object.updateMatrixWorld(true);
  }

  function applyHelmetFit(){
    const scale=helmetFitScale();
    const center=helmetFitCenter();

    const translation=V(
      center.x*(1-scale.x),
      center.y*(1-scale.y),
      center.z*(1-scale.z)
    );

    const objects=new Set([
      S.surfaceMesh,
      S.rimGroup,
      S.markerGroup
    ]);

    for(const object of objects){
      applyObjectFit(
        object,
        scale,
        translation
      );
    }

    for(const child of S.overlay?.children||[]){
      if(
        child.userData.kind==='contour'&&
        !child.userData.source
      ){
        applyObjectFit(
          child,
          scale,
          translation
        );
      }
    }

    updateHelmetFitControls();
  }

  function syncHelmetFitFields(){
    for(const [axis] of axes){
      const id='helmetAxisScale'+axis.toUpperCase();

      for(const suffix of ['','Number']){
        const field=$(id+suffix);

        if(field){
          field.value=String(S.helmetFit[axis]);
        }
      }
    }

    $('helmetScaleProportional').checked=
      S.helmetFit.proportional;
  }

  function updateHelmetFitControls(){
    const disabled=
      !S.model||
      !!A.busy?.();

    for(const [axis] of axes){
      const id='helmetAxisScale'+axis.toUpperCase();

      $(id).disabled=disabled;
      $(id+'Number').disabled=disabled;
    }

    $('helmetScaleProportional').disabled=disabled;
    $('resetHelmetAxisScale').disabled=disabled;

    if(legacyContainer){
      legacyContainer.hidden=true;
    }
  }

  function validateHelmetFit(data){
    if(data===undefined||data===null){
      return {...fitDefaults};
    }

    if(
      typeof data!=='object'||
      Array.isArray(data)
    ){
      throw Error('Некорректный масштаб шлема.');
    }

    const uniform=data.uniform??100;

    if(
      typeof uniform!=='number'||
      !Number.isFinite(uniform)||
      uniform<=0
    ){
      throw Error('Некорректный общий масштаб шлема.');
    }

    const result={
      uniform:100
    };

    for(const [axis] of axes){
      const entered=data[axis]??100;

      if(
        typeof entered!=='number'||
        !Number.isFinite(entered)||
        entered<=0
      ){
        throw Error(
          'Некорректный масштаб по оси '+
          axis.toUpperCase()+'.'
        );
      }

      const effective=entered*uniform/100;

      if(
        !Number.isFinite(effective)||
        effective<minimum-1e-8||
        effective>maximum+1e-8
      ){
        throw Error(
          'Масштаб по оси '+
          axis.toUpperCase()+
          ' должен быть от '+
          minimum+' до '+maximum+'%.'
        );
      }

      result[axis]=rounded(
        clamp(effective,minimum,maximum)
      );
    }

    const proportional=
      data.proportional??
      $('helmetScaleProportional').checked;

    if(typeof proportional!=='boolean'){
      throw Error(
        'Некорректный переключатель пропорциональности.'
      );
    }

    result.proportional=proportional;

    return result;
  }

  function collectHelmetFit(){
    return validateHelmetFit({
      ...S.helmetFit,
      proportional:
        $('helmetScaleProportional').checked
    });
  }

  function refreshHelmetFit(){
    if(A.applyHelmetFit){
      A.applyHelmetFit();
    }else{
      applyHelmetFit();
    }

    if(S.measurement?.points?.length){
      A.drawMeasurement?.();
    }

    A.updateClipping?.();
    A.syncPreprint?.();
    A.updatePreprintControls?.();
  }

  function restoreHelmetFit(data){
    S.helmetFit=validateHelmetFit(data);

    syncHelmetFitFields();
    refreshHelmetFit();
  }

  function resetHelmetFit(){
    restoreHelmetFit({
      ...fitDefaults,
      proportional:
        $('helmetScaleProportional').checked
    });
  }

  function changeFit(axis,input){
    if(
      A.busy?.()||
      !S.model||
      !Number.isFinite(input)||
      input<=0
    ){
      syncHelmetFitFields();
      return;
    }

    const requested=clamp(
      input,
      minimum,
      maximum
    );

    const current=validateHelmetFit({
      ...S.helmetFit,
      proportional:
        $('helmetScaleProportional').checked
    });

    const next={...current};

    if(current.proportional){
      let ratio=requested/current[axis];
      let minimumRatio=0;
      let maximumRatio=Infinity;

      for(const [key] of axes){
        minimumRatio=Math.max(
          minimumRatio,
          minimum/current[key]
        );

        maximumRatio=Math.min(
          maximumRatio,
          maximum/current[key]
        );
      }

      ratio=clamp(
        ratio,
        minimumRatio,
        maximumRatio
      );

      for(const [key] of axes){
        next[key]=rounded(
          clamp(
            current[key]*ratio,
            minimum,
            maximum
          )
        );
      }
    }else{
      next[axis]=rounded(requested);
    }

    S.helmetFit=next;

    syncHelmetFitFields();
    refreshHelmetFit();
  }

  for(const [axis] of axes){
    const id='helmetAxisScale'+axis.toUpperCase();
    const range=$(id);
    const number=$(id+'Number');

    range.oninput=null;
    range.onchange=null;
    number.oninput=null;
    number.onchange=null;
    number.onkeydown=null;

    range.addEventListener(
      'input',
      ()=>changeFit(
        axis,
        range.valueAsNumber
      ),
      {signal:controller.signal}
    );

    number.addEventListener(
      'change',
      ()=>changeFit(
        axis,
        number.valueAsNumber
      ),
      {signal:controller.signal}
    );

    number.addEventListener(
      'keydown',
      event=>{
        if(event.key==='Enter'){
          event.preventDefault();

          changeFit(
            axis,
            number.valueAsNumber
          );

          number.blur();
        }

        if(event.key==='Escape'){
          number.value=String(
            S.helmetFit[axis]
          );

          number.blur();
        }
      },
      {signal:controller.signal}
    );
  }

  $('helmetScaleProportional').onchange=null;

  $('helmetScaleProportional').addEventListener(
    'change',
    ()=>{
      if(A.busy?.()){
        syncHelmetFitFields();
        return;
      }

      S.helmetFit.proportional=
        $('helmetScaleProportional').checked;
    },
    {signal:controller.signal}
  );

  $('resetHelmetAxisScale').onclick=null;

  $('resetHelmetAxisScale').addEventListener(
    'click',
    ()=>{
      if(A.busy?.()||!S.model)return;
      resetHelmetFit();
    },
    {signal:controller.signal}
  );

  function updateCalibrationControls(){
    updateHelmetFitControls();
  }

  function syncCalibration(){
    setNativeUnits();
    return isCalibrated();
  }

  function resetCalibrationForScan(){
    clearCalibrationPreview();
    setNativeUnits();
    resetHelmetFit();
  }

  function invalidateCalibration(){
    setNativeUnits();
  }

  function collectCalibration(){
    return {
      version:4,
      units:'mm',
      applied:false,
      unitScale:1
    };
  }

  function validateCalibration(){
    return collectCalibration();
  }

  function restoreCalibration(){
    clearCalibrationPreview();
    setNativeUnits();

    return isCalibrated();
  }

  function restorePendingCalibration(){
    return syncCalibration();
  }

  function refreshCalibrationPreview(){
    clearCalibrationPreview();
    setNativeUnits();

    return null;
  }

  function drawCalibrationPreview(){
    clearCalibrationPreview();
  }

  function applyCalibration(){
    return syncCalibration();
  }

  function calibrationExportMatrix(matrix=null){
    if(!requireCalibration()){
      throw Error('Нет модели.');
    }

    return matrix
      ?matrix.clone()
      :new THREE.Matrix4();
  }

  function addCalibrationSample(){
    return null;
  }

  setNativeUnits();
  syncHelmetFitFields();
  updateHelmetFitControls();

  queueMicrotask(()=>{
    if(!S.preprint){
      Object.assign(
        A,
        initPreprint(app)
      );

      A.updateControls?.();
    }
  });

  return {
    isCalibrated,
    requireCalibration,
    clearCalibrationPreview,
    updateCalibrationControls,
    syncCalibration,
    resetCalibrationForScan,
    invalidateCalibration,
    collectCalibration,
    validateCalibration,
    restoreCalibration,
    restorePendingCalibration,
    refreshCalibrationPreview,
    drawCalibrationPreview,
    applyCalibration,
    calibrationExportMatrix,
    addCalibrationSample,
    helmetFitScale,
    helmetFitCenter,
    helmetFitMatrix,
    helmetExportMatrix,
    applyHelmetFit,
    syncHelmetFitFields,
    updateHelmetFitControls,
    validateHelmetFit,
    collectHelmetFit,
    restoreHelmetFit,
    resetHelmetFit
  };
}
export function initStorage(app){
  const {THREE,$,state:S,api:A,root}=app;
  const {V,num,clamp}=app.utils;
  const {APP}=app.constants;

  const {
    definitions,
    numericIds,
    defaults,
    flagIds,
    initialFlags
  }=app.config;

  const settingsVersion=23;

  let loadingSTL=false;
  let loadingSettings=false;

  function fingerprint(position){
    const array=position.array;

    const bytes=new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength
    );

    let a=0x811c9dc5;
    let b=0x9e3779b9;

    for(let index=0;index<bytes.length;index++){
      a=Math.imul(
        a^bytes[index],
        0x01000193
      );

      b=Math.imul(
        b^(bytes[index]+index),
        0x85ebca6b
      );
    }

    const hex=value=>
      (value>>>0)
        .toString(16)
        .padStart(8,'0');

    return position.count.toString(16)+
      '-'+hex(a)+
      '-'+hex(b);
  }

  function download(blob,name){
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');

    link.href=url;
    link.download=name;

    document.body.appendChild(link);

    try{
      link.click();
    }finally{
      link.remove();

      setTimeout(
        ()=>URL.revokeObjectURL(url),
        10000
      );
    }
  }

  function validVector(value){
    return (
      Array.isArray(value)&&
      value.length===3&&
      value.every(item=>
        typeof item==='number'&&
        Number.isFinite(item)
      )
    );
  }

  function plainObject(value){
    return !!value&&
      typeof value==='object'&&
      !Array.isArray(value);
  }

  function cloneJSON(value){
    return value===undefined
      ?undefined
      :JSON.parse(
        JSON.stringify(value)
      );
  }

  function collectOrientation(){
    if(S.model&&S.scanInfo){
      return {
        scan:cloneJSON(S.scanInfo),
        angles:{...S.orientationAngles}
      };
    }
    return cloneJSON(S.pendingOrientation??null);
  }

  function orientationMatches(orientation){
    return !!(
      orientation?.scan&&S.scanInfo&&
      orientation.scan.fingerprint===S.scanInfo.fingerprint&&
      orientation.scan.vertexCount===S.scanInfo.vertexCount
    );
  }

  function canApplyOrientation(orientation){
    return !!orientation&&(
      orientation.scan===null||orientationMatches(orientation)
    );
  }

  function validateOrientation(data){
    if(data==null)return null;

    if(!plainObject(data)||!plainObject(data.scan)||
       !plainObject(data.angles)||
       typeof data.scan.fingerprint!=='string'||
       !data.scan.fingerprint||
       data.scan.fingerprint.length>256||
       !Number.isInteger(data.scan.vertexCount)||
       data.scan.vertexCount<12){
      throw Error('Некорректная ориентация.');
    }

    const angles={};
    for(const id of ['pitch','roll','yaw']){
      const value=data.angles[id];
      if(!Number.isFinite(value)||value < -180||value > 180){
        throw Error(`Некорректный угол: ${id}.`);
      }
      angles[id]=value;
    }

    return {scan:cloneJSON(data.scan),angles};
  }

  function validateLegacyOrientation(data){
    if(data===undefined||data===null){
      return null;
    }

    if(
      !plainObject(data)||
      !plainObject(data.scan)||
      !plainObject(data.marks)||
      !validVector(data.marks.top)||
      !validVector(data.marks.face)||
      !validVector(data.marks.left)||
      typeof data.scan.fingerprint!=='string'||
      !data.scan.fingerprint||
      data.scan.fingerprint.length>256||
      !Number.isInteger(data.scan.vertexCount)||
      data.scan.vertexCount<12
    ){
      throw Error(
        'Некорректная ориентация.'
      );
    }

    const scan={
      fingerprint:data.scan.fingerprint,
      vertexCount:data.scan.vertexCount
    };

    if(data.scan.name!==undefined){
      if(
        typeof data.scan.name!=='string'||
        data.scan.name.length>4096
      ){
        throw Error(
          'Некорректное имя исходного скана.'
        );
      }

      scan.name=data.scan.name;
    }

    if(data.scan.bounds!==undefined){
      if(
        !plainObject(data.scan.bounds)||
        !validVector(data.scan.bounds.min)||
        !validVector(data.scan.bounds.max)||
        data.scan.bounds.min.some(
          (value,index)=>
            value>data.scan.bounds.max[index]
        )
      ){
        throw Error(
          'Некорректные габариты исходного скана.'
        );
      }

      scan.bounds={
        min:data.scan.bounds.min.slice(),
        max:data.scan.bounds.max.slice()
      };
    }

    return {
      scan,

      marks:{
        top:data.marks.top.slice(),
        face:data.marks.face.slice(),
        left:data.marks.left.slice()
      }
    };
  }

  function resolveOrientation(orientation){
    const marks=orientation?.marks
      ?Object.fromEntries(
          ['top','face','left'].map(id=>[
            id,V().fromArray(orientation.marks[id])
          ])
        )
      :A.defaultMarks();

    const angles=orientation?.angles??A.orientationFromMarks(
      marks,orientation?.legacyOffsets??null
    );

    return {marks,angles};
  }

  function applyResolvedOrientation({marks,angles}){
    A.setOrientationAngles(angles);
    S.marks=marks;
  }

  function useOrientation(orientation){
    applyResolvedOrientation(resolveOrientation(orientation));
  }

  function collectMeasurement(){
    const measurement=S.measurement;

    if(
      measurement&&
      S.model&&
      measurement.model===S.model&&
      measurement.points.length
    ){
      return {
        scanFingerprint:
          S.scanInfo?.fingerprint??null,

        points:measurement.points.map(
          point=>point.toArray()
        ),

        vertexIndices:
          measurement.vertexIndices.slice()
      };
    }

    return cloneJSON(
      S.pendingMeasurement??null
    );
  }

  function validateMeasurement(data){
    if(data===undefined||data===null){
      return null;
    }

    if(
      !plainObject(data)||
      typeof data.scanFingerprint!=='string'||
      !data.scanFingerprint||
      data.scanFingerprint.length>256||
      !Array.isArray(data.points)||
      data.points.length>2||
      !data.points.every(validVector)
    ){
      throw Error(
        'Некорректные данные измерения.'
      );
    }

    const indices=data.vertexIndices??[];

    if(
      !Array.isArray(indices)||
      indices.length!==data.points.length||
      !indices.every(index=>
        Number.isSafeInteger(index)&&
        index>=0
      )
    ){
      throw Error(
        'Некорректные вершины измерения.'
      );
    }

    return {
      scanFingerprint:
        data.scanFingerprint,

      points:data.points.map(
        point=>point.slice()
      ),

      vertexIndices:indices.slice()
    };
  }

  function restoreMeasurement(data){
    A.clearMeasurement?.();

    if(
      !data||
      !S.model||
      !S.measurement||
      data.scanFingerprint!==
        S.scanInfo?.fingerprint
    ){
      return false;
    }

    const position=
      S.model.geometry.getAttribute(
        'position'
      );

    const points=[];
    const indices=[];

    const tolerance=Math.max(
      S.size*1e-6,
      1e-5
    );

    for(
      let index=0;
      index<data.points.length;
      index++
    ){
      const vertexIndex=
        data.vertexIndices[index];

      if(vertexIndex>=position.count){
        return false;
      }

      const point=V()
        .fromBufferAttribute(
          position,
          vertexIndex
        );

      const saved=V()
        .fromArray(data.points[index]);

      if(
        point.distanceTo(saved)>
        tolerance
      ){
        return false;
      }

      points.push(point);
      indices.push(vertexIndex);
    }

    S.measurement.points=points;
    S.measurement.vertexIndices=indices;
    S.measurement.active=false;
    S.measurement.model=S.model;
    S.measurement.geometry=S.model.geometry;

    A.drawMeasurement?.();

    return true;
  }

  function collectPreprint(){
    if(A.collectPreprintSettings){
      return cloneJSON(
        A.collectPreprintSettings()
      );
    }

    return cloneJSON(
      S.pendingPreprintSettings??null
    );
  }

  function collectClosurePreview(){
    return {
      auto:true,

      through:$('closurePreviewThrough')
        ?$('closurePreviewThrough').checked
        :false,

      pocket:$('closurePreviewPocket')
        ?$('closurePreviewPocket').checked
        :false
    };
  }

  function validateClosurePreview(data){
    const defaults={
      auto:true,
      through:false,
      pocket:false
    };

    if(data===undefined||data===null){
      return defaults;
    }

    if(!plainObject(data)){
      throw Error(
        'Некорректные настройки предпросмотра крепления.'
      );
    }

    const result={auto:true};

    for(const key of ['through','pocket']){
      const value=data[key]??defaults[key];

      if(typeof value!=='boolean'){
        throw Error(
          'Некорректный переключатель предпросмотра: '+
          key+'.'
        );
      }

      result[key]=value;
    }

    return result;
  }

  function restoreClosurePreview(data){
    const saved=validateClosurePreview(data);

    for(const [key,id] of [
      ['through','closurePreviewThrough'],
      ['pocket','closurePreviewPocket']
    ]){
      const field=$(id);
      if(field)field.checked=saved[key];
    }
  }

  function collectSettings(){
    const numeric={};
    const flags={};

    for(const id of numericIds){
      if(!$(id)){
        throw Error(
          'Не найден параметр: '+id+'.'
        );
      }

      const value=id==='unitScale'
        ?1
        :num(id);

      if(!Number.isFinite(value)){
        throw Error(
          'Некорректный параметр: '+id+'.'
        );
      }

      numeric[id]=value;
    }

    for(const id of flagIds){
      const field=$(id);

      if(!field){
        throw Error(
          'Не найден переключатель: '+id+'.'
        );
      }

      flags[id]=id==='lowerEnabled'
        ?true
        :['exportHead','exportArcs'].includes(id)
          ?false
          :field.checked;
    }

    const orientation=collectOrientation();

    if(orientation?.legacyOffsets){
      throw Error('Откройте исходный STL, чтобы преобразовать старую ориентацию.');
    }

    return {
      app:APP,
      version:settingsVersion,
      savedAt:new Date().toISOString(),

      units:'mm',

      construction:
        'single-piece-ring-clasp-spring',

      numeric,
      flags,

      holePattern:
        $('holePattern').value,

      holeSide:
        $('holeSide')?.value||'outer',

      orientation,

      helmetFit:A.collectHelmetFit(),

      measurement:collectMeasurement(),

      preprint:collectPreprint(),

      closurePreview:collectClosurePreview(),

      stages:[
        'orientation',
        'shape',
        'solid',
        'solid-rims',
        'ring-clasp-and-spring',
        'perforation',
        'preprint',
        'export'
      ]
    };
  }

  function saveSettings(){
    if(
      A.busy()||
      loadingSTL||
      loadingSettings
    ){
      return;
    }

    try{
      const data=collectSettings();

      validateSettings(data);

      download(
        new Blob(
          [
            JSON.stringify(
              data,
              null,
              2
            )
          ],
          {type:'application/json'}
        ),
        (
          S.model
            ?S.filename
            :'helmet'
        )+'-settings.json'
      );

      A.status(
        'JSON сохранён вместе с дугами и настройками предпечати.',
        'success'
      );
    }catch(error){
      A.status(
        'JSON: '+
        (error?.message||String(error)),
        'error'
      );
    }
  }

  function validateSettings(data){
    if(
      !plainObject(data)||
      data.app!==APP||
      !Number.isInteger(data.version)||
      data.version<1||
      data.version>settingsVersion
    ){
      throw Error(
        'Неподдерживаемый JSON.'
      );
    }

    if(
      !plainObject(data.numeric)||
      !plainObject(data.flags)
    ){
      throw Error(
        'Некорректные настройки.'
      );
    }

    if(
      data.units!==undefined&&
      data.units!=='mm'
    ){
      throw Error(
        'Требуются миллиметры.'
      );
    }

    if(
      data.construction!==undefined&&
      data.construction!==
        'single-piece-ring-clasp-spring'
    ){
      throw Error(
        'Неподдерживаемая конструкция шлема.'
      );
    }

    const values={};

    for(const [
      id,
      ,
      min,
      max,
      ,
      step
    ] of definitions){
      if(id==='unitScale'){
        values[id]=1;
        continue;
      }

      let value=
        data.numeric[id]??
        defaults[id];

      if(
        typeof value!=='number'||
        !Number.isFinite(value)
      ){
        throw Error(
          'Некорректный параметр: '+id+'.'
        );
      }

      if(data.version<20){
        value=clamp(value,min,max);
      }else if(
        value<min||
        value>max
      ){
        throw Error(
          'Параметр вне диапазона: '+id+'.'
        );
      }

      const snapped=min+
        Math.round(
          (value-min)/step
        )*step;

      if(
        data.version>=20&&
        Math.abs(value-snapped)>
          Math.max(
            1e-8,
            step*1e-6
          )
      ){
        throw Error(
          'Неверный шаг: '+id+'.'
        );
      }

      values[id]=Number(
        clamp(
          snapped,
          min,
          max
        ).toFixed(10)
      );
    }

    const flags={};

    for(const id of flagIds){
      const value=
        data.flags[id]??
        initialFlags[id];

      if(typeof value!=='boolean'){
        throw Error(
          'Некорректный переключатель: '+id+'.'
        );
      }

      flags[id]=value;
    }

    flags.lowerEnabled=true;
    flags.exportHead=false;
    flags.exportArcs=false;

    const pattern=
      data.holePattern??'hex';

    const holeSide=
      data.holeSide??'outer';

    if(
      !['hex','grid'].includes(pattern)
    ){
      throw Error(
        'Неизвестный узор перфорации.'
      );
    }

    if(
      ![
        'inner',
        'outer',
        'both'
      ].includes(holeSide)
    ){
      throw Error(
        'Неизвестная сторона перфорации.'
      );
    }

    if(
      data.preprint!==undefined&&
      data.preprint!==null&&
      !A.validatePreprintSettings
    ){
      throw Error(
        'Модуль предпечати ещё не инициализирован.'
      );
    }

    let orientation;

    if(data.version<23){
      const legacy=validateLegacyOrientation(data.orientation);
      const fallback={pitch:7.6,roll:9.94,yaw:-.58};
      const legacyOffsets={};

      for(const id of ['pitch','roll','yaw']){
        const value=data.numeric[id]??fallback[id];

        if(!Number.isFinite(value)||
           (data.version>=20&&(value < -180||value > 180))){
          throw Error(`Некорректный старый угол: ${id}.`);
        }

        const snapped=Math.round(clamp(value,-180,180)*100)/100;
        if(data.version>=20&&Math.abs(value-snapped)>1e-8){
          throw Error(`Неверный шаг старого угла: ${id}.`);
        }
        legacyOffsets[id]=snapped;
      }

      orientation={scan:null,...legacy,legacyOffsets};
    }else{
      orientation=validateOrientation(data.orientation);
    }

    return {
      values,
      flags,
      pattern,
      holeSide,

      orientation,

      helmetFit:A.validateHelmetFit(
        data.helmetFit
      ),

      measurement:validateMeasurement(
        data.measurement
      ),

      preprint:A.validatePreprintSettings
        ?A.validatePreprintSettings(
          data.preprint??null
        )
        :null,

      closurePreview:
        validateClosurePreview(
          data.closurePreview
        ),

      migrated:
        data.version<settingsVersion
    };
  }

  async function loadSettings(file){
    if(
      !file||
      A.busy()||
      loadingSTL||
      loadingSettings
    ){
      return;
    }

    const token=++S.settingsRevision;
    const fileRevision=S.fileRevision;
    const operationRevision=S.operationRevision;

    loadingSettings=true;

    try{
      if(file.size>8*1024*1024){
        throw Error(
          'JSON слишком большой.'
        );
      }

      const text=(
        await file.text()
      ).replace(/^\uFEFF/,'');

      if(
        token!==S.settingsRevision||
        fileRevision!==S.fileRevision
      ){
        return;
      }

      if(
        A.busy()||
        loadingSTL||
        operationRevision!==S.operationRevision
      ){
        throw Error(
          'Состояние модели изменилось. Повторите загрузку JSON.'
        );
      }

      const saved=validateSettings(
        JSON.parse(text)
      );

      const matched=canApplyOrientation(saved.orientation);
      const resolved=S.model&&(matched||!saved.orientation)
        ?resolveOrientation(saved.orientation)
        :null;

      clearTimeout(S.timer);
      S.timer=null;

      ++S.revision;

      A.clearMarkMode();
      A.clearMeasurement?.();
      A.clearCalibrationPreview();
      A.clearClosurePreview?.();

      A.resetPreprint?.();
      A.clearDerived();

      for(const id of numericIds){
        for(const suffix of ['','Number']){
          const field=$(id+suffix);

          if(field){
            field.value=String(
              saved.values[id]
            );
          }
        }
      }

      for(const id of flagIds){
        const field=$(id);

        if(field){
          field.checked=
            saved.flags[id];
        }
      }

      $('holePattern').value=
        saved.pattern;

      if($('holeSide')){
        $('holeSide').value=
          saved.holeSide;
      }

      restoreClosurePreview(
        saved.closurePreview
      );

      S.pendingOrientation=
        saved.orientation;

      S.pendingMeasurement=
        saved.measurement;

      S.pendingCalibration=null;

      S.pendingPreprintSettings=
        saved.preprint;

      S.arcsDirty=false;

      if(S.model){
        if(resolved){
          applyResolvedOrientation(resolved);
          S.pendingOrientation=null;
        }

        S.hullData=null;
        A.updateBasis({fitView:false});
      }

      A.restoreCalibration();
      A.restoreHelmetFit(
        saved.helmetFit
      );

      A.restorePreprintSettings?.(
        saved.preprint
      );

      A.labels();
      A.visibility();
      A.updateClipping();

      if(S.model){
        if(
          saved.measurement&&
          restoreMeasurement(
            saved.measurement
          )
        ){
          S.pendingMeasurement=null;
        }

        A.schedule(true);

        A.status(
          'Настройки загружены. Перестроение дуг…'+
          (
            saved.orientation&&!matched
              ?'\nПоворот относится к другому скану и не применён.'
              :''
          )
        );
      }else{
        A.updateControls();

        A.status(
          'Настройки загружены. Откройте STL.',
          'success'
        );
      }
    }catch(error){
      if(token===S.settingsRevision){
        A.status(
          'JSON: '+
          (error?.message||String(error)),
          'error'
        );
      }
    }finally{
      loadingSettings=false;
    }
  }

  class Polyline extends THREE.Curve{
    constructor(points){
      super();

      this.points=points;
      this.lengths=[0];

      for(
        let index=1;
        index<points.length;
        index++
      ){
        this.lengths.push(
          this.lengths.at(-1)+
          points[index].distanceTo(
            points[index-1]
          )
        );
      }

      this.total=
        this.lengths.at(-1);
    }

    getPoint(t,target=V()){
      const distance=
        clamp(t,0,1)*this.total;

      let low=0;
      let high=this.lengths.length-1;

      while(high-low>1){
        const middle=(low+high)>>1;

        if(
          this.lengths[middle]<=
          distance
        ){
          low=middle;
        }else{
          high=middle;
        }
      }

      const span=
        this.lengths[high]-
        this.lengths[low];

      return target
        .copy(this.points[low])
        .lerp(
          this.points[high],
          span
            ?(
              distance-
              this.lengths[low]
            )/span
            :0
        );
    }
  }

  function contourTube(input){
    const points=[];

    for(const point of input){
      if(
        !points.length||
        point.distanceToSquared(
          points.at(-1)
        )>S.size*S.size*1e-18
      ){
        points.push(point.clone());
      }
    }

    if(points.length<2){
      return null;
    }

    const radius=S.size*.0012;
    const sides=8;

    const divisions=Math.min(
      1200,
      Math.max(
        80,
        points.length*2
      )
    );

    const closed=
      points.length>2&&
      points[0].distanceTo(
        points.at(-1)
      )<S.size*1e-7;

    if(closed){
      points[points.length-1]
        .copy(points[0]);
    }

    const curve=new Polyline(points);

    if(!curve.total){
      return null;
    }

    const indexed=
      new THREE.TubeGeometry(
        curve,
        divisions,
        radius,
        sides,
        closed
      );

    const geometry=
      indexed.toNonIndexed();

    indexed.dispose();

    if(closed){
      return geometry;
    }

    const array=Array.from(
      geometry.attributes.position.array
    );

    const frames=
      curve.computeFrenetFrames(
        divisions,
        false
      );

    for(const end of [0,1]){
      const index=end
        ?divisions
        :0;

      const point=points[
        end
          ?points.length-1
          :0
      ];

      const ring=side=>{
        const angle=
          side/sides*Math.PI*2;

        return point.clone()
          .addScaledVector(
            frames.normals[index],
            -radius*Math.cos(angle)
          )
          .addScaledVector(
            frames.binormals[index],
            radius*Math.sin(angle)
          );
      };

      for(
        let side=0;
        side<sides;
        side++
      ){
        const a=ring(side);
        const b=ring(side+1);

        for(const vertex of (
          end
            ?[point,b,a]
            :[point,a,b]
        )){
          array.push(
            ...vertex.toArray()
          );
        }
      }
    }

    geometry.dispose();

    const capped=
      new THREE.BufferGeometry();

    capped.setAttribute(
      'position',

      new THREE.Float32BufferAttribute(
        array,
        3
      )
    );

    capped.computeVertexNormals();

    return capped;
  }

  function exportGeometry(source,matrix=null){
    const geometry=source.index
      ?source.toNonIndexed()
      :source.clone();

    try{
      geometry.clearGroups();

      if(matrix){
        const determinant=
          matrix.determinant();

        if(
          !Number.isFinite(determinant)||
          determinant===0
        ){
          throw Error(
            'Некорректное преобразование.'
          );
        }

        geometry.applyMatrix4(matrix);

        if(determinant<0){
          const position=
            geometry.getAttribute(
              'position'
            );

          for(
            let index=0;
            index<position.count;
            index+=3
          ){
            const b=V()
              .fromBufferAttribute(
                position,
                index+1
              );

            position.setXYZ(
              index+1,
              position.getX(index+2),
              position.getY(index+2),
              position.getZ(index+2)
            );

            position.setXYZ(
              index+2,
              b.x,
              b.y,
              b.z
            );
          }

          position.needsUpdate=true;
        }
      }

      const position=
        geometry.getAttribute(
          'position'
        );

      if(
        !position||
        !position.count||
        position.count%3
      ){
        throw Error(
          'Некорректная сетка экспорта.'
        );
      }

      for(const coordinate of position.array){
        if(
          !Number.isFinite(coordinate)
        ){
          throw Error(
            'Некорректные координаты экспорта.'
          );
        }
      }

      geometry.computeVertexNormals();

      return geometry;
    }catch(error){
      geometry.dispose();
      throw error;
    }
  }

  function helmetSuffix(){
    if(S.perforationData){
      return 'helmet-ring-spring-perforated-mm';
    }

    if(S.fastexData){
      return 'helmet-ring-spring-mm';
    }

    if(S.splitData){
      return 'helmet-solid-rims-mm';
    }

    return 'helmet-shell-mm';
  }

  async function exportSTL(){
    if(
      !S.model||
      A.busy()||
      loadingSTL||
      loadingSettings
    ){
      return;
    }

    if(A.exportPrintAssembly){
      return A.exportPrintAssembly();
    }

    if(!A.requireCalibration()){
      return;
    }

    if(S.arcsDirty){
      A.status(
        'Обновите дуги и постройте объём.',
        'error'
      );

      return;
    }

    const data=A.currentSolid();

    if(!data){
      A.status(
        'Сначала постройте объём шлема.',
        'error'
      );

      return;
    }

    const source=S.surfaceMesh;

    let temporary=null;
    let geometry=null;

    const material=
      new THREE.MeshBasicMaterial();

    S.exporting=true;

    A.updateControls();
    A.hint('Сохранение STL…');

    try{
      await new Promise(
        resolve=>setTimeout(
          resolve,
          20
        )
      );

      if(source){
        source.updateWorldMatrix(
          true,
          false
        );

        geometry=exportGeometry(
          source.geometry,
          source.matrixWorld
        );
      }else{
        temporary=
          A.geometryFromData(data);

        root.updateWorldMatrix(
          true,
          false
        );

        const basis=
          S.meshData?.basis||
          S.basis||
          new THREE.Matrix4();

        const matrix=
          root.matrixWorld.clone()
            .multiply(basis)
            .multiply(
              A.helmetFitMatrix()
            );

        geometry=exportGeometry(
          temporary,
          matrix
        );
      }

      const mesh=new THREE.Mesh(
        geometry,
        material
      );

      mesh.updateMatrixWorld(true);

      const result=
        new STLExporter().parse(
          mesh,
          {binary:true}
        );

      download(
        new Blob(
          [result],
          {
            type:'application/octet-stream'
          }
        ),
        S.filename+
          '-'+helmetSuffix()+
          '.stl'
      );

      A.status(
        'STL шлема сохранён.',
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
      geometry?.dispose();
      material.dispose();

      S.exporting=false;

      A.updateControls();
      A.hint(A.markHint());
    }
  }

  function resetRoot(){
    root.matrixAutoUpdate=true;

    root.position.set(0,0,0);
    root.quaternion.identity();
    root.scale.set(1,1,1);

    root.visible=true;

    root.updateMatrix();
    root.updateMatrixWorld(true);
  }

  function resetScan(){
    ++S.revision;

    clearTimeout(S.timer);
    S.timer=null;

    A.cancelOperation();

    A.resetPreprint?.();
    A.clearMeasurement?.();
    A.clearClosurePreview?.();
    A.clearDerived();
    A.clearCalibrationPreview();

    A.dispose(S.model);
    A.dispose(S.arrows);

    S.model=null;
    S.arrows=null;

    S.localGeometry?.dispose();

    S.localGeometry=null;
    S.bvh=null;
    S.hullData=null;
    S.basis=null;
    S.bounds=null;
    S.scanInfo=null;

    S.sourcePoints=[];
    S.marks={};
    A.setOrientationAngles({pitch:0,roll:0,yaw:0});

    S.center=V();
    S.size=100;
    S.filename='model';

    S.pendingOrientation=null;
    S.pendingMeasurement=null;
    S.pendingCalibration=null;
    S.pendingPreprintSettings=null;

    S.arcsDirty=false;

    resetRoot();

    A.clearMarkMode();
    A.resetCalibrationForScan();
    A.modelControls();
    A.updateControls();
  }

async function loadSTL(file, { buildArcs = true } = {}) {
    if(
      !file||
      A.busy()||
      loadingSTL||
      loadingSettings
    ){
      return;
    }

    const token=++S.fileRevision;

    const savedFit=
      A.collectHelmetFit();

    const activeOrientation=S.model?collectOrientation():null;
    const savedOrientation=S.pendingOrientation;

    const savedMeasurement=
      collectMeasurement();

    const savedPreprint=
      collectPreprint();

    loadingSTL=true;

    resetScan();

    S.pendingOrientation=
      savedOrientation;

    S.pendingMeasurement=
      savedMeasurement;

    S.pendingPreprintSettings=
      savedPreprint;

    A.restoreHelmetFit(savedFit);

    A.restorePreprintSettings?.(
      savedPreprint
    );

    S.operation='load-stl';

    A.updateControls();

    $('fileName').textContent=
      file.name;

    $('fileName').title=
      file.name;

    A.hint('Загрузка STL…');
    A.status('');

    let geometry=null;
    let success=false;

    try{
      const buffer=
        await file.arrayBuffer();

      if(token!==S.fileRevision){
        return;
      }

      geometry=
        new STLLoader().parse(buffer);

      if(geometry.index){
        const indexed=geometry;

        geometry=
          indexed.toNonIndexed();

        indexed.dispose();
      }

      const position=
        geometry.getAttribute(
          'position'
        );

      if(
        !position||
        position.count<12||
        position.count%3
      ){
        throw Error(
          'Некорректный STL.'
        );
      }

      for(const coordinate of position.array){
        if(
          !Number.isFinite(coordinate)
        ){
          throw Error(
            'Некорректные координаты STL.'
          );
        }
      }

      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      geometry.computeVertexNormals();

      S.center=
        geometry.boundingBox
          .getCenter(V());

      const dimensions=
        geometry.boundingBox
          .getSize(V());

      S.size=Math.max(
        dimensions.x,
        dimensions.y,
        dimensions.z
      );

      if(
        !(S.size>0)||
        !Number.isFinite(S.size)
      ){
        throw Error(
          'Некорректные габариты.'
        );
      }

      S.scanInfo={
        name:file.name,

        vertexCount:
          position.count,

        fingerprint:
          fingerprint(position),

        bounds:{
          min:geometry.boundingBox.min.toArray(),
          max:geometry.boundingBox.max.toArray()
        }
      };

      S.model=new THREE.Mesh(
        geometry,

        new THREE.MeshStandardMaterial({
          color:0xb9c7d8,
          roughness:.8,
          side:THREE.DoubleSide,
          polygonOffset:true,
          polygonOffsetFactor:1,
          polygonOffsetUnits:1
        })
      );

      geometry=null;

      root.add(S.model);

      S.filename=
        file.name.replace(
          /\.stl$/i,
          ''
        )||'model';

      const pendingMatches=canApplyOrientation(S.pendingOrientation);
      const selectedOrientation=pendingMatches
        ?S.pendingOrientation
        :orientationMatches(activeOrientation)
          ?activeOrientation
          :null;

      useOrientation(selectedOrientation);

      if(pendingMatches)S.pendingOrientation=null;

      A.updateBasis({
        fitView:false
      });

      A.syncCalibration();

      A.restoreHelmetFit(
        savedFit
      );

      if(
        savedMeasurement&&
        restoreMeasurement(
          savedMeasurement
        )
      ){
        S.pendingMeasurement=null;
      }

      A.restorePreprintSettings?.(
        savedPreprint
      );

      S.operation='';
      loadingSTL=false;

      A.modelControls();
      A.visibility();
      A.updateCalibrationControls();
      A.fit();

if (buildArcs) {
  S.arcsDirty = false;
  A.schedule(true);
} else {
  S.arcsDirty = true;
  A.updateArcsState?.();
  A.updateControls();

  A.status(
    'STL загружен с заданной ориентацией. ' +
    'Для расчёта нажмите «Обновить дуги».',
    'success'
  );
}

success = true;
    }catch(error){
      if(token!==S.fileRevision){
        return;
      }

      A.clearMeasurement?.();
      A.clearClosurePreview?.();
      A.clearDerived();
      A.clearCalibrationPreview();

      A.dispose(S.model);
      A.dispose(S.arrows);

      S.model=null;
      S.arrows=null;

      S.localGeometry?.dispose();

      S.localGeometry=null;
      S.bvh=null;
      S.hullData=null;
      S.basis=null;
      S.bounds=null;
      S.scanInfo=null;

      S.sourcePoints=[];
      S.marks={};
      A.setOrientationAngles({pitch:0,roll:0,yaw:0});

      S.center=V();
      S.size=100;
      S.filename='model';

      S.arcsDirty=false;

      S.pendingOrientation=savedOrientation??activeOrientation;

      S.pendingMeasurement=
        savedMeasurement;

      S.pendingPreprintSettings=
        savedPreprint;

      resetRoot();

      A.resetCalibrationForScan();

      A.restoreHelmetFit(
        savedFit
      );

      A.restorePreprintSettings?.(
        savedPreprint
      );

      $('fileName').textContent=
        'Нет модели';

      $('fileName').title='';

      A.status(
        'STL: '+
        (error?.message||String(error)),
        'error'
      );

      A.hint('Откройте STL');
    }finally{
      geometry?.dispose();

      if(token===S.fileRevision){
        loadingSTL=false;

        if(
          S.operation==='load-stl'
        ){
          S.operation='';
        }

        A.modelControls();
        A.updateControls();
        A.updateArcsState?.();

        if(
          !success&&
          !S.model
        ){
          A.hint('Откройте STL');
        }
      }
    }
  }

  return {
    fingerprint,
    download,

    validVector,
    validateOrientation,

    collectOrientation,
    orientationMatches,
    useOrientation,

    collectMeasurement,
    validateMeasurement,
    restoreMeasurement,

    collectClosurePreview,
    validateClosurePreview,
    restoreClosurePreview,

    collectSettings,
    saveSettings,
    validateSettings,
    loadSettings,

    contourTube,
    exportGeometry,
    helmetSuffix,
    exportSTL,

    resetScan,
    loadSTL
  };
}