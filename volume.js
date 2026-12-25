import {MeshBVH} from 'three-mesh-bvh';

export function initVolume(app){
  const {THREE,$,state:S,api:A}=app;
  const {V,clamp,lerp,rad}=app.utils;
  const pause=app.utils.pause||(()=>new Promise(resolve=>setTimeout(resolve,0)));
  const now=()=>globalThis.performance?.now?.()??Date.now();
  const ROUND_SEGMENTS=5;
  const MAX_COLLISION_HITS=192;
  const identity=new THREE.Matrix4();

  const landingSurfaceCache=new WeakMap();
  let rimEnabledInput=null;
  let rimControls=null;

  const finitePoint=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
  const meshSize=()=>Math.max(1,Number(S.size)||1);
  const busy=()=>!!A.busy?.();
  const edgeKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
  const abortError=()=>Object.assign(Error('Построение отменено.'),{name:'AbortError'});

  function value(id,fallback=0){
    const raw=$(id)?.value;
    if(raw===undefined||raw===null||raw==='')return fallback;
    const result=Number(raw);
    return Number.isFinite(result)?result:fallback;
  }

  function installDefaults(){
    const numeric={
      unitScale:1,thickness:5,outerSmooth:5,wallThickness:1.2,
      endWall:4.9,cutPosition:54.5,cutAngle:0,cutGap:.5,
      frontRim:14,backRim:14,holeDiameter:8.25,holePitch:22,
      holeWeb:3.75,holeMargin:12.75,holePhase:0,holeQuality:12,
      holeMax:20,yaw:-.58,diagonalA:34,diagonalB:100,
      bottomHeight:38,frontTilt:6,topHeight:80,lowerGap:0,
      blendHeight:32,rearHeight:5,leftHeight:3,rightHeight:3,
      rearWidth:35,templeAngle:72,templeWidth:14,
      lowerArcSmooth:15,lowerScanTrim:7,count:6,segments:128,
      rows:40,lowerRows:14,lowerCount:3,horizontalArcScale:99,
      pitch:7.6,roll:9.94,templeRoundness:0,
      leftTempleConvergence:8,rightTempleConvergence:8,
      templeRibCount:5,templeBottomRound:7,scanContinuation:12,
      rearBottomWidth:37,rearFlare:-9,neckArcBend:4,
      neckArcFollow:0,neckTransition:18,neckLowerExtension:15,
      neckArcStep:0,neckContourSmooth:35,neckProfileSmooth:100,
      lowerEarCornerRound:35,lowerRoundQuality:2,edgeBevel:1.5,
      leftSurfaceBend:0,rightSurfaceBend:0,neckSurfaceBend:0,
      lowerSurfaceBendStart:20,lowerSurfaceBendSoftness:16
    };

    const arcDefaults={
      Spacing:0,Z:0,X:0,Y:0,Radius:0,Bend:0,Width:100,Follow:-1
    };

    for(let i=1;i<=64;i++){
      for(const [key,next] of Object.entries(arcDefaults)){
        numeric[`neckArc${i}${key}`]=next;
      }
    }

    Object.assign(numeric,{
      neckArc1Y:1,neckArc1Radius:-1.5,neckArc1Width:72,
      neckArc1Follow:35,neckArc2Z:-2,neckArc2Y:-1,
      neckArc2Radius:-5,neckArc3Z:-1,neckArc3Y:-1,
      neckArc3Radius:-3,neckArc3Bend:2,neckArc3Width:145
    });

    const flags={
      lowerEnabled:true,hollowUpper:true,sources:false,
      wireframe:true,showHead:true,showArcs:true,
      sectionView:false,exportHead:false,exportArcs:false,
      showRims:false,showFastexMarkers:false
    };

    const config=app.config;

    if(config){
      Object.assign(config.preset||(config.preset={}),numeric);
      Object.assign(config.defaults||(config.defaults={}),numeric);
      Object.assign(config.presetFlags||(config.presetFlags={}),flags);
      Object.assign(config.initialFlags||(config.initialFlags={}),flags);

      for(const definition of config.definitions||[]){
        if(Object.prototype.hasOwnProperty.call(numeric,definition[0])){
          definition[4]=numeric[definition[0]];
        }
      }
    }

    if(app.volumeDefaultsInstalled)return;
    app.volumeDefaultsInstalled=true;
    if(S.model||S.meshData)return;

    for(const [id,next] of Object.entries(numeric)){
      for(const suffix of ['','Number']){
        const field=$(id+suffix);
        if(!field)continue;
        field.value=String(next);
        field.defaultValue=String(next);
      }
    }

    for(const [id,next] of Object.entries(flags)){
      const field=$(id);
      if(!field)continue;
      field.checked=next;
      field.defaultChecked=next;
    }
  }

  installDefaults();

  if(typeof S.volumeSolidRimsEnabled!=='boolean'){
    S.volumeSolidRimsEnabled=true;
  }

  function solidRimsEnabled(){
    return S.volumeSolidRimsEnabled!==false;
  }

  function requireCurrentCalibration(){
    if(!S.model||!S.basis){
      throw Error('Откройте STL и задайте ориентацию.');
    }
    if(S.arcsDirty||S.timer){
      throw Error('Сначала обновите дуги.');
    }
    if(Math.abs(value('unitScale',1)-1)>1e-8){
      throw Error('Размеры STL должны быть в миллиметрах.');
    }
  }

  function operationGuard(){
    const revision=S.revision;
    const operationRevision=S.operationRevision;
    const source=S.meshData;

    return ()=>{
      if(
        revision!==S.revision||
        operationRevision!==S.operationRevision||
        source!==S.meshData
      ){
        throw abortError();
      }
    };
  }

  function adjacency(points,indices){
    const n=points.length;
    const sets=Array.from({length:n},()=>new Set());

    for(let k=0;k<indices.length;k+=3){
      const a=indices[k],b=indices[k+1],c=indices[k+2];
      sets[a].add(b).add(c);
      sets[b].add(a).add(c);
      sets[c].add(a).add(b);
    }

    const starts=new Uint32Array(n+1);

    for(let i=0;i<n;i++){
      starts[i+1]=starts[i]+sets[i].size;
    }

    const links=new Uint32Array(starts[n]);

    for(let i=0;i<n;i++){
      let cursor=starts[i];
      for(const j of sets[i])links[cursor++]=j;
    }

    return {starts,links};
  }

  function topology(points,indices,expectedLoops=null,expectedComponents=null){
    if(!points?.length||!indices?.length||indices.length%3){
      throw Error('Нет пригодной геометрии.');
    }

    const count=points.length;
    const parent=new Int32Array(count);
    const used=new Uint8Array(count);
    const edges=new Map();
    const numericKeys=count*count<Number.MAX_SAFE_INTEGER;

    let invalidVertices=0;
    let invalidFaces=0;
    let nonManifoldEdges=0;
    let orientationErrors=0;

    for(let i=0;i<count;i++){
      parent[i]=i;
      if(!finitePoint(points[i]))invalidVertices++;
    }

    function find(i){
      let root=i;
      while(parent[root]!==root)root=parent[root];

      while(parent[i]!==i){
        const next=parent[i];
        parent[i]=root;
        i=next;
      }

      return root;
    }

    function unite(a,b){
      a=find(a);
      b=find(b);
      if(a!==b)parent[a]=b;
    }

    function addEdge(a,b){
      const lo=Math.min(a,b),hi=Math.max(a,b);
      const key=numericKeys?lo*count+hi:`${lo}:${hi}`;
      const edge=edges.get(key);

      if(edge){
        edge.count++;
        edge.balance+=a<b?1:-1;
      }else{
        edges.set(key,{a,b,count:1,balance:a<b?1:-1});
      }
    }

    for(let k=0;k<indices.length;k+=3){
      const a=indices[k],b=indices[k+1],c=indices[k+2];

      if(
        !Number.isInteger(a)||a<0||a>=count||
        !Number.isInteger(b)||b<0||b>=count||
        !Number.isInteger(c)||c<0||c>=count||
        a===b||b===c||c===a
      ){
        invalidFaces++;
        continue;
      }

      used[a]=used[b]=used[c]=1;
      unite(a,b);
      unite(a,c);
      addEdge(a,b);
      addEdge(b,c);
      addEdge(c,a);
    }

    const boundaryEdges=[];
    const boundaryAdjacency=new Map();

    for(const edge of edges.values()){
      if(edge.count>2)nonManifoldEdges++;
      if(edge.count===2&&edge.balance!==0)orientationErrors++;

      if(edge.count===1){
        boundaryEdges.push([edge.a,edge.b]);

        let list=boundaryAdjacency.get(edge.a);
        if(!list)boundaryAdjacency.set(edge.a,list=[]);
        list.push(edge.b);

        list=boundaryAdjacency.get(edge.b);
        if(!list)boundaryAdjacency.set(edge.b,list=[]);
        list.push(edge.a);
      }
    }

    const visited=new Set();
    const boundaryLoops=[];
    let boundaryBranches=0;

    for(const list of boundaryAdjacency.values()){
      if(list.length!==2)boundaryBranches++;
    }

    for(const start of boundaryAdjacency.keys()){
      if(visited.has(start))continue;

      const loop=[];
      let previous=-1;
      let current=start;

      while(!visited.has(current)){
        visited.add(current);
        loop.push(current);

        const links=boundaryAdjacency.get(current);
        if(!links?.length)break;

        let next=-1;

        for(const neighbor of links){
          if(neighbor!==previous&&!visited.has(neighbor)){
            next=neighbor;
            break;
          }
        }

        if(next<0)break;
        previous=current;
        current=next;
      }

      boundaryLoops.push(loop);
    }

    const roots=new Set();
    let unusedVertices=0;

    for(let i=0;i<count;i++){
      if(used[i])roots.add(find(i));
      else unusedVertices++;
    }

    const loops=boundaryLoops.length;
    const components=roots.size;
    const valid=
      !invalidVertices&&!invalidFaces&&!nonManifoldEdges&&
      !orientationErrors&&!boundaryBranches;

    return {
      boundaryEdges,boundaryLoops,loops,components,
      invalidVertices,invalidFaces,nonManifoldEdges,
      orientationErrors,boundaryBranches,unusedVertices,
      expectedLoops,expectedComponents,valid,
      closed:valid&&!boundaryEdges.length
    };
  }

  function signedVolume(points,indices){
    if(!points.length)return 0;

    const origin=points[0];
    let sum=0;
    let compensation=0;

    for(let k=0;k<indices.length;k+=3){
      const p=points[indices[k]];
      const q=points[indices[k+1]];
      const r=points[indices[k+2]];

      if(!finitePoint(p)||!finitePoint(q)||!finitePoint(r))continue;

      const ax=p.x-origin.x,ay=p.y-origin.y,az=p.z-origin.z;
      const bx=q.x-origin.x,by=q.y-origin.y,bz=q.z-origin.z;
      const cx=r.x-origin.x,cy=r.y-origin.y,cz=r.z-origin.z;

      const term=(
        ax*(by*cz-bz*cy)+
        ay*(bz*cx-bx*cz)+
        az*(bx*cy-by*cx)
      )/6-compensation;

      const next=sum+term;
      compensation=(next-sum)-term;
      sum=next;
    }

    return sum;
  }

  function reverse(indices){
    for(let k=0;k<indices.length;k+=3){
      const b=indices[k+1];
      indices[k+1]=indices[k+2];
      indices[k+2]=b;
    }
    return indices;
  }

  function compactPatch(points,offsets,indices){
    const mapping=new Int32Array(points.length);
    mapping.fill(-1);

    const result={points:[],offsets:[],indices:[]};

    for(const index of indices){
      let mapped=mapping[index];

      if(mapped<0){
        mapped=result.points.length;
        mapping[index]=mapped;
        result.points.push(points[index].clone());

        if(offsets){
          result.offsets.push(
            finitePoint(offsets[index])?offsets[index].clone():V()
          );
        }
      }

      result.indices.push(mapped);
    }

    return result;
  }

  function repairSource(source){
    const input=source.points||[];
    const n=input.length;
    if(!n)throw Error('Нет исходных вершин.');

    const points=new Array(n);
    const valid=new Uint8Array(n);
    const raw=[];

    let interpolatedVertices=0;
    let removedFaces=0;
    let cx=0,cy=0,cz=0,total=0;

    for(let i=0;i<n;i++){
      const p=input[i];

      if(finitePoint(p)){
        points[i]=V(p.x,p.y,p.z);
        valid[i]=1;
        cx+=p.x;
        cy+=p.y;
        cz+=p.z;
        total++;
      }else{
        points[i]=V();
        interpolatedVertices++;
      }
    }

    if(!total)throw Error('В исходной сетке нет корректных координат.');

    cx/=total;
    cy/=total;
    cz/=total;

    const sourceIndices=source.indices||[];

    for(let k=0;k+2<sourceIndices.length;k+=3){
      const a=sourceIndices[k],b=sourceIndices[k+1],c=sourceIndices[k+2];

      if(
        Number.isInteger(a)&&a>=0&&a<n&&
        Number.isInteger(b)&&b>=0&&b<n&&
        Number.isInteger(c)&&c>=0&&c<n&&
        a!==b&&b!==c&&c!==a
      ){
        raw.push(a,b,c);
      }else{
        removedFaces++;
      }
    }

    if(!raw.length)throw Error('Нет пригодных исходных граней.');

    if(interpolatedVertices){
      const graph=adjacency(points,raw);
      const pending=new Uint32Array(n);
      const average=new Float64Array(n*3);

      for(let pass=0;pass<64;pass++){
        let changed=0;

        for(let i=0;i<n;i++){
          if(valid[i])continue;

          let x=0,y=0,z=0,weight=0;

          for(let k=graph.starts[i];k<graph.starts[i+1];k++){
            const j=graph.links[k];
            if(!valid[j])continue;
            const p=points[j];
            x+=p.x;
            y+=p.y;
            z+=p.z;
            weight++;
          }

          if(weight){
            pending[changed++]=i;
            average[i*3]=x/weight;
            average[i*3+1]=y/weight;
            average[i*3+2]=z/weight;
          }
        }

        if(!changed)break;

        for(let k=0;k<changed;k++){
          const i=pending[k];
          points[i].set(
            average[i*3],
            average[i*3+1],
            average[i*3+2]
          );
          valid[i]=1;
        }
      }

      for(let i=0;i<n;i++){
        if(!valid[i])points[i].set(cx,cy,cz);
      }
    }

    const indices=[];
    const faces=new Set();
    const edgeUses=new Map();
    const epsilon=meshSize()**4*1e-36;

    for(let k=0;k<raw.length;k+=3){
      const a=raw[k],b=raw[k+1],c=raw[k+2];
      const p=points[a],q=points[b],r=points[c];

      const ux=q.x-p.x,uy=q.y-p.y,uz=q.z-p.z;
      const vx=r.x-p.x,vy=r.y-p.y,vz=r.z-p.z;
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;

      if(nx*nx+ny*ny+nz*nz<=epsilon){
        removedFaces++;
        continue;
      }

      const lo=Math.min(a,b,c);
      const hi=Math.max(a,b,c);
      const mid=a+b+c-lo-hi;
      const faceKey=`${lo}:${mid}:${hi}`;
      const keys=[edgeKey(a,b),edgeKey(b,c),edgeKey(c,a)];

      if(
        faces.has(faceKey)||
        keys.some(key=>(edgeUses.get(key)||0)>=2)
      ){
        removedFaces++;
        continue;
      }

      faces.add(faceKey);
      indices.push(a,b,c);

      for(const key of keys){
        edgeUses.set(key,(edgeUses.get(key)||0)+1);
      }
    }

    if(!indices.length)throw Error('Не удалось восстановить исходную сетку.');

    const faceCount=indices.length/3;
    const faceLinks=Array.from({length:faceCount},()=>[]);
    const edges=new Map();

    for(let f=0;f<faceCount;f++){
      const k=f*3;
      const a=indices[k],b=indices[k+1],c=indices[k+2];

      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        const key=edgeKey(u,v);
        const previous=edges.get(key);
        const direction=u<v?1:-1;

        if(previous){
          const same=previous.direction===direction?1:0;
          faceLinks[f].push(previous.face,same);
          faceLinks[previous.face].push(f,same);
        }else{
          edges.set(key,{face:f,direction});
        }
      }
    }

    const flips=new Int8Array(faceCount);
    flips.fill(-1);
    const queue=new Uint32Array(faceCount);

    for(let seed=0;seed<faceCount;seed++){
      if(flips[seed]>=0)continue;

      let head=0,tail=1;
      queue[0]=seed;
      flips[seed]=0;

      while(head<tail){
        const f=queue[head++];
        const links=faceLinks[f];

        for(let k=0;k<links.length;k+=2){
          const neighbor=links[k];

          if(flips[neighbor]<0){
            flips[neighbor]=flips[f]^links[k+1];
            queue[tail++]=neighbor;
          }
        }
      }
    }

    for(let f=0;f<faceCount;f++){
      if(flips[f]!==1)continue;
      const k=f*3;
      const b=indices[k+1];
      indices[k+1]=indices[k+2];
      indices[k+2]=b;
    }

    const compact=compactPatch(points,null,indices);
    const topo=topology(compact.points,compact.indices);

    if(!topo.valid){
      throw Error('Исходная поверхность содержит разветвления или несогласованные грани.');
    }

    return {
      ...source,
      points:compact.points,
      indices:compact.indices,
      sourceVertexIds:Array.from(new Set(indices)),
      paramNormals:null,
      topology:topo,
      repairInfo:{
        interpolatedVertices,
        removedFaces,
        sourceModified:interpolatedVertices>0||removedFaces>0
      }
    };
  }

  function geometryQuery(points,indices){
    const positions=new Float32Array(points.length*3);

    for(let i=0;i<points.length;i++){
      const p=points[i];
      positions[i*3]=p.x;
      positions[i*3+1]=p.y;
      positions[i*3+2]=p.z;
    }

    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));

    const IndexArray=points.length>65535?Uint32Array:Uint16Array;
    geometry.setIndex(new THREE.BufferAttribute(new IndexArray(indices),1));

    try{
      const tree=new MeshBVH(geometry,{
        strategy:0,
        indirect:false,
        maxLeafTris:16,
        maxLeafSize:16
      });

      return {
        points,
        indices:geometry.index.array,
        geometry,
        tree,
        update(nextPoints){
          this.points=nextPoints;

          for(let i=0;i<nextPoints.length;i++){
            const p=nextPoints[i];
            positions[i*3]=p.x;
            positions[i*3+1]=p.y;
            positions[i*3+2]=p.z;
          }

          geometry.attributes.position.needsUpdate=true;
          tree.refit();
        },
        dispose(){
          geometry.dispose();
        }
      };
    }catch(error){
      geometry.dispose();
      throw error;
    }
  }

  function collisionVertices(first,second,same=false,maxHits=MAX_COLLISION_HITS){
    const ids=new Set();
    let hits=0;

    first.tree.bvhcast(second.tree,identity,{
      intersectsTriangles(a,b,ia,ib){
        if(same&&ib<=ia)return false;

        const ka=ia*3,kb=ib*3;

        if(same){
          for(let i=0;i<3;i++){
            const u=first.indices[ka+i];

            for(let j=0;j<3;j++){
              if(u===second.indices[kb+j])return false;
            }
          }
        }

        if(!a.intersectsTriangle(b))return false;

        ids.add(second.indices[kb]);
        ids.add(second.indices[kb+1]);
        ids.add(second.indices[kb+2]);

        if(same){
          ids.add(first.indices[ka]);
          ids.add(first.indices[ka+1]);
          ids.add(first.indices[ka+2]);
        }

        hits++;
        return hits>=maxHits;
      }
    });

    return {ids,hits,truncated:hits>=maxHits};
  }

  function geometricNormals(points,indices){
    const normals=Array.from({length:points.length},()=>V());

    for(let k=0;k<indices.length;k+=3){
      const a=indices[k],b=indices[k+1],c=indices[k+2];
      const p=points[a],q=points[b],r=points[c];

      const ux=q.x-p.x,uy=q.y-p.y,uz=q.z-p.z;
      const vx=r.x-p.x,vy=r.y-p.y,vz=r.z-p.z;

      const x=uy*vz-uz*vy;
      const y=uz*vx-ux*vz;
      const z=ux*vy-uy*vx;

      for(const i of [a,b,c]){
        normals[i].x+=x;
        normals[i].y+=y;
        normals[i].z+=z;
      }
    }

    let graph=null;

    for(let i=0;i<normals.length;i++){
      const normal=normals[i];

      if(normal.lengthSq()>1e-24){
        normal.normalize();
        continue;
      }

      graph||=adjacency(points,indices);

      for(let k=graph.starts[i];k<graph.starts[i+1];k++){
        const neighbor=normals[graph.links[k]];
        if(neighbor.lengthSq()>1e-24)normal.add(neighbor);
      }

      if(normal.lengthSq()>1e-24)normal.normalize();
      else normal.set(0,0,1);
    }

    return normals;
  }

  function queryFaceNormal(query,faceIndex){
    const k=faceIndex*3;
    const a=query.points[query.indices[k]];
    const b=query.points[query.indices[k+1]];
    const c=query.points[query.indices[k+2]];

    if(!a||!b||!c)return V(0,0,1);

    const normal=V().subVectors(b,a).cross(V().subVectors(c,a));
    return normal.lengthSq()>1e-24?normal.normalize():V(0,0,1);
  }

  function nearestDistance(query,point,fallback=Infinity,target=null){
    try{
      const nearest=query.tree.closestPointToPoint(point,target||{});
      return nearest&&Number.isFinite(nearest.distance)?nearest.distance:fallback;
    }catch{
      return fallback;
    }
  }

  async function buildOffsets(source,thickness){
    const check=operationGuard();
    const targetThickness=Math.max(.001,thickness);
    const tolerance=Math.max(.025,targetThickness*.015);
    const minimumStep=Math.max(meshSize()*1e-9,1e-8);
    let lastYield=now();

    async function checkpoint(message,force=false){
      check();

      if(force||now()-lastYield>32){
        A.status?.(message);
        await pause();
        check();
        lastYield=now();
      }
    }

    await checkpoint('Подготовка поверхности…',true);

    const mesh=repairSource(source);
    const points=mesh.points;
    const indices=mesh.indices;
    const count=points.length;
    const faceCount=indices.length/3;
    const graph=adjacency(points,indices);
    const normals=geometricNormals(points,indices);
    const faceNormals=new Float64Array(faceCount*3);
    const faceAreas=new Float64Array(faceCount);
    const incidentCounts=new Uint32Array(count);
    const boundary=new Uint8Array(count);
    const boundaryLinks=Array.from({length:count},()=>[]);

    for(const [a,b] of mesh.topology.boundaryEdges){
      boundary[a]=boundary[b]=1;
      boundaryLinks[a].push(b);
      boundaryLinks[b].push(a);
    }

    for(let f=0;f<faceCount;f++){
      const k=f*3;
      const a=indices[k],b=indices[k+1],c=indices[k+2];
      const p=points[a],q=points[b],r=points[c];
      const ux=q.x-p.x,uy=q.y-p.y,uz=q.z-p.z;
      const vx=r.x-p.x,vy=r.y-p.y,vz=r.z-p.z;

      let nx=uy*vz-uz*vy;
      let ny=uz*vx-ux*vz;
      let nz=ux*vy-uy*vx;
      const area=Math.hypot(nx,ny,nz);

      if(area>0){
        nx/=area;
        ny/=area;
        nz/=area;
      }

      faceNormals[k]=nx;
      faceNormals[k+1]=ny;
      faceNormals[k+2]=nz;
      faceAreas[f]=area;
      incidentCounts[a]++;
      incidentCounts[b]++;
      incidentCounts[c]++;
    }

    const incidentStarts=new Uint32Array(count+1);

    for(let i=0;i<count;i++){
      incidentStarts[i+1]=incidentStarts[i]+incidentCounts[i];
    }

    const incidentCursor=incidentStarts.slice(0,count);
    const incidentFaces=new Uint32Array(indices.length);

    for(let f=0;f<faceCount;f++){
      const k=f*3;
      incidentFaces[incidentCursor[indices[k]]++]=f;
      incidentFaces[incidentCursor[indices[k+1]]++]=f;
      incidentFaces[incidentCursor[indices[k+2]]++]=f;
    }

    const outer=points.map(point=>point.clone());
    const offsets=normals.map(normal=>normal.clone().multiplyScalar(targetThickness));
    const active=new Uint8Array(count);
    const next=new Float64Array(count*3);
    const bestPositions=new Float64Array(count*3);
    const nearestTarget={};
    const projectionPoint=V();
    const projectionNormal=V();

    let sourceQuery=null;
    let outerQuery=null;
    let distanceQueries=0;
    let intersectionCorrections=0;
    let remainingIntersections=0;
    let remainingFoldedFaces=0;
    let collisionValidationComplete=false;
    let bestScore=Infinity;
    let bestSaved=false;

    function solveOffset(i){
      const reference=normals[i];
      let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
      let bx=0,by=0,bz=0;
      let weightSum=0;

      for(let k=incidentStarts[i];k<incidentStarts[i+1];k++){
        const f=incidentFaces[k];
        const j=f*3;
        const nx=faceNormals[j];
        const ny=faceNormals[j+1];
        const nz=faceNormals[j+2];
        const alignment=nx*reference.x+ny*reference.y+nz*reference.z;

        if(alignment<-.15)continue;

        const weight=Math.sqrt(Math.max(faceAreas[f],1e-20));
        xx+=nx*nx*weight;
        xy+=nx*ny*weight;
        xz+=nx*nz*weight;
        yy+=ny*ny*weight;
        yz+=ny*nz*weight;
        zz+=nz*nz*weight;
        bx+=nx*targetThickness*weight;
        by+=ny*targetThickness*weight;
        bz+=nz*targetThickness*weight;
        weightSum+=weight;
      }

      const regularization=Math.max(
        weightSum*(boundary[i]?.04:.008),
        1e-12
      );

      xx+=regularization;
      yy+=regularization;
      zz+=regularization;
      bx+=reference.x*targetThickness*regularization;
      by+=reference.y*targetThickness*regularization;
      bz+=reference.z*targetThickness*regularization;

      const c00=yy*zz-yz*yz;
      const c01=xz*yz-xy*zz;
      const c02=xy*yz-xz*yy;
      const c11=xx*zz-xz*xz;
      const c12=xy*xz-xx*yz;
      const c22=xx*yy-xy*xy;
      const determinant=xx*c00+xy*c01+xz*c02;
      const result=offsets[i];

      if(Number.isFinite(determinant)&&Math.abs(determinant)>1e-24){
        result.set(
          (c00*bx+c01*by+c02*bz)/determinant,
          (c01*bx+c11*by+c12*bz)/determinant,
          (c02*bx+c12*by+c22*bz)/determinant
        );
      }

      if(
        !finitePoint(result)||
        result.dot(reference)<=0||
        result.length()>targetThickness*(boundary[i]?2:4)
      ){
        result.copy(reference).multiplyScalar(targetThickness);
      }

      if(boundaryLinks[i].length===2){
        const [a,b]=boundaryLinks[i];
        const tangent=V().subVectors(points[b],points[a]);

        if(tangent.lengthSq()>minimumStep*minimumStep){
          tangent.normalize();
          result.addScaledVector(tangent,-result.dot(tangent));
        }
      }

      if(result.length()<targetThickness*.5){
        result.copy(reference).multiplyScalar(targetThickness);
      }

      outer[i].copy(points[i]).add(result);
    }

    function projectToThickness(input,i,result,iterations=4){
      result.copy(input);
      if(!sourceQuery)return result;

      for(let iteration=0;iteration<iterations;iteration++){
        let nearest;

        try{
          nearest=sourceQuery.tree.closestPointToPoint(result,nearestTarget);
          distanceQueries++;
        }catch{
          break;
        }

        if(!nearest||!Number.isFinite(nearest.distance))break;

        const k=nearest.faceIndex*3;
        const a=sourceQuery.indices[k];
        const b=sourceQuery.indices[k+1];
        const c=sourceQuery.indices[k+2];
        const p=points[a],q=points[b],r=points[c];

        if(!p||!q||!r)break;

        projectionNormal.subVectors(q,p);
        projectionPoint.subVectors(r,p);
        projectionNormal.cross(projectionPoint);

        if(projectionNormal.lengthSq()<1e-24){
          projectionNormal.copy(normals[i]);
        }else{
          projectionNormal.normalize();
        }

        projectionPoint.subVectors(result,nearest.point);

        const signed=projectionPoint.dot(projectionNormal);
        const distance=nearest.distance;
        const sameSide=signed>=-minimumStep;

        if(sameSide&&Math.abs(distance-targetThickness)<=tolerance*.15){
          break;
        }

        if(distance>minimumStep&&sameSide){
          projectionPoint.multiplyScalar(1/distance);
        }else{
          projectionPoint.copy(projectionNormal);
        }

        result.copy(nearest.point)
          .addScaledVector(projectionPoint,targetThickness);

        if(!finitePoint(result)){
          result.copy(points[i]).addScaledVector(normals[i],targetThickness);
          break;
        }
      }

      return result;
    }

    function addRegion(seeds,rings=3){
      active.fill(0);
      let frontier=Array.from(seeds);

      for(let ring=0;ring<=rings;ring++){
        const following=[];
        const level=rings+1-ring;

        for(const i of frontier){
          if(active[i])continue;
          active[i]=level;

          for(let k=graph.starts[i];k<graph.starts[i+1];k++){
            const j=graph.links[k];
            if(!active[j])following.push(j);
          }
        }

        frontier=following;
      }
    }

    function refreshOffsets(){
      for(let i=0;i<count;i++){
        offsets[i].subVectors(outer[i],points[i]);
      }
    }

    function inspectFolds(){
      const ids=new Set();
      let defects=0;

      for(let f=0;f<faceCount;f++){
        const k=f*3;
        const a=indices[k],b=indices[k+1],c=indices[k+2];
        const p=points[a],q=points[b],r=points[c];
        const da=offsets[a],db=offsets[b],dc=offsets[c];

        const ex=q.x-p.x,ey=q.y-p.y,ez=q.z-p.z;
        const fx=r.x-p.x,fy=r.y-p.y,fz=r.z-p.z;
        const ux=db.x-da.x,uy=db.y-da.y,uz=db.z-da.z;
        const vx=dc.x-da.x,vy=dc.y-da.y,vz=dc.z-da.z;

        const n0x=ey*fz-ez*fy;
        const n0y=ez*fx-ex*fz;
        const n0z=ex*fy-ey*fx;
        const n1x=uy*fz-uz*fy+ey*vz-ez*vy;
        const n1y=uz*fx-ux*fz+ez*vx-ex*vz;
        const n1z=ux*fy-uy*fx+ex*vy-ey*vx;
        const n2x=uy*vz-uz*vy;
        const n2y=uz*vx-ux*vz;
        const n2z=ux*vy-uy*vx;

        const endX=n0x+n1x+n2x;
        const endY=n0y+n1y+n2y;
        const endZ=n0z+n1z+n2z;

        let bad=
          !Number.isFinite(endX+endY+endZ)||
          endX*n0x+endY*n0y+endZ*n0z<=0;

        if(!bad){
          const limit=faceAreas[f]*targetThickness*1e-5;

          for(const d of [da,db,dc]){
            const q0=n0x*d.x+n0y*d.y+n0z*d.z;
            const q1=n1x*d.x+n1y*d.y+n1z*d.z;
            const q2=n2x*d.x+n2y*d.y+n2z*d.z;
            let minimum=Math.min(q0,q0+q1+q2);

            if(q2>0){
              const t=-q1/(2*q2);
              if(t>0&&t<1){
                minimum=Math.min(minimum,q0+q1*t+q2*t*t);
              }
            }

            if(!Number.isFinite(minimum)||minimum<=limit){
              bad=true;
              break;
            }
          }
        }

        if(bad){
          defects++;
          ids.add(a);
          ids.add(b);
          ids.add(c);
        }
      }

      return {ids,defects};
    }

    function inspectCurvature(){
      const seeds=new Set();

      for(let i=0;i<count;i++){
        const normal=normals[i];
        let minimumAlignment=1;
        let negativeBend=0;

        for(let k=graph.starts[i];k<graph.starts[i+1];k++){
          const j=graph.links[k];
          const neighborNormal=normals[j];
          minimumAlignment=Math.min(minimumAlignment,normal.dot(neighborNormal));

          const p=points[i],q=points[j];
          const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z;
          const lengthSquared=dx*dx+dy*dy+dz*dz;

          if(lengthSquared>minimumStep*minimumStep){
            negativeBend=Math.min(negativeBend,(
              (neighborNormal.x-normal.x)*dx+
              (neighborNormal.y-normal.y)*dy+
              (neighborNormal.z-normal.z)*dz
            )/lengthSquared);
          }
        }

        if(
          minimumAlignment<.82||
          negativeBend*targetThickness<-.22||
          offsets[i].length()>targetThickness*1.08
        ){
          seeds.add(i);
        }
      }

      return seeds;
    }

    function saveBest(score){
      if(score>=bestScore)return;
      bestScore=score;
      bestSaved=true;

      for(let i=0;i<count;i++){
        bestPositions[i*3]=outer[i].x;
        bestPositions[i*3+1]=outer[i].y;
        bestPositions[i*3+2]=outer[i].z;
      }
    }

    async function smoothBoundaryOffsets(){
      const candidate=V();
      const projected=V();
      const mean=V();

      for(let pass=0;pass<3;pass++){
        for(let i=0;i<count;i++){
          if(!boundary[i])continue;

          mean.set(0,0,0);
          let total=0;

          for(let k=graph.starts[i];k<graph.starts[i+1];k++){
            const j=graph.links[k];
            if(normals[i].dot(normals[j])<.25)continue;

            const weight=1/Math.max(points[i].distanceTo(points[j]),minimumStep);
            mean.addScaledVector(offsets[j],weight);
            total+=weight;
          }

          candidate.copy(offsets[i]);

          if(total>0){
            mean.multiplyScalar(1/total);
            candidate.lerp(mean,.3);
          }

          if(boundaryLinks[i].length===2){
            const [a,b]=boundaryLinks[i];
            const tangent=V().subVectors(points[b],points[a]);

            if(tangent.lengthSq()>minimumStep*minimumStep){
              tangent.normalize();
              candidate.addScaledVector(tangent,-candidate.dot(tangent));
            }
          }

          if(candidate.dot(normals[i])<=0){
            candidate.copy(normals[i]).multiplyScalar(targetThickness);
          }

          candidate.add(points[i]);
          projectToThickness(candidate,i,projected,4);

          next[i*3]=projected.x;
          next[i*3+1]=projected.y;
          next[i*3+2]=projected.z;
        }

        for(let i=0;i<count;i++){
          if(!boundary[i])continue;
          outer[i].set(next[i*3],next[i*3+1],next[i*3+2]);
        }

        refreshOffsets();
        await checkpoint('Стабилизация кромки…');
      }
    }

    async function relaxRegion(iterations,strength){
      const candidate=V();
      const projected=V();
      const mean=V();

      for(let iteration=0;iteration<iterations;iteration++){
        for(let i=0;i<count;i++){
          if(!active[i])continue;

          mean.set(0,0,0);
          let total=0;

          for(let k=graph.starts[i];k<graph.starts[i+1];k++){
            const j=graph.links[k];
            const weight=1/Math.max(points[i].distanceTo(points[j]),minimumStep);
            mean.addScaledVector(offsets[j],weight);
            total+=weight;
          }

          candidate.copy(offsets[i]);

          if(total>0){
            mean.multiplyScalar(1/total);
            const influence=Math.min(1,active[i]/4);
            const factor=strength*(.35+.65*influence);
            candidate.lerp(mean,factor);
          }

          candidate.add(points[i]);
          projectToThickness(candidate,i,projected,4);

          next[i*3]=projected.x;
          next[i*3+1]=projected.y;
          next[i*3+2]=projected.z;
        }

        for(let i=0;i<count;i++){
          if(!active[i])continue;
          outer[i].set(next[i*3],next[i*3+1],next[i*3+2]);
        }

        refreshOffsets();
        await checkpoint('Коррекция обратных изгибов…');
      }
    }

    function inspectCollisions(){
      if(!sourceQuery||!outerQuery){
        return {hits:0,ids:new Set(),complete:false};
      }

      outerQuery.update(outer);
      const between=collisionVertices(sourceQuery,outerQuery,false,256);
      const self=collisionVertices(outerQuery,outerQuery,true,256);

      return {
        hits:between.hits+self.hits,
        ids:new Set([...between.ids,...self.ids]),
        complete:!between.truncated&&!self.truncated
      };
    }

    try{
      for(let i=0;i<count;i++){
        solveOffset(i);

        if((i&4095)===0){
          await checkpoint('Расчёт локальных смещений…');
        }
      }

      await checkpoint('Подготовка контроля толщины…',true);

      try{
        sourceQuery=geometryQuery(points,indices);
      }catch(error){
        if(error.name==='AbortError')throw error;
      }

      if(sourceQuery){
        const projected=V();

        for(let i=0;i<count;i++){
          projectToThickness(outer[i],i,projected,5);
          outer[i].copy(projected);

          if((i&2047)===0){
            await checkpoint('Восстановление толщины…');
          }
        }
      }

      refreshOffsets();
      await smoothBoundaryOffsets();

      const curvatureSeeds=inspectCurvature();
      let folds=inspectFolds();

      for(const i of folds.ids)curvatureSeeds.add(i);

      if(curvatureSeeds.size){
        addRegion(curvatureSeeds,3);
        await relaxRegion(3,.24);
      }

      try{
        outerQuery=geometryQuery(outer,indices);
      }catch(error){
        if(error.name==='AbortError')throw error;
      }

      let collision={hits:0,ids:new Set(),complete:false};

      for(let pass=0;pass<14;pass++){
        await checkpoint('Проверка изгибов: '+(pass+1),true);

        folds=inspectFolds();
        const seeds=new Set(folds.ids);

        if(pass===0||pass===4||pass===9||pass===13){
          try{
            collision=inspectCollisions();
            saveBest(folds.defects*100000+collision.hits);
          }catch{
            collision.complete=false;
          }

          if(!folds.defects&&!collision.hits&&collision.complete)break;
        }

        for(const i of collision.ids)seeds.add(i);

        if(!seeds.size){
          if(!sourceQuery||!outerQuery)break;
          continue;
        }

        intersectionCorrections+=seeds.size;
        addRegion(seeds,3);

        await relaxRegion(
          pass<6?2:3,
          pass<4?.28:pass<9?.4:.52
        );
      }

      folds=inspectFolds();

      try{
        collision=inspectCollisions();
        saveBest(folds.defects*100000+collision.hits);
      }catch{
        collision.complete=false;
      }

      const finalScore=folds.defects*100000+collision.hits;

      if(bestSaved&&bestScore<finalScore){
        for(let i=0;i<count;i++){
          outer[i].set(
            bestPositions[i*3],
            bestPositions[i*3+1],
            bestPositions[i*3+2]
          );
        }

        refreshOffsets();
        folds=inspectFolds();

        try{
          collision=inspectCollisions();
        }catch{
          collision.complete=false;
        }
      }

      remainingFoldedFaces=folds.defects;
      remainingIntersections=collision.hits;
      collisionValidationComplete=
        collision.complete&&!remainingFoldedFaces&&!remainingIntersections;

      await checkpoint('Контроль толщины на вершинах и гранях…',true);

      let minimum=Infinity;
      let maximum=0;
      let squaredError=0;
      let samples=0;
      let thicknessViolations=0;

      const samplePoint=V();
      const measureTarget={};

      function measure(point,fallback){
        const distance=sourceQuery
          ?nearestDistance(sourceQuery,point,fallback,measureTarget)
          :fallback;

        if(sourceQuery)distanceQueries++;
        if(!Number.isFinite(distance))return;

        minimum=Math.min(minimum,distance);
        maximum=Math.max(maximum,distance);
        squaredError+=(distance-targetThickness)**2;
        samples++;

        if(Math.abs(distance-targetThickness)>tolerance){
          thicknessViolations++;
        }
      }

      const vertexStride=Math.max(1,Math.ceil(count/4096));
      const faceStride=Math.max(1,Math.ceil(faceCount/2048));

      for(let i=0;i<count;i+=vertexStride){
        measure(outer[i],offsets[i].length());

        if((samples&255)===0){
          await checkpoint('Контроль толщины…');
        }
      }

      for(let f=0;f<faceCount;f+=faceStride){
        const k=f*3;
        const a=indices[k],b=indices[k+1],c=indices[k+2];

        samplePoint.copy(outer[a]).add(outer[b]).add(outer[c]).multiplyScalar(1/3);
        measure(samplePoint,targetThickness);
        samplePoint.copy(outer[a]).lerp(outer[b],.5);
        measure(samplePoint,targetThickness);

        if((samples&255)===0){
          await checkpoint('Контроль толщины…');
        }
      }

      let minimumOffset=Infinity;
      let maximumDisplacement=0;
      let maximumTangentialMovement=0;

      for(let i=0;i<count;i++){
        const offset=offsets[i];
        const length=offset.length();
        const projection=offset.dot(normals[i]);

        minimumOffset=Math.min(minimumOffset,length);
        maximumDisplacement=Math.max(maximumDisplacement,length);
        maximumTangentialMovement=Math.max(
          maximumTangentialMovement,
          Math.sqrt(Math.max(0,length*length-projection*projection))
        );
      }

      if(!Number.isFinite(minimum))minimum=minimumOffset;

      mesh.outerPoints=outer;
      mesh.fixedOffsetNormals=normals;
      mesh.offsetConstraints={
        localThicknessAllowed:false,
        targetThickness,
        thicknessTolerance:tolerance,
        thicknessViolations,
        minimumOffset,
        maximumDisplacement,
        intersectionCorrections,
        remainingIntersections,
        remainingFoldedFaces,
        collisionValidationComplete,
        validationMode:'regularized-offset-boundary-fairing'
      };

      return {
        mesh,
        offsets,
        measured:{
          minimum,maximum,tolerance,
          allowedMinimum:Math.max(0,targetThickness-tolerance),
          allowedMaximum:targetThickness+tolerance,
          samples,badFaces:[],thicknessViolations,
          rmsError:Math.sqrt(squaredError/Math.max(1,samples))
        },
        variation:Math.max(
          Math.abs(targetThickness-minimum),
          Math.abs(maximum-targetThickness)
        ),
        maximumTangentialMovement,
        maximumDisplacement,
        minimumOffset,
        locallyReduced:0,
        distanceQueries,
        intersectionCorrections,
        remainingIntersections,
        remainingFoldedFaces,
        collisionValidationComplete
      };
    }finally{
      sourceQuery?.dispose();
      outerQuery?.dispose();
    }
  }

  function pointSegmentDistanceSquared(point,a,b){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
    const denominator=dx*dx+dy*dy+dz*dz;

    const t=denominator>0
      ?clamp(((point.x-a.x)*dx+(point.y-a.y)*dy+(point.z-a.z)*dz)/denominator,0,1)
      :0;

    const x=point.x-a.x-dx*t;
    const y=point.y-a.y-dy*t;
    const z=point.z-a.z-dz*t;

    return x*x+y*y+z*z;
  }

  function boundaryDistanceQuery(points,edges){
    const segments=edges.map(([a,b])=>{
      const p=points[a],q=points[b];

      return {
        p,q,
        minX:Math.min(p.x,q.x),
        minY:Math.min(p.y,q.y),
        minZ:Math.min(p.z,q.z),
        maxX:Math.max(p.x,q.x),
        maxY:Math.max(p.y,q.y),
        maxZ:Math.max(p.z,q.z)
      };
    });

    function build(items){
      const node={
        minX:Infinity,minY:Infinity,minZ:Infinity,
        maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity,
        left:null,right:null,items:null
      };

      for(const item of items){
        node.minX=Math.min(node.minX,item.minX);
        node.minY=Math.min(node.minY,item.minY);
        node.minZ=Math.min(node.minZ,item.minZ);
        node.maxX=Math.max(node.maxX,item.maxX);
        node.maxY=Math.max(node.maxY,item.maxY);
        node.maxZ=Math.max(node.maxZ,item.maxZ);
      }

      if(items.length<=16){
        node.items=items;
        return node;
      }

      const x=node.maxX-node.minX;
      const y=node.maxY-node.minY;
      const z=node.maxZ-node.minZ;
      const axis=x>=y&&x>=z?'X':y>=z?'Y':'Z';

      items.sort((a,b)=>
        a['min'+axis]+a['max'+axis]-b['min'+axis]-b['max'+axis]
      );

      const middle=items.length>>1;
      node.left=build(items.slice(0,middle));
      node.right=build(items.slice(middle));
      return node;
    }

    const root=segments.length?build(segments):null;
    const stack=[];

    function boxDistanceSquared(node,p){
      const x=Math.max(node.minX-p.x,0,p.x-node.maxX);
      const y=Math.max(node.minY-p.y,0,p.y-node.maxY);
      const z=Math.max(node.minZ-p.z,0,p.z-node.maxZ);
      return x*x+y*y+z*z;
    }

    return point=>{
      if(!root)return Infinity;

      let best=Infinity;
      stack.length=0;
      stack.push(root);

      while(stack.length){
        const node=stack.pop();
        if(boxDistanceSquared(node,point)>=best)continue;

        if(node.items){
          for(const item of node.items){
            best=Math.min(best,pointSegmentDistanceSquared(point,item.p,item.q));
          }
        }else{
          const left=boxDistanceSquared(node.left,point);
          const right=boxDistanceSquared(node.right,point);

          if(left<right){
            if(right<best)stack.push(node.right);
            if(left<best)stack.push(node.left);
          }else{
            if(left<best)stack.push(node.left);
            if(right<best)stack.push(node.right);
          }
        }
      }

      return Math.sqrt(best);
    };
  }

  function validateShellCandidate(candidate,expectedComponents){
    const {points,indices}=candidate;
    const topo=topology(points,indices,0,expectedComponents);

    if(!topo.closed||topo.components!==expectedComponents){
      throw Error('Оболочка не замкнута или изменилась её связность.');
    }

    const volume=signedVolume(points,indices);
    if(!Number.isFinite(volume)||Math.abs(volume)<=1e-12){
      throw Error('Некорректный объём оболочки.');
    }

    const rounded=points.map(p=>V(
      Math.fround(p.x),Math.fround(p.y),Math.fround(p.z)
    ));
    const ab=V(),ac=V();

    for(let k=0;k<indices.length;k+=3){
      const a=rounded[indices[k]];
      const b=rounded[indices[k+1]];
      const c=rounded[indices[k+2]];
      const area=ab.subVectors(b,a).cross(ac.subVectors(c,a)).lengthSq();

      if(!Number.isFinite(area)||area===0){
        throw Error('Грань оболочки вырождается в точности STL.');
      }
    }

    const query=geometryQuery(rounded,indices);
    try{
      if(collisionVertices(query,query,true,1).hits){
        throw Error('Оболочка содержит пересечение несмежных граней.');
      }
    }finally{
      query.dispose();
    }

    return candidate;
  }

  function closedLayer(inner,outer,indices,topo,requestedBevel=0){
    topo||=topology(inner,indices);

    const epsilon=Math.max(1e-9,meshSize()*1e-10);
    const bevel=Math.max(0,Number(requestedBevel)||0);
    const count=inner.length;

    if(outer.length!==count||!topo.valid){
      throw Error('Некорректная поверхность для замыкания.');
    }

    if(bevel<=epsilon||!topo.boundaryEdges.length){
      const points=new Array(count*2);
      const result=[];

      for(let i=0;i<count;i++){
        if(!finitePoint(inner[i])||!finitePoint(outer[i])){
          throw Error('Некорректные координаты оболочки.');
        }

        points[i]=inner[i].clone();
        points[i+count]=outer[i].clone();
      }

      for(let k=0;k<indices.length;k+=3){
        const a=indices[k],b=indices[k+1],c=indices[k+2];
        result.push(a+count,b+count,c+count,a,c,b);
      }

      for(const [a,b] of topo.boundaryEdges){
        result.push(a,b,b+count,a,b+count,a+count);
      }

      return {
        points,indices:result,
        bevelApplied:0,bevelMinimumRadius:0,bevelMaximumRadius:0,
        bevelReduced:false,bevelSuppressed:false,bevelType:'none',
        bevelWidthScale:1,bevelProfileSegments:0,
        boundaryMode:'straight-normal-extrusion',
        edgeSurfaceTrimmed:false,contourPreserved:true,
        fullEndRounded:false
      };
    }

    const boundary=new Uint8Array(count);
    const boundaryEdges=new Set();

    for(const [a,b] of topo.boundaryEdges){
      boundary[a]=boundary[b]=1;
      boundaryEdges.add(edgeKey(a,b));
    }

    const distanceQuery=boundaryDistanceQuery(inner,topo.boundaryEdges);
    const low=inner.map(p=>p.clone());
    const high=outer.map(p=>p.clone());
    const widths=[];
    const distances=[];
    let prepared=Array.from(indices);

    function width(p,q){
      return Math.max(epsilon,Math.min(bevel,p.distanceTo(q)*.5));
    }

    for(let i=0;i<count;i++){
      widths.push(width(low[i],high[i]));
      distances.push(boundary[i]?0:distanceQuery(low[i]));
    }

    function append(p,q,d=null){
      const i=low.length;
      low.push(p);
      high.push(q);
      widths.push(width(p,q));
      distances.push(d===null?distanceQuery(p):d);
      return i;
    }

    function splitTriangle(result,a,b,c,ab,bc,ca){
      const mask=
        (ab!==undefined?1:0)|
        (bc!==undefined?2:0)|
        (ca!==undefined?4:0);

      if(mask===0){
        result.push(a,b,c);
      }else if(mask===1){
        result.push(a,ab,c,ab,b,c);
      }else if(mask===2){
        result.push(b,bc,a,bc,c,a);
      }else if(mask===4){
        result.push(c,ca,b,ca,a,b);
      }else if(mask===3){
        result.push(b,bc,ab,a,ab,c,ab,bc,c);
      }else if(mask===6){
        result.push(c,ca,bc,b,bc,a,bc,ca,a);
      }else if(mask===5){
        result.push(a,ab,ca,c,ca,b,ca,ab,b);
      }else{
        result.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
      }
    }

    function prepareRounded(){
      for(let pass=0;pass<2;pass++){
        const splits=new Map();
        const scanned=new Set();

        for(let k=0;k<prepared.length;k+=3){
          const a=prepared[k],b=prepared[k+1],c=prepared[k+2];

          for(const [u,v] of [[a,b],[b,c],[c,a]]){
            const key=edgeKey(u,v);
            if(scanned.has(key))continue;
            scanned.add(key);
            if(boundaryEdges.has(key))continue;

            const p=low[u].clone().lerp(low[v],.5);
            const d=distanceQuery(p);

            if(distances[u]===0&&distances[v]===0){
              if(!Number.isFinite(d)||d<=epsilon){
                throw Error('Внутренняя хорда совпадает с контуром.');
              }

              splits.set(key,append(p,high[u].clone().lerp(high[v],.5),d));
              continue;
            }

            const localWidth=Math.min(widths[u],widths[v]);
            const interpolated=(distances[u]+distances[v])*.5;
            const near=Math.min(distances[u],distances[v],d)<localWidth*1.5;
            const nonlinear=Math.abs(d-interpolated)>localWidth*.1;

            if(
              near&&
              nonlinear&&
              low[u].distanceTo(low[v])>localWidth*.3
            ){
              splits.set(key,append(p,high[u].clone().lerp(high[v],.5),d));
            }
          }
        }

        if(!splits.size)break;

        const next=[];

        for(let k=0;k<prepared.length;k+=3){
          const a=prepared[k],b=prepared[k+1],c=prepared[k+2];

          splitTriangle(
            next,a,b,c,
            splits.get(edgeKey(a,b)),
            splits.get(edgeKey(b,c)),
            splits.get(edgeKey(c,a))
          );
        }

        prepared=next;
      }

      const supported=[];

      for(let k=0;k<prepared.length;k+=3){
        const a=prepared[k],b=prepared[k+1],c=prepared[k+2];

        if(distances[a]===0&&distances[b]===0&&distances[c]===0){
          const center=append(
            low[a].clone().add(low[b]).add(low[c]).multiplyScalar(1/3),
            high[a].clone().add(high[b]).add(high[c]).multiplyScalar(1/3)
          );

          if(distances[center]<=epsilon){
            throw Error('Кромка содержит вырожденный участок.');
          }

          supported.push(a,b,center,b,c,center,c,a,center);
        }else{
          supported.push(a,b,c);
        }
      }

      return supported;
    }

    function buildRounded(scale,supported){
      const p0=low.slice();
      const p1=high.slice();
      const localWidths=widths.map(w=>w*scale);
      const values=distances.map((d,i)=>d/localWidths[i]);
      const intersections=new Map();
      const surface=[];
      const levels=[];

      for(let i=1;i<=ROUND_SEGMENTS;i++){
        levels.push(i===ROUND_SEGMENTS?1:1-Math.cos(i*Math.PI/(2*ROUND_SEGMENTS)));
      }

      for(let i=0;i<values.length;i++){
        for(const level of levels){
          if(Math.abs(values[i]-level)<1e-10){
            values[i]=level;
            break;
          }
        }
      }

      function clean(polygon){
        const result=[];

        for(const i of polygon){
          if(result[result.length-1]!==i)result.push(i);
        }

        if(result.length>1&&result[0]===result[result.length-1]){
          result.pop();
        }

        return result;
      }

      function crossing(a,b,level,levelIndex){
        if(values[a]===level)return a;
        if(values[b]===level)return b;

        const key=levelIndex+':'+edgeKey(a,b);
        const previous=intersections.get(key);
        if(previous!==undefined)return previous;

        const denominator=values[b]-values[a];

        if(Math.abs(denominator)<1e-20){
          throw Error('Не удалось согласовать профиль скругления.');
        }

        const t=clamp((level-values[a])/denominator,0,1);
        const i=p0.length;

        p0.push(p0[a].clone().lerp(p0[b],t));
        p1.push(p1[a].clone().lerp(p1[b],t));
        localWidths.push(lerp(localWidths[a],localWidths[b],t));
        values.push(level);
        intersections.set(key,i);
        return i;
      }

      function triangulate(polygon){
        const ids=clean(polygon);
        if(ids.length<3)return;

        const normal=V();

        for(let i=0;i<ids.length;i++){
          const a=p0[ids[i]];
          const b=p0[ids[(i+1)%ids.length]];
          normal.x+=(a.y-b.y)*(a.z+b.z);
          normal.y+=(a.z-b.z)*(a.x+b.x);
          normal.z+=(a.x-b.x)*(a.y+b.y);
        }

        if(normal.lengthSq()<=epsilon**4){
          throw Error('Вырожденная грань в полосе скругления.');
        }

        normal.normalize();

        while(ids.length>3){
          let best=-1;
          let bestScore=Infinity;

          for(let i=0;i<ids.length;i++){
            const a=ids[(i+ids.length-1)%ids.length];
            const b=ids[i];
            const c=ids[(i+1)%ids.length];
            const ab=V().subVectors(p0[b],p0[a]);
            const bc=V().subVectors(p0[c],p0[b]);
            const area=ab.cross(bc).dot(normal);

            if(area<=epsilon*epsilon)continue;

            const score=(
              p0[a].distanceToSquared(p0[c])+
              p1[a].distanceToSquared(p1[c])
            )/Math.max(area,epsilon*epsilon);

            if(score<bestScore){
              bestScore=score;
              best=i;
            }
          }

          if(best<0){
            throw Error('Не удалось триангулировать полосу скругления.');
          }

          const a=ids[(best+ids.length-1)%ids.length];
          const b=ids[best];
          const c=ids[(best+1)%ids.length];

          surface.push(a,b,c);
          ids.splice(best,1);
        }

        surface.push(ids[0],ids[1],ids[2]);
      }

      for(let k=0;k<supported.length;k+=3){
        let polygon=[supported[k],supported[k+1],supported[k+2]];

        for(let levelIndex=0;levelIndex<levels.length;levelIndex++){
          if(polygon.length<3)break;

          const level=levels[levelIndex];
          let minimum=Infinity;
          let maximum=-Infinity;

          for(const i of polygon){
            minimum=Math.min(minimum,values[i]);
            maximum=Math.max(maximum,values[i]);
          }

          if(minimum>=level)continue;

          if(maximum<=level){
            triangulate(polygon);
            polygon=[];
            break;
          }

          const below=[];
          const above=[];

          for(let corner=0;corner<polygon.length;corner++){
            const a=polygon[corner];
            const b=polygon[(corner+1)%polygon.length];
            const da=values[a]-level;
            const db=values[b]-level;

            if(da<=0)below.push(a);
            if(da>=0)above.push(a);

            if((da<0&&db>0)||(da>0&&db<0)){
              const i=crossing(a,b,level,levelIndex);
              below.push(i);
              above.push(i);
            }
          }

          triangulate(below);
          polygon=clean(above);
        }

        triangulate(polygon);
      }

      const points=[];
      const result=[];
      const lower=new Int32Array(p0.length);
      const upper=new Int32Array(p0.length);
      lower.fill(-1);
      upper.fill(-1);

      let minimumRadius=Infinity;
      let maximumRadius=0;

      function pair(i){
        if(lower[i]>=0)return;

        const thickness=p0[i].distanceTo(p1[i]);

        if(!Number.isFinite(thickness)||thickness<=epsilon){
          throw Error('Нулевая толщина возле кромки.');
        }

        const u=clamp(values[i],0,1);
        const profile=Math.sqrt(Math.max(0,u*(2-u)));
        const inset=.5*(1-profile);

        lower[i]=points.length;
        points.push(p0[i].clone().lerp(p1[i],inset));

        if(values[i]===0){
          upper[i]=lower[i];
          minimumRadius=Math.min(minimumRadius,localWidths[i]);
          maximumRadius=Math.max(maximumRadius,localWidths[i]);
        }else{
          upper[i]=points.length;
          points.push(p0[i].clone().lerp(p1[i],1-inset));
        }
      }

      for(let k=0;k<surface.length;k+=3){
        const a=surface[k],b=surface[k+1],c=surface[k+2];

        pair(a);
        pair(b);
        pair(c);

        result.push(
          upper[a],upper[b],upper[c],
          lower[a],lower[c],lower[b]
        );
      }

      const compact=compactPatch(points,null,result);
      const validation=topology(compact.points,compact.indices,0,topo.components);

      if(
        !validation.closed||
        validation.components!==topo.components
      ){
        throw Error('Не удалось получить замкнутый округлый торец.');
      }

      for(let k=0;k<compact.indices.length;k+=3){
        const a=compact.points[compact.indices[k]];
        const b=compact.points[compact.indices[k+1]];
        const c=compact.points[compact.indices[k+2]];

        const area=V().subVectors(b,a).cross(V().subVectors(c,a)).lengthSq();

        if(!Number.isFinite(area)||area<=epsilon**4){
          throw Error('Скругление содержит вырожденные грани.');
        }
      }

      return {
        points:compact.points,
        indices:compact.indices,
        bevelApplied:maximumRadius,
        bevelMinimumRadius:Number.isFinite(minimumRadius)?minimumRadius:0,
        bevelMaximumRadius:maximumRadius,
        bevelReduced:scale<1||maximumRadius<bevel-epsilon,
        bevelSuppressed:false,
        bevelType:'conforming-full-elliptic-round',
        bevelWidthScale:maximumRadius/Math.max(bevel,epsilon),
        bevelProfileSegments:ROUND_SEGMENTS*2,
        boundaryMode:'continuous-rounded-end',
        edgeSurfaceTrimmed:true,
        contourPreserved:true,
        fullEndRounded:true
      };
    }

    let lastError=null;

    try{
      const supported=prepareRounded();

      for(const scale of [1,.75,.5,.35,.25,.125]){
        try{
          return validateShellCandidate(
            buildRounded(scale,supported),
            topo.components
          );
        }catch(error){
          if(error.name==='AbortError')throw error;
          lastError=error;
        }
      }
    }catch(error){
      if(error.name==='AbortError')throw error;
      lastError=error;
    }

    try{
      const straight=closedLayer(inner,outer,indices,topo,0);
      validateShellCandidate(straight,topo.components);

      return {
        ...straight,
        bevelReduced:true,
        bevelSuppressed:true,
        bevelWidthScale:0,
        boundaryMode:'validated-straight-fallback'
      };
    }catch(error){
      if(error.name==='AbortError')throw error;

      throw Error(
        'Не удалось замкнуть оболочку без пересечений. '+
        'Округлый торец: '+(lastError?.message||'не построен')+
        ' Прямой торец: '+(error?.message||String(error))
      );
    }
  }

  function clipScalarPatch(source,inputValues){
    const epsilon=Math.max(1e-9,meshSize()*1e-10);
    const values=new Float64Array(inputValues.length);

    for(let i=0;i<values.length;i++){
      const x=inputValues[i];
      values[i]=Number.isFinite(x)?Math.abs(x)<=epsilon?0:x:x===Infinity?1:-1;
    }

    const points=[];
    const offsets=[];
    const indices=[];
    const originals=new Int32Array(source.points.length);
    originals.fill(-1);
    const intersections=new Map();

    function original(i){
      if(originals[i]>=0)return originals[i];

      const mapped=points.length;
      originals[i]=mapped;
      points.push(source.points[i].clone());
      offsets.push(source.offsets[i].clone());
      return mapped;
    }

    function intersection(a,b){
      if(values[a]===0)return original(a);
      if(values[b]===0)return original(b);

      const key=edgeKey(a,b);
      const previous=intersections.get(key);
      if(previous!==undefined)return previous;

      const denominator=values[a]-values[b];
      const t=Math.abs(denominator)>1e-20
        ?clamp(values[a]/denominator,0,1)
        :.5;

      const mapped=points.length;
      points.push(source.points[a].clone().lerp(source.points[b],t));
      offsets.push(source.offsets[a].clone().lerp(source.offsets[b],t));
      intersections.set(key,mapped);
      return mapped;
    }

    const areaEpsilon=meshSize()**4*1e-36;

    for(let k=0;k<source.indices.length;k+=3){
      const triangle=[source.indices[k],source.indices[k+1],source.indices[k+2]];
      const polygon=[];

      for(let corner=0;corner<3;corner++){
        const a=triangle[corner],b=triangle[(corner+1)%3];
        const insideA=values[a]>=0;
        const insideB=values[b]>=0;

        if(insideA)polygon.push(original(a));
        if(insideA!==insideB)polygon.push(intersection(a,b));
      }

      const clean=[];

      for(const i of polygon){
        if(clean[clean.length-1]!==i)clean.push(i);
      }

      if(clean.length>1&&clean[0]===clean[clean.length-1])clean.pop();

      for(let i=1;i+1<clean.length;i++){
        const a=clean[0],b=clean[i],c=clean[i+1];
        if(a===b||b===c||c===a)continue;

        const area=V().subVectors(points[b],points[a])
          .cross(V().subVectors(points[c],points[a]))
          .lengthSq();

        if(area>areaEpsilon)indices.push(a,b,c);
      }
    }

    if(!indices.length)return null;

    const result=compactPatch(points,offsets,indices);
    result.topology=topology(result.points,result.indices);
    return result;
  }

  function cavityPatch(mesh,offsets,inset,wall=value('wallThickness',1.2)){
    const topo=mesh.topology||topology(mesh.points,mesh.indices);
    const distance=boundaryDistanceQuery(mesh.points,topo.boundaryEdges);

    let patch=clipScalarPatch({
      points:mesh.points,
      indices:mesh.indices,
      offsets
    },mesh.points.map((point,i)=>
      Math.min(
        distance(point)-inset,
        offsets[i].length()-2*wall-Math.max(.12,wall*.1)
      )
    ));

    if(!patch)return null;

    let innerQuery=null;
    let outerQuery=null;

    try{
      const outer=mesh.outerPoints||mesh.points.map((p,i)=>p.clone().add(offsets[i]));
      innerQuery=geometryQuery(mesh.points,mesh.indices);
      outerQuery=geometryQuery(outer,mesh.indices);

      const clearance=wall+Math.max(.08,wall*.06);
      const midpoint=V();
      const firstTarget={};
      const secondTarget={};
      const available=new Float64Array(patch.points.length);

      for(let i=0;i<patch.points.length;i++){
        midpoint.copy(patch.points[i]).addScaledVector(patch.offsets[i],.5);
        const a=nearestDistance(innerQuery,midpoint,0,firstTarget);
        const b=nearestDistance(outerQuery,midpoint,0,secondTarget);
        available[i]=Math.min(a,b)-clearance;
      }

      patch=clipScalarPatch(patch,available);
    }catch(error){
      if(error.name==='AbortError')throw error;
      return null;
    }finally{
      innerQuery?.dispose();
      outerQuery?.dispose();
    }

    if(patch){
      patch.inset=inset;
      patch.includesLower=!!mesh.lowerActive;
      patch.locallySolidThinAreas=true;
    }

    return patch;
  }

  function cavityLayers(base,cavity,wall){
    const outer=base.points.map((point,i)=>point.clone().add(base.offsets[i]));
    let innerQuery=null;
    let outerQuery=null;

    const low=[];
    const high=[];
    const validity=new Float64Array(cavity.points.length);
    const clearance=wall+Math.max(.035,wall*.025);
    const targetA={};
    const targetB={};
    const candidate=V();

    let innerMinimum=Infinity;
    let outerMinimum=Infinity;

    try{
      innerQuery=geometryQuery(base.points,base.indices);
      outerQuery=geometryQuery(outer,base.indices);

      for(let i=0;i<cavity.points.length;i++){
        const p=cavity.points[i];
        const d=cavity.offsets[i];
        const length=d.length();

        let first=clamp(clearance/Math.max(length,1e-12),0,.5);
        let last=1-first;
        let valid=false;
        let firstDistance=0;
        let lastDistance=0;

        for(let iteration=0;iteration<6;iteration++){
          candidate.copy(p).addScaledVector(d,first);
          firstDistance=nearestDistance(innerQuery,candidate,0,targetA);
          const firstOther=nearestDistance(outerQuery,candidate,0,targetB);

          candidate.copy(p).addScaledVector(d,last);
          lastDistance=nearestDistance(outerQuery,candidate,0,targetB);
          const lastOther=nearestDistance(innerQuery,candidate,0,targetA);

          valid=
            firstDistance>=wall&&lastDistance>=wall&&
            firstOther>=wall&&lastOther>=wall&&
            last-first>1e-5;

          if(valid)break;

          first=Math.min(.5,first+Math.max(
            .008,
            (clearance-firstDistance)/Math.max(length,1e-12)
          ));

          last=Math.max(.5,last-Math.max(
            .008,
            (clearance-lastDistance)/Math.max(length,1e-12)
          ));
        }

        low.push(p.clone().addScaledVector(d,first));
        high.push(p.clone().addScaledVector(d,last));
        validity[i]=valid?1:-1;

        if(valid){
          innerMinimum=Math.min(innerMinimum,firstDistance);
          outerMinimum=Math.min(outerMinimum,lastDistance);
        }
      }
    }catch(error){
      if(error.name==='AbortError')throw error;

      for(let i=low.length;i<cavity.points.length;i++){
        low.push(cavity.points[i].clone().addScaledVector(cavity.offsets[i],.49));
        high.push(cavity.points[i].clone().addScaledVector(cavity.offsets[i],.51));
      }

      validity.fill(-1);
    }finally{
      innerQuery?.dispose();
      outerQuery?.dispose();
    }

    return {
      inner:low,
      outer:high,
      validity,
      innerMinimum:Number.isFinite(innerMinimum)?innerMinimum:0,
      outerMinimum:Number.isFinite(outerMinimum)?outerMinimum:0
    };
  }

  function safeCavity(base,cavity,wall){
    if(!cavity)return null;

    const layers=cavityLayers(base,cavity,wall);
    let allValid=true;
    let someValid=false;

    for(const x of layers.validity){
      if(x<0)allValid=false;
      else someValid=true;
    }

    if(!someValid)return null;
    if(allValid)return {patch:cavity,layers};

    const validFaces=[];

    for(let k=0;k<cavity.indices.length;k+=3){
      const a=cavity.indices[k],b=cavity.indices[k+1],c=cavity.indices[k+2];

      if(layers.validity[a]>0&&layers.validity[b]>0&&layers.validity[c]>0){
        validFaces.push(a,b,c);
      }
    }

    if(!validFaces.length)return null;

    const mapping=new Int32Array(cavity.points.length);
    mapping.fill(-1);

    const points=[];
    const offsets=[];
    const inner=[];
    const outer=[];
    const indices=[];

    for(const i of validFaces){
      let j=mapping[i];

      if(j<0){
        j=points.length;
        mapping[i]=j;
        points.push(cavity.points[i].clone());
        offsets.push(cavity.offsets[i].clone());
        inner.push(layers.inner[i].clone());
        outer.push(layers.outer[i].clone());
      }

      indices.push(j);
    }

    const patch={
      ...cavity,
      points,
      offsets,
      indices,
      topology:topology(points,indices),
      locallySolidThinAreas:true
    };

    if(!patch.topology.valid)return null;

    return {
      patch,
      layers:{
        inner,
        outer,
        innerMinimum:layers.innerMinimum,
        outerMinimum:layers.outerMinimum
      }
    };
  }

  function assembleVolume(base,cavity,parameters,cachedShell=null){
    const topo=base.topology||topology(base.points,base.indices);
    const outer=base.points.map((point,i)=>point.clone().add(base.offsets[i]));

    const shell=cachedShell
      ?{
        ...cachedShell,
        points:cachedShell.points.map(point=>point.clone()),
        indices:Array.from(cachedShell.indices)
      }
      :closedLayer(base.points,outer,base.indices,topo,parameters.bevel||0);

    let shellVolume=signedVolume(shell.points,shell.indices);

    if(shellVolume<0){
      reverse(shell.indices);
      shellVolume=-shellVolume;
    }

    if(!Number.isFinite(shellVolume)||shellVolume<=1e-12){
      throw Error('В исходной поверхности недостаточно геометрии для объёма.');
    }

    const shellValidation=topology(shell.points,shell.indices,0,null);

    if(!shellValidation.closed){
      throw Error('Наружная оболочка не замкнута.');
    }

    const result={
      ...parameters,
      points:shell.points,
      indices:shell.indices,
      shellIndexCount:shell.indices.length,
      cavityIndexCount:0,
      shellVolume,
      materialVolume:shellVolume,
      cavityVolume:0,
      cavityComponents:0,
      hollow:false,
      requestedHollow:!!cavity||!!parameters.requestedHollow,
      bevelApplied:shell.bevelApplied||0,
      bevelReduced:!!shell.bevelReduced,
      bevelSuppressed:!!shell.bevelSuppressed,
      bevelType:shell.bevelType||'none',
      bevelMinimumRadius:shell.bevelMinimumRadius||0,
      bevelMaximumRadius:shell.bevelMaximumRadius||0,
      bevelWidthScale:shell.bevelWidthScale??1,
      bevelProfileSegments:shell.bevelProfileSegments||0,
      fullEndRounded:!!shell.fullEndRounded,
      boundaryMode:shell.boundaryMode,
      edgeSurfaceTrimmed:!!shell.edgeSurfaceTrimmed,
      innerSurfacePreserved:!shell.edgeSurfaceTrimmed,
      sourceSurfacePreserved:!parameters.sourceModified,
      contourPreserved:!!shell.contourPreserved,
      cavityLayers:null,
      effectiveCavityPatch:null,
      cavityLocallyRepaired:false
    };

    if(cavity){
      try{
        const safe=safeCavity(base,cavity,parameters.wall);

        if(safe){
          const patch=safe.patch;
          const layers=safe.layers;
          const voidMesh=closedLayer(
            layers.inner,layers.outer,patch.indices,patch.topology,0
          );

          const voidValidation=topology(voidMesh.points,voidMesh.indices,0,null);

          if(!voidValidation.closed){
            throw Error('Полость не замкнута.');
          }

          let shellQuery=null;
          let voidQuery=null;

          try{
            shellQuery=geometryQuery(shell.points,shell.indices);
            voidQuery=geometryQuery(voidMesh.points,voidMesh.indices);

            if(
              collisionVertices(voidQuery,voidQuery,true,1).hits||
              collisionVertices(shellQuery,voidQuery,false,1).hits
            ){
              throw Error('Полость пересекает оболочку или саму себя.');
            }
          }finally{
            shellQuery?.dispose();
            voidQuery?.dispose();
          }

          let cavityVolume=signedVolume(voidMesh.points,voidMesh.indices);

          if(cavityVolume>0)reverse(voidMesh.indices);
          cavityVolume=Math.abs(cavityVolume);

          if(
            Number.isFinite(cavityVolume)&&
            cavityVolume>0&&cavityVolume<shellVolume
          ){
            const shift=result.points.length;

            for(const point of voidMesh.points)result.points.push(point);
            for(const index of voidMesh.indices)result.indices.push(index+shift);

            patch.innerPoints=layers.inner;
            patch.outerPoints=layers.outer;

            result.hollow=true;
            result.cavityIndexCount=voidMesh.indices.length;
            result.cavityVolume=cavityVolume;
            result.cavityComponents=patch.topology.components;
            result.materialVolume=shellVolume-cavityVolume;
            result.innerWallMinimum=layers.innerMinimum;
            result.outerWallMinimum=layers.outerMinimum;
            result.cavityLayers=layers;
            result.effectiveCavityPatch=patch;
            result.cavityLocallyRepaired=patch!==cavity;
          }
        }
      }catch(error){
        if(error.name==='AbortError')throw error;
        result.cavityLocallyRepaired=true;
      }
    }

    result.lowerHollow=!!result.hollow&&!!parameters.lowerHollow;
    result.topologyValidation=topology(result.points,result.indices,0,null);
    result.meshClosed=result.topologyValidation.closed;
    result.fullIntersectionValidation=false;

    if(!result.meshClosed){
      throw Error('Собранный объём содержит незамкнутые рёбра.');
    }

    return result;
  }

  async function buildArcShell(source,thickness,bevel){
    const check=operationGuard();

    A.status?.('Расчёт наружных дуг: 10% / 10%…');
    await pause();
    check();

    const guide=A.buildOuterArcMesh(source);

    if(guide.points.length!==source.points.length){
      throw Error('Наружная сетка не согласована с посадочной.');
    }

    for(let i=0;i<guide.points.length;i++){
      if(!finitePoint(guide.points[i])){
        throw Error(`Некорректная вершина наружных дуг: ${i}.`);
      }
    }

    const mesh=repairSource(source);
    const {points,indices,topology:topo,sourceVertexIds}=mesh;
    const guidePoints=sourceVertexIds.map(i=>guide.points[i].clone());
    const innerNormals=geometricNormals(points,indices);
    const epsilon=Math.max(1e-8,meshSize()*1e-9);
    const center=source.hullCenter;

    let regularized=null;
    let accepted=null;
    let straightFallback=null;
    let lastError=null;

    async function tryShell(outer,mode){
      check();
      const offsets=outer.map((point,i)=>point.clone().sub(points[i]));

      for(let i=0;i<offsets.length;i++){
        if(!finitePoint(offsets[i])||offsets[i].dot(innerNormals[i])<=epsilon){
          throw Error('Наружная поверхность заходит за посадочную.');
        }
      }

      A.status?.(bevel>0
        ?'Сшивка наружных дуг и проверка торца…'
        :'Сшивка наружных дуг…');
      await pause();
      check();

      const shell=closedLayer(points,outer,indices,topo,bevel);

      if(bevel<=Math.max(1e-9,meshSize()*1e-10)||!topo.boundaryEdges.length){
        validateShellCandidate(shell,topo.components);
      }

      const candidate={outer,offsets,shell,mode};

      if(shell.bevelSuppressed){
        straightFallback??=candidate;
        return null;
      }

      return candidate;
    }

    try{
      regularized=await buildOffsets({
        ...mesh,
        points:guidePoints,
        hullCenter:guide.hullCenter||center
      },thickness);
      check();

      const offsetMesh=regularized.mesh;
      const outer=new Array(points.length);

      for(let i=0;i<offsetMesh.sourceVertexIds.length;i++){
        outer[offsetMesh.sourceVertexIds[i]]=offsetMesh.outerPoints[i];
      }

      for(let i=0;i<outer.length;i++){
        if(!finitePoint(outer[i])){
          throw Error('Потеряно соответствие вершин наружных дуг.');
        }
      }

      accepted=await tryShell(outer,'outer-arcs-normal-offset');
    }catch(error){
      if(error.name==='AbortError')throw error;
      lastError=error;
    }

    if(!accepted&&finitePoint(center)){
      const radii=guidePoints
        .map(p=>Math.hypot(p.x-center.x,p.y-center.y))
        .sort((a,b)=>a-b);
      const referenceRadius=radii[radii.length>>1];

      if(referenceRadius>epsilon){
        for(const multiplier of [1,1.25,1.5,2]){
          const scale=1+thickness*multiplier/referenceRadius;
          const outer=guidePoints.map(p=>V(
            center.x+(p.x-center.x)*scale,
            center.y+(p.y-center.y)*scale,
            p.z
          ));

          try{
            accepted=await tryShell(outer,'outer-arcs-horizontal-expansion');
            if(accepted)break;
          }catch(error){
            if(error.name==='AbortError')throw error;
            lastError=error;
          }
        }
      }
    }

    accepted??=straightFallback;

    if(!accepted){
      throw Error(
        'Не удалось построить оболочку по наружным дугам 10% / 10%. '+
        (lastError?.message||'Проверьте форму и толщину.')
      );
    }

    const {outer,offsets,shell,mode}=accepted;
    mesh.outerPoints=outer;

    const query=geometryQuery(points,indices);
    const target={};
    const sample=V();
    const tolerance=Math.max(.025,thickness*.015);

    let minimum=Infinity;
    let maximum=0;
    let minimumOffset=Infinity;
    let maximumDisplacement=0;
    let maximumTangentialMovement=0;
    let squaredError=0;
    let samples=0;
    let thicknessViolations=0;

    function measure(point){
      const hit=query.tree.closestPointToPoint(point,target);

      if(!hit||!Number.isFinite(hit.distance)){
        throw Error('Не удалось измерить зазор между поверхностями.');
      }

      const distance=hit.distance;
      minimum=Math.min(minimum,distance);
      maximum=Math.max(maximum,distance);
      squaredError+=(distance-thickness)**2;
      if(Math.abs(distance-thickness)>tolerance)thicknessViolations++;
      samples++;
    }

    try{
      const stride=Math.max(1,Math.ceil(points.length/4096));
      const faceStride=Math.max(1,Math.ceil(indices.length/3/2048));

      for(let i=0;i<offsets.length;i++){
        const lengthSquared=offsets[i].lengthSq();
        const length=Math.sqrt(lengthSquared);
        const normalComponent=offsets[i].dot(innerNormals[i]);

        minimumOffset=Math.min(minimumOffset,length);
        maximumDisplacement=Math.max(maximumDisplacement,length);
        maximumTangentialMovement=Math.max(
          maximumTangentialMovement,
          Math.sqrt(Math.max(0,lengthSquared-normalComponent**2))
        );

        if(i%stride===0)measure(outer[i]);
      }

      for(let k=0;k<indices.length;k+=faceStride*3){
        const a=outer[indices[k]];
        const b=outer[indices[k+1]];
        const c=outer[indices[k+2]];
        measure(sample.copy(a).add(b).add(c).multiplyScalar(1/3));
        measure(sample.copy(a).lerp(b,.5));
      }
    }finally{
      query.dispose();
    }

    check();

    return {
      mesh,offsets,shell,mode,
      outerDiagonalA:guide.diagonalA,
      outerDiagonalB:guide.diagonalB,
      minimumOffset,
      maximumDisplacement,
      maximumTangentialMovement,
      distanceQueries:samples,
      intersectionCorrections:mode==='outer-arcs-normal-offset'
        ?regularized.intersectionCorrections:0,
      measured:{
        minimum,maximum,tolerance,thicknessViolations,
        rmsError:Math.sqrt(squaredError/Math.max(1,samples))
      }
    };
  }

  function buildLandingSurface(preview=S.meshData){
    requireCurrentCalibration();

    if(!preview?.preview||preview!==S.meshData){
      throw Error('Сначала обновите посадочные дуги.');
    }

    const cached=landingSurfaceCache.get(preview);
    if(cached)return cached;

    const data=A.sampleLandingArcs(preview);
    const {points,indices,s:{columns,rows}}=data;

    for(let row=0;row<rows;row++){
      const start=row*columns;
      const below=start+columns;

      for(let col=0;col<columns;col++){
        const next=(col+1)%columns;
        A.appendCell(points,indices,start+col,start+next,below+col,below+next);
      }
    }

    A.validateUpperArcFaces(points,indices,data.hullCenter);
    data.upperIndexCount=indices.length;

    A.sampleLandingLowerArcs(data);

    const {
      lowerChains,lowerDepths,neckArcColumns,neckSurfaceColumns,lowerFaceRegions
    }=data;

    for(let col=0;col<columns;col++){
      const next=(col+1)%columns;
      if(!lowerDepths[col]&&!lowerDepths[next])continue;

      const start=indices.length;
      A.triangulateLowerStrip(points,indices,lowerChains[col],lowerChains[next]);

      const region=neckArcColumns[col]&&neckArcColumns[next]
        ?'neck'
        :!neckSurfaceColumns[col]&&!neckSurfaceColumns[next]?'temple':'transition';

      for(let i=start;i<indices.length;i+=3)lowerFaceRegions.push(region);
    }

    A.applyNeckArcTilt(data);

    if(A.hasSelfIntersection(points,indices)){
      throw Error(
        'Посадочная поверхность самопересекается. '+
        'Уменьшите сведение, наклон по X, ширину, обхват, подворот края '+
        'или смещения управляющих дуг.'
      );
    }

    A.applyHorizontalArcScale(data);
    const validation=topology(points,indices);

    if(!validation.valid){
      throw Error('Посадочная поверхность содержит разрывы или несогласованные грани.');
    }

    data.topology=validation;
    landingSurfaceCache.set(preview,data);
    return data;
  }

  async function buildSolid(){
    requireCurrentCalibration();
    const preview=S.meshData;
    if(!preview?.preview)throw Error('Сначала обновите посадочные дуги.');

    const thickness=Math.max(.001,value('thickness',5));
    const wall=Math.max(.001,value('wallThickness',1.2));
    const bevel=Math.max(0,value('edgeBevel',1.5));
    const requestedInset=Math.max(0,value('endWall',4.9));
    const requestedHollow=!!$('hollowUpper')?.checked;
    const check=operationGuard();

    A.status?.('Построение посадочной поверхности…');
    await pause();
    check();

    const source=buildLandingSurface(preview);
    check();

    const built=await buildArcShell(source,thickness,bevel);
    check();

    const {mesh,offsets,shell,measured}=built;
    const endInset=shell.fullEndRounded
      ?Math.max(requestedInset,shell.bevelMaximumRadius+wall)
      :requestedInset;
    const hollow=requestedHollow&&thickness>2*wall+.1;

    A.status?.(hollow?'Построение полости…':'Сборка объёма…');
    await pause();
    check();

    const cavity=hollow?cavityPatch(mesh,offsets,endInset,wall):null;

    const parameters={
      thickness,
      requestedThickness:thickness,
      requestedHollow,
      allowedThicknessVariation:Math.max(
        Math.abs(thickness-measured.minimum),
        Math.abs(thickness-measured.maximum)
      ),
      allowedThicknessMinimum:Math.max(0,thickness-measured.tolerance),
      allowedThicknessMaximum:thickness+measured.tolerance,
      wall,endInset,bevel,
      offsetMode:built.mode,
      outerDiagonalA:built.outerDiagonalA,
      outerDiagonalB:built.outerDiagonalB,
      measuredClearanceMinimum:measured.minimum,
      measuredClearanceMaximum:measured.maximum,
      thicknessRmsError:measured.rmsError,
      thicknessTolerance:measured.tolerance,
      thicknessViolations:measured.thicknessViolations,
      maximumTangentialMovement:built.maximumTangentialMovement,
      maximumDisplacement:built.maximumDisplacement,
      minimumOffset:built.minimumOffset,
      locallyReduced:0,
      distanceQueries:built.distanceQueries,
      intersectionCorrections:built.intersectionCorrections,
      collisionValidationComplete:true,
      localThicknessAllowed:true,
      sourceModified:!!mesh.repairInfo.sourceModified,
      sourceRepairInfo:mesh.repairInfo,
      hasSolidRims:false,
      calibratedUnitScale:1,
      lowerHollow:hollow&&!!mesh.lowerActive,
      contoursProtected:true
    };

    const base={
      points:mesh.points,
      indices:mesh.indices,
      offsets,
      topology:mesh.topology
    };

    const data=assembleVolume(base,cavity,parameters,shell);
    check();

    data.sourceMeshData=mesh;
    data.baseOffsets=offsets;
    data.cavityPatch=data.effectiveCavityPatch;
    data.basis=mesh.basis?.clone()||S.basis.clone();
    data.sourceRevision=S.revision;

    return data;
  }

  function getCut(solid=S.solidData){
    requireCurrentCalibration();

    const mesh=solid?.sourceMeshData;
    if(!mesh)throw Error('Сначала постройте объём для расчёта линии установки.');

    const angle=rad(value('cutAngle',0));
    const normal=V(Math.sin(angle),Math.cos(angle),0);
    let low=Infinity,high=-Infinity;

    for(const point of mesh.points){
      if(!finitePoint(point))continue;
      const coordinate=normal.dot(point);
      low=Math.min(low,coordinate);
      high=Math.max(high,coordinate);
    }

    if(!Number.isFinite(low)||!Number.isFinite(high)){
      throw Error('Нет корректных координат линии установки.');
    }

    const position=clamp(value('cutPosition',54.5),0,100);
    const gap=Math.max(.001,value('cutGap',.5));
    const frontRim=Math.max(0,value('frontRim',14));
    const backRim=Math.max(0,value('backRim',14));
    const coordinate=lerp(low,high,position/100);

    return {
      normal,coordinate,gap,frontRim,backRim,
      frontBoundary:coordinate-gap/2,
      backBoundary:coordinate+gap/2,
      frontCavityBoundary:coordinate-gap/2-frontRim,
      backCavityBoundary:coordinate+gap/2+backRim
    };
  }

  function clipPatch(
    source,normal,boundary,side,label,
    allowDisconnected=false,allowEmpty=false
  ){
    if(!source)return null;

    const result=clipScalarPatch(
      source,
      source.points.map(point=>side*(normal.dot(point)-boundary))
    );

    if(!result&&!allowEmpty)throw Error(label+': пустая область.');

    if(result&&!allowDisconnected&&result.topology.components>1){
      throw Error(label+': область распалась на несколько частей.');
    }

    return result;
  }

  function mergePatches(patches){
    const points=[];
    const offsets=[];
    const indices=[];

    for(const patch of patches){
      if(!patch)continue;
      const shift=points.length;

      for(const point of patch.points)points.push(point.clone());
      for(const offset of patch.offsets)offsets.push(offset.clone());
      for(const index of patch.indices)indices.push(index+shift);
    }

    if(!indices.length)return null;

    return {points,offsets,indices,topology:topology(points,indices)};
  }

  function planeSegments(patch,normal,boundary){
    const result=[];
    const unique=new Set();
    const epsilon=Math.max(1e-8,meshSize()*1e-9);

    const pointKey=p=>
      `${Math.round(p.x/epsilon)},${Math.round(p.y/epsilon)},${Math.round(p.z/epsilon)}`;

    for(let k=0;k<patch.indices.length;k+=3){
      const triangle=[patch.indices[k],patch.indices[k+1],patch.indices[k+2]];
      const distances=triangle.map(i=>normal.dot(patch.points[i])-boundary);

      if(
        distances.every(d=>d>epsilon)||
        distances.every(d=>d<-epsilon)||
        distances.every(d=>Math.abs(d)<=epsilon)
      )continue;

      const hits=[];

      function add(point,offset){
        for(const hit of hits){
          if(hit.point.distanceToSquared(point)<=epsilon*epsilon)return;
        }

        hits.push({point:point.clone(),offset:offset.clone()});
      }

      for(let corner=0;corner<3;corner++){
        const next=(corner+1)%3;
        const a=triangle[corner],b=triangle[next];
        const da=distances[corner],db=distances[next];

        if(Math.abs(da)<=epsilon)add(patch.points[a],patch.offsets[a]);

        if((da<-epsilon&&db>epsilon)||(da>epsilon&&db<-epsilon)){
          const t=da/(da-db);

          add(
            patch.points[a].clone().lerp(patch.points[b],t),
            patch.offsets[a].clone().lerp(patch.offsets[b],t)
          );
        }
      }

      let best=null,maximum=0;

      for(let a=0;a<hits.length;a++){
        for(let b=a+1;b<hits.length;b++){
          const distance=hits[a].point.distanceToSquared(hits[b].point);

          if(distance>maximum){
            maximum=distance;
            best=[hits[a],hits[b]];
          }
        }
      }

      if(!best||maximum<=epsilon*epsilon)continue;

      const keys=[pointKey(best[0].point),pointKey(best[1].point)];
      const key=keys[0]<keys[1]?keys.join('|'):`${keys[1]}|${keys[0]}`;

      if(unique.has(key))continue;
      unique.add(key);
      result.push(best);
    }

    return result;
  }

  const shellParameterKeys=[
    'bevelApplied','bevelMinimumRadius','bevelMaximumRadius',
    'bevelReduced','bevelSuppressed','bevelType','bevelWidthScale',
    'bevelProfileSegments','boundaryMode','edgeSurfaceTrimmed',
    'contourPreserved','fullEndRounded'
  ];

  function cachedShellFromSolid(solid){
    const compact=compactPatch(
      solid.points,null,solid.indices.slice(0,solid.shellIndexCount)
    );

    const result={points:compact.points,indices:compact.indices};

    for(const key of shellParameterKeys)result[key]=solid[key];
    return result;
  }

  function copySolidParameters(solid){
    const result={};

    for(const key of [
      'thickness','requestedThickness','requestedHollow',
      'allowedThicknessVariation','allowedThicknessMinimum',
      'allowedThicknessMaximum','wall','endInset','bevel','offsetMode',
      'measuredClearanceMinimum','measuredClearanceMaximum',
      'thicknessRmsError','thicknessTolerance','maximumTangentialMovement',
      'outerDiagonalA','outerDiagonalB','thicknessViolations',
      'maximumDisplacement','minimumOffset','locallyReduced','distanceQueries',
      'localThicknessAllowed','calibratedUnitScale','lowerHollow',
      'sourceModified','sourceRepairInfo','intersectionCorrections',
      'remainingIntersections','remainingFoldedFaces',
      'collisionValidationComplete'
    ]){
      result[key]=solid[key];
    }

    return result;
  }

  function buildSplit(solid=S.solidData){
    requireCurrentCalibration();
    if(!solid)throw Error('Сначала постройте объём.');

    const cut=getCut(solid);
    const mesh=solid.sourceMeshData;
    const enabled=solidRimsEnabled();

    const source={
      points:mesh.points,
      indices:mesh.indices,
      offsets:solid.baseOffsets,
      topology:mesh.topology||topology(mesh.points,mesh.indices)
    };

    const seamSegments=planeSegments(source,cut.normal,cut.coordinate);

    let whole=solid;
    let cavity=solid.cavityPatch||null;
    let frontCavity=null;
    let backCavity=null;

    if(enabled&&solid.hollow&&solid.cavityPatch){
      frontCavity=clipPatch(
        solid.cavityPatch,cut.normal,cut.frontCavityBoundary,-1,
        'Передняя область полости',true,true
      );

      backCavity=clipPatch(
        solid.cavityPatch,cut.normal,cut.backCavityBoundary,1,
        'Задняя область полости',true,true
      );

      cavity=mergePatches([frontCavity,backCavity]);

      whole=assembleVolume(
        source,
        cavity,
        {
          ...copySolidParameters(solid),
          hasSolidRims:true,
          frontRim:cut.frontRim,
          backRim:cut.backRim,
          solidRimTotalWidth:cut.gap+cut.frontRim+cut.backRim,
          contoursProtected:true
        },
        cachedShellFromSolid(solid)
      );

      cavity=whole.effectiveCavityPatch;
      whole.sourceMeshData=mesh;
      whole.baseOffsets=solid.baseOffsets;
      whole.cavityPatch=cavity;
      whole.basis=solid.basis.clone();
      whole.sourceRevision=solid.sourceRevision;
    }else if(enabled){
      whole={
        ...solid,
        hasSolidRims:true,
        frontRim:cut.frontRim,
        backRim:cut.backRim,
        solidRimTotalWidth:cut.gap+cut.frontRim+cut.backRim
      };
    }

    return {
      kind:'closure-construction-base',
      solid,
      cut,
      source,
      whole,
      cavityPatch:cavity,
      frontCavity,
      backCavity,
      seamSegments,
      addedVolume:Math.max(0,whole.materialVolume-solid.materialVolume),
      hasSolidRims:enabled,
      solidRimsEnabled:enabled,
      rimMode:enabled?'full-width-solid-band':'disabled',
      frontRim:cut.frontRim,
      backRim:cut.backRim
    };
  }

  function ensureClosureBase(){
    requireCurrentCalibration();
    if(!S.solidData)throw Error('Сначала постройте объём.');

    const cut=getCut();
    const current=S.splitData;
    const enabled=solidRimsEnabled();

    const valid=
      current?.kind==='closure-construction-base'&&
      current.solid===S.solidData&&
      current.solidRimsEnabled===enabled&&
      current.cut.coordinate===cut.coordinate&&
      current.cut.gap===cut.gap&&
      current.cut.frontRim===cut.frontRim&&
      current.cut.backRim===cut.backRim&&
      current.cut.normal.distanceToSquared(cut.normal)<1e-24;

    if(!valid)S.splitData=buildSplit();
    return S.splitData;
  }

  function constructionFrame(data=ensureClosureBase()){
    let center=(
      S.hullData?.center||
      S.solidData?.sourceMeshData?.hullCenter||
      S.meshData?.hullCenter
    )?.clone();

    if(!finitePoint(center)){
      center=V();
      const points=data.source.points;

      for(const point of points)center.add(point);
      center.multiplyScalar(1/Math.max(1,points.length));
    }

    const U=data.cut.normal.clone().normalize();
    const T=V(U.y,-U.x,0).normalize();

    if(T.x<0)T.negate();

    return {
      cut:data.cut,
      center,U,T,
      matrix:new THREE.Matrix4().makeBasis(U,T,V(0,0,1)).setPosition(center),
      coordinate:data.cut.coordinate-U.dot(center)
    };
  }

  function springRimConfiguration(configuration,data=ensureClosureBase()){
    const frame=constructionFrame(data);
    const rawSide=configuration?.side;

    const side=Number.isFinite(rawSide)
      ?rawSide>0?1:-1
      :value('closureSide',1)===1?1:-1;

    const far=meshSize()*8;

    return {
      matrix:frame.matrix.toArray(),
      closureSide:side,
      springSide:-side,
      min:[
        frame.coordinate-data.cut.gap/2-data.cut.frontRim,
        side>0?-far:0,
        -far
      ],
      max:[
        frame.coordinate+data.cut.gap/2+data.cut.backRim,
        side>0?0:far,
        far
      ]
    };
  }

  function packSolidSupport(){
    if(!S.solidData)throw Error('Сначала постройте объём.');
    return packData(ensureClosureBase().whole,true);
  }

  function patchQuery(patch){
    if(
      !patch?.points?.length||
      !patch?.indices?.length||
      patch.offsets?.length!==patch.points.length
    ){
      throw Error('Некорректная поверхность запроса.');
    }

    return {...geometryQuery(patch.points,patch.indices),patch};
  }

  function closestSample(query,point){
    let nearest;

    try{
      nearest=query.tree.closestPointToPoint(point,{});
    }catch{
      return null;
    }

    if(!nearest)return null;

    const k=nearest.faceIndex*3;
    const a=query.indices[k],b=query.indices[k+1],c=query.indices[k+2];

    if(a===undefined||b===undefined||c===undefined)return null;

    let weights=THREE.Triangle.getBarycoord(
      nearest.point,
      query.patch.points[a],
      query.patch.points[b],
      query.patch.points[c],
      V()
    );

    if(!finitePoint(weights))weights=V(1/3,1/3,1/3);

    function interpolate(points){
      if(points?.length!==query.patch.points.length)return null;

      return V()
        .addScaledVector(points[a],weights.x)
        .addScaledVector(points[b],weights.y)
        .addScaledVector(points[c],weights.z);
    }

    const vector=interpolate(query.patch.offsets);
    const normal=queryFaceNormal(query,nearest.faceIndex);

    if(vector&&normal.dot(vector)<0)normal.negate();

    return {
      point:nearest.point.clone(),
      distance:nearest.distance,
      faceIndex:nearest.faceIndex,
      vertexIndices:[a,b,c],
      barycentric:weights.clone(),
      offset:vector,
      normal,
      cavityInner:interpolate(query.patch.innerPoints),
      cavityOuter:interpolate(query.patch.outerPoints)
    };
  }

  function packData(data,shellOnly=false){
    const indices=shellOnly
      ?data.indices.slice(0,data.shellIndexCount??data.indices.length)
      :data.indices;

    const compact=compactPatch(data.points,null,indices);
    const positions=new Float64Array(compact.points.length*3);

    for(let i=0;i<compact.points.length;i++){
      const point=compact.points[i];
      positions[i*3]=point.x;
      positions[i*3+1]=point.y;
      positions[i*3+2]=point.z;
    }

    return {positions,indices:new Uint32Array(compact.indices)};
  }

  function unpackResult(raw,source){
    if(
      !raw?.positions?.length||
      !raw?.indices?.length||
      raw.positions.length%3||
      raw.indices.length%3
    ){
      throw Error('Некорректная геометрия результата.');
    }

    const points=[];

    for(let k=0;k<raw.positions.length;k+=3){
      const point=V(raw.positions[k],raw.positions[k+1],raw.positions[k+2]);

      if(!finitePoint(point)){
        throw Error('Некорректные координаты результата.');
      }

      points.push(point);
    }

    const indices=Array.from(raw.indices);
    const validation=topology(points,indices,0,null);

    if(!validation.closed){
      throw Error('Результат операции не является замкнутой сеткой.');
    }

    let volume=signedVolume(points,indices);

    if(volume<0){
      reverse(indices);
      volume=-volume;
    }

    if(
      !Number.isFinite(volume)||volume<=0||
      (
        Number.isFinite(raw.volume)&&
        Math.abs(volume-raw.volume)>Math.max(.01,Math.abs(raw.volume)*1e-3)
      )
    ){
      throw Error('Не согласуется объём результата.');
    }

    return {
      ...source,
      points,
      indices,
      materialVolume:volume,
      shellIndexCount:indices.length,
      cavityIndexCount:0,
      topologyValidation:validation,
      meshClosed:true
    };
  }

  function segmentDistance(p1,q1,p2,q2){
    const d1=q1.clone().sub(p1);
    const d2=q2.clone().sub(p2);
    const r=p1.clone().sub(p2);
    const a=d1.dot(d1);
    const e=d2.dot(d2);
    const f=d2.dot(r);
    const epsilon=1e-20;

    let s=0,t=0;

    if(a<=epsilon&&e<=epsilon)return p1.distanceToSquared(p2);

    if(a<=epsilon){
      t=clamp(f/e,0,1);
    }else{
      const c=d1.dot(r);

      if(e<=epsilon){
        s=clamp(-c/a,0,1);
      }else{
        const b=d1.dot(d2);
        const denominator=a*e-b*b;

        s=denominator>epsilon?clamp((b*f-c*e)/denominator,0,1):0;
        t=(b*s+f)/e;

        if(t<0){
          t=0;
          s=clamp(-c/a,0,1);
        }else if(t>1){
          t=1;
          s=clamp((b-c)/a,0,1);
        }
      }
    }

    return p1.clone().addScaledVector(d1,s)
      .distanceToSquared(p2.clone().addScaledVector(d2,t));
  }

  function cylinderHitsGuard(start,end,radius,guard){
    const a=start.clone().applyMatrix4(guard.inverse);
    const b=end.clone().applyMatrix4(guard.inverse);
    const localRadius=radius*guard.inverseScale;

    let low=0,high=1;

    for(let axis=0;axis<3;axis++){
      const x=a.getComponent(axis);
      const delta=b.getComponent(axis)-x;
      const minimum=guard.min[axis]-localRadius;
      const maximum=guard.max[axis]+localRadius;

      if(Math.abs(delta)<1e-12){
        if(x<minimum||x>maximum)return false;
      }else{
        let first=(minimum-x)/delta;
        let last=(maximum-x)/delta;

        if(first>last)[first,last]=[last,first];

        low=Math.max(low,first);
        high=Math.min(high,last);

        if(low>high)return false;
      }
    }

    return true;
  }

  function boundaryClear(patch,point,offset,radius,margin,pad){
    const topo=patch.topology||topology(patch.points,patch.indices);
    const axis=offset.clone().normalize();
    const start=point.clone().addScaledVector(axis,-pad);
    const end=point.clone().add(offset).addScaledVector(axis,pad);
    const required=(radius+margin)**2;
    const u=V();
    const v=V();

    for(const [a,b] of topo.boundaryEdges){
      const p0=patch.points[a],p1=patch.points[b];
      const q0=p0.clone().add(patch.offsets[a]);
      const q1=p1.clone().add(patch.offsets[b]);

      for(let sample=0;sample<=8;sample++){
        const t=sample/8;
        u.copy(p0).lerp(q0,t);
        v.copy(p1).lerp(q1,t);

        if(segmentDistance(start,end,u,v)<required)return false;
      }

      if(
        segmentDistance(start,end,p0,q0)<required||
        segmentDistance(start,end,p1,q1)<required
      )return false;
    }

    return true;
  }

  function randomGenerator(seed){
    let current=seed>>>0;

    return ()=>{
      current=(current+0x6D2B79F5)>>>0;
      let t=current;
      t=Math.imul(t^(t>>>15),t|1);
      t^=t+Math.imul(t^(t>>>7),t|61);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }

  function invalidatePerf(restore=true){
    if(S.operation==='perforation')A.cancelOperation?.();

    const had=!!S.perforationData;
    S.perforationData=null;

    if(had&&restore)A.refreshGeometry?.();
    A.updateControls?.();
  }

  function invalidateFastex(restore=true){
    if(['fastex','perforation'].includes(S.operation)){
      A.cancelOperation?.();
    }

    A.clearClosurePreview?.();

    const had=!!S.fastexData||!!S.perforationData;
    S.fastexData=null;
    S.perforationData=null;

    A.clearMarkers?.();

    if(had&&restore)A.refreshGeometry?.();
    A.updateControls?.();
  }

  function clearSplitState(){
    A.clearClosurePreview?.();

    S.perforationData=null;
    S.fastexData=null;
    S.splitData=null;

    A.clearMarkers?.();
    A.dispose?.(S.rimGroup);
    A.dispose?.(S.splitGroup);

    S.rimGroup=null;
    S.splitGroup=null;
  }

  function invalidateSplit(){
    if(S.operation)A.cancelOperation?.();
    clearSplitState();

    if(S.solidData&&!S.arcsDirty&&!S.timer){
      try{
        ensureClosureBase();
        refreshRimGroup();
      }catch(error){
        if(error.name!=='AbortError'){
          A.status?.('Объём сохранён. Линия установки недоступна.','error');
        }
      }
    }

    if(S.surfaceMesh&&S.solidData)A.refreshGeometry?.();
    A.updateControls?.();
  }

  function invalidateSolid(){
    A.clearClosurePreview?.();

    if(S.operation)A.cancelOperation?.();
    clearSplitState();

    S.solidData=null;
    A.dispose?.(S.surfaceMesh);
    S.surfaceMesh=null;

    A.updateControls?.();
    A.updateHelmetFitControls?.();
  }

  function makeRimGroup(data=S.splitData,configuration=S.fastexData?.configuration){
    const group=new THREE.Group();
    const fullRim=!!data?.hasSolidRims;
    const springInstalled=!!S.fastexData?.installed?.spring;

    if(!data||(!fullRim&&!springInstalled)){
      group.visible=false;
      return group;
    }

    const frame=!fullRim?constructionFrame(data):null;
    const rim=!fullRim?springRimConfiguration(configuration,data):null;

    for(const [coordinate,color] of [
      [data.cut.coordinate,0xffa85b],
      [data.cut.frontCavityBoundary,0xffe600],
      [data.cut.backCavityBoundary,0xffe600]
    ]){
      const points=[];

      for(const segment of planeSegments(data.source,data.cut.normal,coordinate)){
        if(!fullRim){
          const midpoint=segment[0].point.clone()
            .add(segment[1].point).multiplyScalar(.5).sub(frame.center);

          if(rim.springSide*frame.T.dot(midpoint)<=meshSize()*1e-7)continue;
        }

        for(const hit of segment){
          points.push(hit.point.clone().add(hit.offset));
        }
      }

      if(!points.length)continue;

      group.add(new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({color,depthWrite:false})
      ));
    }

    group.visible=$('showRims')?!!$('showRims').checked:true;
    return group;
  }

  function refreshRimGroup(){
    A.dispose?.(S.rimGroup);
    S.rimGroup=null;

    if(!S.overlay||!S.splitData)return;
    if(!S.splitData.hasSolidRims&&!S.fastexData?.installed?.spring)return;

    S.rimGroup=makeRimGroup(S.splitData,S.fastexData?.configuration);
    S.overlay.add(S.rimGroup);
    A.applyHelmetFit?.();
    A.updateClipping?.();
  }

  function refreshVisibleGeometry(){
    if(!S.solidData||!S.overlay)return;

    const data=S.splitData?.solid===S.solidData
      ?S.splitData.whole
      :S.solidData;

    const next=new THREE.Mesh(A.geometryFromData(data),A.materials());
    next.userData.kind='solid';

    const previous=S.surfaceMesh;
    S.overlay.add(next);
    S.surfaceMesh=next;

    A.dispose?.(previous);
    A.applyHelmetFit?.();
    A.updateClipping?.();
  }

  async function toggleSolid(){
    if(busy())return;

    if(S.solidData){
      A.invalidateSolid();
      report();
      A.status?.('Объём убран. Дуги сохранены.','success');
      return;
    }

    if(!S.meshData?.preview||S.timer||S.arcsDirty){
      A.status?.('Сначала обновите дуги.','error');
      return;
    }

    const source=S.meshData;
    const revision=S.revision;
    const previousSolid=S.solidData;
    const previousSplit=S.splitData;

    S.operationRevision=(S.operationRevision||0)+1;
    const operation=S.operationRevision;
    S.operation='solid';
    A.updateControls?.();

    function check(){
      if(
        operation!==S.operationRevision||
        revision!==S.revision||
        source!==S.meshData
      ){
        throw abortError();
      }
    }

    try{
      await pause();
      check();

      const data=await buildSolid();
      check();

      if(!S.overlay)throw Error('Нет группы поверхности.');

      let construction=null;

      try{
        A.status?.(
          solidRimsEnabled()
            ?'Построение полнотелого канта…'
            :'Подготовка линии установки…'
        );

        await pause();
        check();
        construction=buildSplit(data);
      }catch(error){
        if(error.name==='AbortError')throw error;
        data.rimBuildError=error.message||String(error);
      }

      check();

      const displayData=construction?.whole||data;
      const geometry=A.geometryFromData(displayData);
      const next=new THREE.Mesh(geometry,A.materials());
      next.userData.kind='solid';

      const previousMesh=S.surfaceMesh;

      clearSplitState();
      S.solidData=data;
      S.splitData=construction;
      S.surfaceMesh=next;

      S.overlay.add(next);
      A.dispose?.(previousMesh);

      try{
        refreshRimGroup();
      }catch{
        A.dispose?.(S.rimGroup);
        S.rimGroup=null;
      }

      A.applyHelmetFit?.();
      A.updateClipping?.();
      report();
    }catch(error){
      if(operation===S.operationRevision&&error.name!=='AbortError'){
        if(!S.solidData&&previousSolid){
          S.solidData=previousSolid;
          S.splitData=previousSplit;
        }

        A.status?.(
          (S.solidData?'Предыдущий объём сохранён. ':'')+
          'Объём: '+(error.message||String(error)),
          'error'
        );
      }
    }finally{
      if(operation===S.operationRevision){
        S.operation='';
        A.updateControls?.();
        A.hint?.(A.markHint?.()||'');
        if(S.solidData)A.scheduleClosurePreview?.();
      }

      syncActionButtons();
    }
  }

  async function setSolidRimsEnabled(enabled){
    enabled=!!enabled;

    if(busy()){
      syncActionButtons();
      return;
    }

    const previousEnabled=solidRimsEnabled();

    if(!S.solidData){
      S.volumeSolidRimsEnabled=enabled;
      syncActionButtons();
      return;
    }

    if(S.arcsDirty||S.timer){
      A.status?.('Сначала обновите дуги.','error');
      syncActionButtons();
      return;
    }

    const solid=S.solidData;
    const revision=S.revision;

    S.operationRevision=(S.operationRevision||0)+1;
    const operation=S.operationRevision;
    S.operation='split';
    A.updateControls?.();

    A.status?.(
      enabled?'Построение полнотелого канта…':'Удаление полнотелого канта…'
    );

    try{
      await pause();

      if(
        operation!==S.operationRevision||
        revision!==S.revision||
        solid!==S.solidData
      ){
        throw abortError();
      }

      S.volumeSolidRimsEnabled=enabled;
      let result;

      try{
        result=buildSplit(solid);
      }catch(error){
        S.volumeSolidRimsEnabled=previousEnabled;
        throw error;
      }

      clearSplitState();
      S.splitData=result;

      refreshVisibleGeometry();
      refreshRimGroup();

      A.updatePreview?.();
      A.updateClipping?.();
      report();
    }catch(error){
      if(operation===S.operationRevision&&error.name!=='AbortError'){
        A.status?.(
          'Объём сохранён. Кант: '+(error.message||String(error)),
          'error'
        );
      }
    }finally{
      if(operation===S.operationRevision){
        S.operation='';
        A.updateControls?.();
        A.hint?.(A.markHint?.()||'');
        if(S.splitData)A.scheduleClosurePreview?.();
      }

      syncActionButtons();
    }
  }

  async function toggleSplit(){
    if(busy()||!S.solidData||S.arcsDirty||S.timer)return;
    await setSolidRimsEnabled(!solidRimsEnabled());
  }

  function report(){
    if(!S.meshData){
      syncActionButtons();
      return;
    }

    const solid=S.solidData;
    const split=S.splitData;
    const effective=split&&split.solid===solid?split.whole:solid;
    const scale=(S.helmetFit?.uniform??100)/100;

    if(!solid){
      const preview=S.meshData;
      const count=preview.s.count+preview.neckArcLevels.length+preview.templeArcLevels.length;

      if($('stats')){
        $('stats').textContent=
          'Управляющих контуров: '+count+'\nПоверхность и объём не построены.';
      }

      if(S.arcsDirty&&!S.timer)A.status?.('Обновите дуги.');
      else if(!S.arcsDirty&&!S.timer)A.status?.('Дуги готовы.','success');

      syncActionButtons();
      return;
    }

    const surface=landingSurfaceCache.get(S.meshData)||solid.sourceMeshData;

    const lines=[
      'Единицы: мм',
      'Посадочная поверхность: '+surface.points.length+' вершин',
      'Общий масштаб: '+(scale*100).toFixed(1)+'%'
    ];

    if(solid){
      lines.push(
        'Наружные дуги: '+solid.outerDiagonalA+'% / '+solid.outerDiagonalB+'%',
        'Наружный отступ: '+(
          solid.offsetMode==='outer-arcs-horizontal-expansion'
            ?'резервное расширение дуг по X и Y'
            :'смещение от наружных дуг по нормалям'
        ),
        'Номинальная толщина: '+solid.thickness.toFixed(3)+' мм',
        'Толщина до скругления по выборкам: '+
          solid.measuredClearanceMinimum.toFixed(3)+' — '+
          solid.measuredClearanceMaximum.toFixed(3)+' мм',
        'Минимальное смещение: '+(solid.minimumOffset||0).toFixed(3)+' мм',
        'Максимальное смещение: '+(solid.maximumDisplacement||0).toFixed(3)+' мм',
        'Коррекций проблемных участков: '+(solid.intersectionCorrections||0),
        'Отклонений от номинальной толщины по выборкам: '+
          (solid.thicknessViolations||0),
        'Интерполировано исходных вершин: '+
          (solid.sourceRepairInfo?.interpolatedVertices||0),
        'Исключено непригодных граней: '+
          (solid.sourceRepairInfo?.removedFaces||0),
        'Торец: '+(
          solid.bevelSuppressed
            ?'прямой — скругление не прошло проверку'
            :solid.fullEndRounded
              ?solid.bevelReduced
                ?'округлый — ширина уменьшена'
                :'округлый'
              :'прямой'
        ),
        'Ширина скругления: '+
          (solid.bevelMinimumRadius||0).toFixed(3)+' — '+
          (solid.bevelMaximumRadius||0).toFixed(3)+' мм',
        'Сегментов профиля: '+(solid.bevelProfileSegments||0),
        'Полость: '+(effective.hollow?'включена':'выключена'),
        'Замкнутость по рёбрам: '+
          (effective.meshClosed?'подтверждена':'требует проверки'),
        'Полная проверка самопересечений собранного объёма: не выполнялась'
      );

      if(solid.requestedHollow&&!effective.hollow){
        lines.push('Недоступные для полости участки оставлены полнотелыми');
      }

      if(effective.hollow){
        lines.push(
          'Тонкие и проблемные участки оставлены полнотелыми',
          'Заданная стенка: '+solid.wall.toFixed(3)+' мм',
          'Внутренняя стенка по вершинам: '+
            (effective.innerWallMinimum||0).toFixed(3)+' мм',
          'Наружная стенка по вершинам: '+
            (effective.outerWallMinimum||0).toFixed(3)+' мм',
          'Отступ полости от края: '+solid.endInset.toFixed(3)+' мм'
        );
      }

      if(split?.solid===solid&&split.hasSolidRims){
        lines.push(
          'Полнотелый кант: построен',
          'Кант перед зазором: '+split.cut.frontRim.toFixed(3)+' мм',
          'Кант за зазором: '+split.cut.backRim.toFixed(3)+' мм',
          'Добавлено материала: '+
            (split.addedVolume*scale**3/1000).toFixed(3)+' см³'
        );
      }else{
        lines.push(
          'Полнотелый кант: '+(solidRimsEnabled()?'не построен':'выключен')
        );
      }

      if(solid.rimBuildError)lines.push('Кант: '+solid.rimBuildError);

      const current=A.currentSolid?.()||effective;

      if(current){
        lines.push(
          'Расчётный объём материала: '+
          (current.materialVolume*scale**3/1000).toFixed(2)+' см³'
        );
      }
    }

    if(S.fastexData){
      const installed=S.fastexData.installed||{};

      lines.push(
        'Застёжка: '+(installed.clasp?'врезана':'нет'),
        'Разрез: '+(installed.clasp?'создан':'нет'),
        'Пружина: '+(installed.spring?'врезана':'нет')
      );
    }

    if(S.perforationData){
      lines.push('Отверстия: '+S.perforationData.total);
    }

    if($('stats'))$('stats').textContent=lines.join('\n');

    A.applyHelmetFit?.();

    const warning=!!solid&&(
      !!solid.bevelSuppressed||
      solid.offsetMode==='outer-arcs-horizontal-expansion'||
      (solid.requestedHollow&&!effective.hollow)||
      !effective.meshClosed||
      !solid.collisionValidationComplete||
      !!solid.rimBuildError
    );

    A.status?.(
      S.arcsDirty?'Обновите дуги.':
      S.perforationData?'Перфорация готова.':
      S.fastexData?'Застёжка и пружина обновлены.':
      warning?'Объём построен. Проверяйте геометрию перед изготовлением.':
      split?.hasSolidRims?'Объём и полнотелый кант готовы.':'Объём готов.',
      S.arcsDirty||warning?'':'success'
    );

    syncActionButtons();
  }

  function syncActionButtons(){
    const active=busy()||!!S.operation;
    const button=$('surface');

    if(button&&S.solidData&&S.operation!=='solid'){
      button.textContent='Убрать объём';
    }

    if(rimEnabledInput){
      rimEnabledInput.checked=solidRimsEnabled();
      rimEnabledInput.disabled=active;
    }

    if(rimControls){
      for(const input of rimControls.querySelectorAll('input[data-volume-rim-width]')){
        input.disabled=active;
      }
    }
  }

  function onRimWidthChange(){
    if(busy())return;
    invalidateSplit();

    if(!S.solidData){
      syncActionButtons();
      return;
    }

    if(S.splitData){
      report();
      A.scheduleClosurePreview?.();
    }
  }

  function installRimControls(host,signal){
    document.getElementById('helmetSolidRimControls')?.remove();

    rimControls=document.createElement('div');
    rimControls.id='helmetSolidRimControls';

    Object.assign(rimControls.style,{
      display:'flex',
      flexDirection:'column',
      gap:'8px',
      margin:'12px 0'
    });

    const enabledLabel=document.createElement('label');

    Object.assign(enabledLabel.style,{
      display:'flex',
      alignItems:'center',
      gap:'8px'
    });

    rimEnabledInput=document.createElement('input');
    rimEnabledInput.type='checkbox';
    rimEnabledInput.id='volumeSolidRimsEnabled';
    rimEnabledInput.checked=solidRimsEnabled();

    enabledLabel.append(
      rimEnabledInput,
      document.createTextNode('Полнотелый кант по всей линии установки')
    );

    rimControls.append(enabledLabel);

    const fields=document.createElement('div');

    Object.assign(fields.style,{
      display:'flex',
      flexWrap:'wrap',
      gap:'12px'
    });

    function ensureWidthInput(id,text){
      let input=$(id);

      if(!input){
        const label=document.createElement('label');

        Object.assign(label.style,{
          display:'flex',
          flexDirection:'column',
          gap:'4px'
        });

        const caption=document.createElement('span');
        caption.textContent=text;

        input=document.createElement('input');
        input.id=id;
        input.type='number';
        input.min='0';
        input.max='1000';
        input.step='0.1';
        input.value='14';
        input.defaultValue='14';
        input.dataset.volumeRimWidth='1';
        input.style.width='110px';

        label.append(caption,input);
        fields.append(label);
      }

      if(input.dataset.volumeRimWidth==='1'){
        input.addEventListener('change',onRimWidthChange,{signal});
      }

      return input;
    }

    ensureWidthInput('frontRim','Кант перед зазором, мм');
    ensureWidthInput('backRim','Кант за зазором, мм');

    if(fields.childElementCount){
      rimControls.append(fields);
    }else{
      const note=document.createElement('small');
      rimControls.append(note);
    }

    const hint=document.createElement('small');
    rimControls.append(hint);

    rimEnabledInput.addEventListener('change',()=>{
      if(busy()){
        syncActionButtons();
        return;
      }

      void setSolidRimsEnabled(rimEnabledInput.checked);
    },{signal});

    host.prepend(rimControls);
  }

  function installActionButtons(){
    if(typeof document==='undefined')return;

    app.volumeInputController?.abort();

    const controller=new AbortController();
    app.volumeInputController=controller;

    document.getElementById('helmetVolumeActions')?.remove();

    const host=$('splitParams')||$('solidParams')||$('stats')?.parentElement;
    if(!host)return;

    installRimControls(host,controller.signal);

    app.volumeSyncActionButtons=syncActionButtons;

    if(!app.volumeControlsWrapped){
      app.volumeControlsWrapped=true;
      const previous=A.updateControls;

      A.updateControls=function(...args){
        const result=previous?.apply(this,args);
        app.volumeSyncActionButtons?.();
        return result;
      };
    }

    syncActionButtons();
  }

  installActionButtons();

  return {
    requireCurrentCalibration,
    topology,
    signedVolume,
    reverse,
    compactPatch,
    geometryQuery,
    geometricNormals,
    pointSegmentDistanceSquared,
    boundaryDistanceQuery,
    cavityPatch,
    cavityLayers,
    closedLayer,
    assembleVolume,
    getCut,
    clipPatch,
    mergePatches,
    planeSegments,
    buildSolid,
    buildSplit,
    ensureClosureBase,
    constructionFrame,
    springRimConfiguration,
    packSolidSupport,
    patchQuery,
    closestSample,
    packData,
    unpackResult,
    segmentDistance,
    cylinderHitsGuard,
    boundaryClear,
    randomGenerator,
    invalidatePerf,
    invalidateFastex,
    invalidateSplit,
    invalidateSolid,
    makeRimGroup,
    refreshRimGroup,
    toggleSolid,
    toggleSplit,
    setSolidRimsEnabled,
    solidRimsEnabled,
    report
  };
}